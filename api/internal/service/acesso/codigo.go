package acesso

import (
	"context"
	"errors"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
)

// enviarCodigo sorteia o código, guarda só o resumo dele e enfileira o e-mail, tudo na
// transação de quem chamou (RN-005, RN-156). O código anterior da mesma finalidade morre.
func (s *Servico) enviarCodigo(ctx context.Context, r Repositorio, usuario domain.Usuario, finalidade domain.FinalidadeCodigo) error {
	codigo, err := credencial.NovoCodigo(domain.DigitosDoCodigo)
	if err != nil {
		return err
	}
	err = r.CriarCodigo(ctx, domain.CodigoVerificacao{
		ID:         domain.NovoID(),
		UsuarioID:  usuario.ID,
		Finalidade: finalidade,
		CodigoHash: s.cofre.Resumo(codigo),
		ExpiraEm:   s.agora().Add(domain.ValidadeDoCodigo),
	})
	if err != nil {
		return err
	}

	montar := email.CodigoDeAcesso
	if finalidade == domain.CodigoCadastro {
		montar = email.CodigoDeCadastro
	}
	mensagem, err := montar(usuario.Nome, usuario.Email, codigo)
	if err != nil {
		return err
	}
	return r.EnfileirarEmail(ctx, mensagem)
}

// conferirCodigo compara o código informado com o último enviado. Devolve dois erros: `falha`
// é a recusa de negócio, que o chamador devolve depois do commit; `err` é defeito e desfaz a
// transação. Com os dois nulos, o código foi aceito e já está marcado como usado.
func (s *Servico) conferirCodigo(ctx context.Context, r Repositorio, usuario domain.Usuario, finalidade domain.FinalidadeCodigo, informado string) (falha, err error) {
	codigo, err := r.BuscarCodigoMaisRecente(ctx, usuario.ID, finalidade)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.ErrCodigoInvalido, nil
	}
	if err != nil {
		return nil, err
	}

	agora := s.agora()
	if !codigo.Vivo(agora) {
		return domain.ErrCodigoExpirado, nil
	}
	if !s.cofre.ResumoConfere(codigo.CodigoHash, informado) {
		tentativas, morreu := codigo.DepoisDeErro()
		if morreu {
			if err := r.RegistrarCodigoErrado(ctx, codigo.ID, tentativas, &agora); err != nil {
				return nil, err
			}
			// Na quinta tentativa a resposta já é a de código morto, para a tela oferecer
			// outro em vez de pedir mais uma tentativa que não existe.
			return domain.ErrCodigoExpirado, nil
		}
		if err := r.RegistrarCodigoErrado(ctx, codigo.ID, tentativas, nil); err != nil {
			return nil, err
		}
		return domain.ErrCodigoInvalido, nil
	}

	if err := r.MarcarCodigoUsado(ctx, codigo.ID); err != nil {
		return nil, err
	}
	return nil, nil
}

// PedirCodigo é o "esqueci minha senha" e a entrada da conta sem senha (RN-009). Só conta
// ativa recebe código; a resposta é a mesma em todos os casos (RN-006).
func (s *Servico) PedirCodigo(ctx context.Context, enderecoInformado, tokenHumano string, origem Origem) (EnvioDeCodigo, error) {
	inicio := time.Now()
	if err := s.humano.Verificar(ctx, tokenHumano, AcaoCodigo, origem.ipComoTexto()); err != nil {
		return EnvioDeCodigo{}, err
	}
	endereco := domain.NormalizarEmail(enderecoInformado)

	chave, err := s.reservarReenvio(endereco, domain.CodigoAcesso)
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
		if usuario.Status != domain.UsuarioAtivo {
			return nil
		}
		return s.enviarCodigo(ctx, r, usuario, domain.CodigoAcesso)
	})
	if err != nil {
		s.reenvios.liberar(chave)
		return EnvioDeCodigo{}, err
	}

	s.esperarPiso(ctx, inicio)
	return envioPadrao(), nil
}

// EntrarComCodigo abre a sessão de quem informou o código certo (RN-009). Desfaz o bloqueio
// da senha (RN-008), verifica o e-mail (RN-010) e abre a janela de 15 minutos para definir
// uma senha nova sem a atual.
func (s *Servico) EntrarComCodigo(ctx context.Context, enderecoInformado, codigo string, origem Origem) (SessaoAberta, error) {
	endereco := domain.NormalizarEmail(enderecoInformado)

	var aberta SessaoAberta
	var falha error
	err := s.transacao(ctx, func(r Repositorio) error {
		usuario, err := r.BuscarUsuarioPorEmailParaAlterar(ctx, endereco)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) || (err == nil && usuario.Status != domain.UsuarioAtivo) {
			falha = domain.ErrCodigoInvalido
			return nil
		}
		if err != nil {
			return err
		}
		if falha, err = s.conferirCodigo(ctx, r, usuario, domain.CodigoAcesso, codigo); err != nil || falha != nil {
			return err
		}
		if err := r.RegistrarLoginPorCodigo(ctx, usuario.ID); err != nil {
			return err
		}
		aberta, err = s.abrirSessao(ctx, r, usuario, true, origem)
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
