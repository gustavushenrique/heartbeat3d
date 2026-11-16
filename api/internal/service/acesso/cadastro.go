package acesso

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
)

// DadosDoCadastro é a primeira etapa do cadastro.
type DadosDoCadastro struct {
	Nome        string
	Email       string
	Senha       string
	TokenHumano string
}

// Cadastrar é a primeira etapa (RN-004): cria o usuário pendente e manda o código. A resposta
// é a mesma quando o e-mail já tem conta (RN-006); nesse caso o dono recebe um aviso, e nada
// muda na conta dele.
func (s *Servico) Cadastrar(ctx context.Context, dados DadosDoCadastro, origem Origem) (EnvioDeCodigo, error) {
	inicio := time.Now()
	// RN-158: a verificação humana vem antes de qualquer outra regra.
	if err := s.humano.Verificar(ctx, dados.TokenHumano, AcaoCadastro, origem.ipComoTexto()); err != nil {
		return EnvioDeCodigo{}, err
	}

	nome := domain.NormalizarNome(dados.Nome)
	endereco := domain.NormalizarEmail(dados.Email)
	if !domain.NomeCompleto(nome) {
		return EnvioDeCodigo{}, &domain.ErroDeValidacao{Campos: map[string]string{"nome": "Informe nome e sobrenome"}}
	}
	if err := domain.ValidarSenha(dados.Senha); err != nil {
		return EnvioDeCodigo{}, err
	}

	chave, err := s.reservarReenvio(endereco, domain.CodigoCadastro)
	if err != nil {
		return EnvioDeCodigo{}, err
	}

	// O hash é feito sempre, antes de saber se o e-mail existe: é a parte mais demorada, e
	// pulá-la para conta existente mostraria a diferença no tempo de resposta (RN-006).
	senhaHash, err := s.cofre.HashSenha(dados.Senha)
	if err != nil {
		s.reenvios.liberar(chave)
		return EnvioDeCodigo{}, err
	}

	err = s.transacao(ctx, func(r Repositorio) error {
		existente, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		switch {
		case errors.Is(err, domain.ErrRegistroNaoEncontrado):
			novo := domain.Usuario{
				ID:        domain.NovoID(),
				Nome:      nome,
				Email:     endereco,
				SenhaHash: senhaHash,
				Papel:     domain.PapelCliente,
				Status:    domain.UsuarioPendente,
				Origem:    domain.OrigemCadastro,
			}
			if err := r.CriarUsuario(ctx, novo); err != nil {
				return err
			}
			return s.enviarCodigo(ctx, r, novo, domain.CodigoCadastro)
		case err != nil:
			return err
		case existente.Status == domain.UsuarioPendente:
			// Quem repete o cadastro antes de verificar recomeça: vale o último nome e a
			// última senha, e o código anterior morre.
			if err := r.RefazerCadastroPendente(ctx, existente.ID, nome, senhaHash); err != nil {
				return err
			}
			existente.Nome = nome
			return s.enviarCodigo(ctx, r, existente, domain.CodigoCadastro)
		default:
			aviso, err := email.ContaExistente(existente.Nome, existente.Email, s.appURL)
			if err != nil {
				return err
			}
			return r.EnfileirarEmail(ctx, aviso)
		}
	})
	// Dois cadastros simultâneos do mesmo e-mail novo: o segundo perde a corrida na unicidade.
	// O primeiro já mandou o código, e a resposta é a mesma.
	if err != nil && !errors.Is(err, domain.ErrEmailEmUso) {
		s.reenvios.liberar(chave)
		return EnvioDeCodigo{}, err
	}

	s.esperarPiso(ctx, inicio)
	return envioPadrao(), nil
}

// ReenviarCodigoDeCadastro manda outro código para o cadastro pendente. Para e-mail sem
// cadastro pendente não faz nada e responde igual (RN-006).
func (s *Servico) ReenviarCodigoDeCadastro(ctx context.Context, enderecoInformado, tokenHumano string, origem Origem) (EnvioDeCodigo, error) {
	inicio := time.Now()
	if err := s.humano.Verificar(ctx, tokenHumano, AcaoReenvio, origem.ipComoTexto()); err != nil {
		return EnvioDeCodigo{}, err
	}
	endereco := domain.NormalizarEmail(enderecoInformado)

	chave, err := s.reservarReenvio(endereco, domain.CodigoCadastro)
	if err != nil {
		return EnvioDeCodigo{}, err
	}
	err = s.transacao(ctx, func(r Repositorio) error {
		usuario, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return nil
		}
		if err != nil {
			return err
		}
		if usuario.Status != domain.UsuarioPendente {
			return nil
		}
		return s.enviarCodigo(ctx, r, usuario, domain.CodigoCadastro)
	})
	if err != nil {
		s.reenvios.liberar(chave)
		return EnvioDeCodigo{}, err
	}

	s.esperarPiso(ctx, inicio)
	return envioPadrao(), nil
}

// VerificarCadastro é a segunda etapa (RN-004): o código correto ativa o usuário e abre a
// sessão. E-mail sem cadastro pendente responde como código errado.
func (s *Servico) VerificarCadastro(ctx context.Context, enderecoInformado, codigo string, origem Origem) (SessaoAberta, error) {
	endereco := domain.NormalizarEmail(enderecoInformado)

	var aberta SessaoAberta
	// A falha de negócio sai depois do commit: a tentativa errada precisa ficar gravada, e
	// com rollback a contagem de RN-005 nunca subiria.
	var falha error
	err := s.transacao(ctx, func(r Repositorio) error {
		usuario, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) || (err == nil && usuario.Status != domain.UsuarioPendente) {
			falha = domain.ErrCodigoInvalido
			return nil
		}
		if err != nil {
			return err
		}
		if falha, err = s.conferirCodigo(ctx, r, usuario, domain.CodigoCadastro, codigo); err != nil || falha != nil {
			return err
		}
		if err := r.AtivarUsuario(ctx, usuario.ID); err != nil {
			return err
		}
		usuario.Status = domain.UsuarioAtivo
		aberta, err = s.abrirSessao(ctx, r, usuario, false, origem)
		return err
	})
	if err != nil {
		return SessaoAberta{}, err
	}
	if falha != nil {
		return SessaoAberta{}, falha
	}
	return aberta, nil
}

// reservarReenvio aplica os 60 segundos de RN-005 a qualquer e-mail, com ou sem conta.
func (s *Servico) reservarReenvio(endereco string, finalidade domain.FinalidadeCodigo) (string, error) {
	// O banco compara o e-mail sem diferenciar maiúscula; a chave segue a mesma regra.
	chave := s.cofre.Resumo(string(finalidade) + ":" + strings.ToLower(endereco))
	if espera := s.reenvios.reservar(chave, s.agora()); espera > 0 {
		return "", &domain.ErroReenvioCedoDemais{Espera: espera}
	}
	return chave, nil
}
