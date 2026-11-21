// Package clientes tem as regras dos dados do cliente: nome, CPF, telefones e endereços
// (RN-016, RN-020 a RN-023). Tudo aqui é do próprio usuário da sessão.
package clientes

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.ClientesRepo, sobre o pool ou sobre uma transação.
type Repositorio interface {
	BuscarUsuario(ctx context.Context, id uuid.UUID) (domain.Usuario, error)
	BuscarUsuarioParaAlterar(ctx context.Context, id uuid.UUID) (domain.Usuario, error)
	AtualizarDados(ctx context.Context, usuarioID uuid.UUID, nome, cpf string) error
	ListarTelefones(ctx context.Context, usuarioID uuid.UUID) ([]domain.Telefone, error)
	SubstituirTelefones(ctx context.Context, usuarioID uuid.UUID, telefones []domain.Telefone) error
	ListarEnderecos(ctx context.Context, usuarioID uuid.UUID) ([]domain.Endereco, error)
	SubstituirEnderecos(ctx context.Context, usuarioID uuid.UUID, enderecos []domain.Endereco) error
	UsuarioTemPedidoPago(ctx context.Context, usuarioID uuid.UUID) (bool, error)
}

// Transacao roda a operação com um Repositorio preso a uma transação.
type Transacao func(ctx context.Context, operacao func(Repositorio) error) error

// Servico é o módulo de dados do cliente.
type Servico struct {
	transacao Transacao
	leitura   Repositorio
}

// New recebe a transação e o repositório de leitura, sobre o pool.
func New(transacao Transacao, leitura Repositorio) *Servico {
	return &Servico{transacao: transacao, leitura: leitura}
}

// ObterPerfil devolve os dados de quem está autenticado.
func (s *Servico) ObterPerfil(ctx context.Context, atual sessao.Atual) (domain.Perfil, error) {
	return lerPerfil(ctx, s.leitura, atual.UsuarioID)
}

// DadosDoPerfil é a edição inteira: o que veio substitui o que havia.
type DadosDoPerfil struct {
	Nome      string
	CPF       string
	Telefones []domain.Telefone
	Enderecos []domain.Endereco
}

// AtualizarPerfil grava nome, CPF e as duas listas numa transação só. Telefone ou endereço
// com id que não é da pessoa devolve ErrRegistroNaoEncontrado, e nada é gravado (RN-016).
func (s *Servico) AtualizarPerfil(ctx context.Context, atual sessao.Atual, dados DadosDoPerfil) (domain.Perfil, error) {
	dados = normalizar(dados)
	if err := validar(dados); err != nil {
		return domain.Perfil{}, err
	}
	// RN-023: exatamente um principal em cada lista. O servidor corrige, não recusa.
	domain.AjustarTelefonePrincipal(dados.Telefones)
	domain.AjustarEnderecoPrincipal(dados.Enderecos)

	var perfil domain.Perfil
	err := s.transacao(ctx, func(r Repositorio) error {
		usuario, err := r.BuscarUsuarioParaAlterar(ctx, atual.UsuarioID)
		if err != nil {
			return err
		}
		// RN-020: depois do primeiro pedido pago, o CPF não muda pela loja, nem é apagado; a troca
		// é pelo suporte, que confere o documento. Mandar o mesmo CPF continua valendo.
		if dados.CPF != usuario.CPF {
			pago, err := r.UsuarioTemPedidoPago(ctx, atual.UsuarioID)
			if err != nil {
				return err
			}
			if pago {
				return domain.ErrCPFTravado
			}
		}
		if err := r.AtualizarDados(ctx, atual.UsuarioID, dados.Nome, dados.CPF); err != nil {
			return err
		}
		if err := r.SubstituirTelefones(ctx, atual.UsuarioID, dados.Telefones); err != nil {
			return err
		}
		if err := r.SubstituirEnderecos(ctx, atual.UsuarioID, dados.Enderecos); err != nil {
			return err
		}
		perfil, err = lerPerfil(ctx, r, atual.UsuarioID)
		return err
	})
	if err != nil {
		return domain.Perfil{}, err
	}
	return perfil, nil
}

func lerPerfil(ctx context.Context, r Repositorio, usuarioID uuid.UUID) (domain.Perfil, error) {
	usuario, err := r.BuscarUsuario(ctx, usuarioID)
	if err != nil {
		return domain.Perfil{}, err
	}
	telefones, err := r.ListarTelefones(ctx, usuarioID)
	if err != nil {
		return domain.Perfil{}, err
	}
	enderecos, err := r.ListarEnderecos(ctx, usuarioID)
	if err != nil {
		return domain.Perfil{}, err
	}
	return domain.Perfil{Usuario: usuario, Telefones: telefones, Enderecos: enderecos}, nil
}

// normalizar tira os espaços sobrando. Números (CPF, telefone, CEP) chegam só com dígitos e
// não são consertados aqui: máscara no corpo da requisição é erro de quem chama.
func normalizar(dados DadosDoPerfil) DadosDoPerfil {
	dados.Nome = domain.NormalizarNome(dados.Nome)
	for i := range dados.Telefones {
		dados.Telefones[i].Rotulo = strings.TrimSpace(dados.Telefones[i].Rotulo)
	}
	for i := range dados.Enderecos {
		e := &dados.Enderecos[i]
		e.Rotulo = strings.TrimSpace(e.Rotulo)
		e.Destinatario = domain.NormalizarNome(e.Destinatario)
		e.Logradouro = strings.TrimSpace(e.Logradouro)
		e.Numero = strings.TrimSpace(e.Numero)
		e.Complemento = strings.TrimSpace(e.Complemento)
		e.Bairro = strings.TrimSpace(e.Bairro)
		e.Cidade = strings.TrimSpace(e.Cidade)
		e.UF = strings.ToUpper(strings.TrimSpace(e.UF))
	}
	return dados
}

// validar aplica RN-020 a RN-022 e devolve todos os problemas de uma vez, com o caminho
// completo de cada campo, como o formulário espera (docs/api/conventions.md §5).
func validar(dados DadosDoPerfil) error {
	// RN-020: o CPF tem erro próprio, porque a tela trata documento inválido à parte.
	if dados.CPF != "" && !domain.CPFValido(dados.CPF) {
		return domain.ErrDocumentoInvalido
	}

	campos := map[string]string{}
	if !domain.NomeCompleto(dados.Nome) {
		campos["nome"] = "Informe nome e sobrenome"
	}
	if len(dados.Telefones) > domain.MaximoTelefones {
		campos["telefones"] = fmt.Sprintf("Máximo %d itens", domain.MaximoTelefones)
	}
	if len(dados.Enderecos) > domain.MaximoEnderecos {
		campos["enderecos"] = fmt.Sprintf("Máximo %d itens", domain.MaximoEnderecos)
	}

	vistos := map[uuid.UUID]bool{}
	for i, t := range dados.Telefones {
		caminho := fmt.Sprintf("telefones[%d].", i)
		if !domain.TelefoneValido(t.Numero) {
			campos[caminho+"numero"] = "Telefone inválido. Use DDD e número, celular ou fixo"
		}
		if t.Rotulo == "" {
			campos[caminho+"rotulo"] = "Campo obrigatório"
		}
		if t.ID != uuid.Nil {
			if vistos[t.ID] {
				campos[caminho+"id"] = "Item repetido na lista"
			}
			vistos[t.ID] = true
		}
	}
	for i, e := range dados.Enderecos {
		caminho := fmt.Sprintf("enderecos[%d].", i)
		if !domain.CEPValido(e.CEP) {
			campos[caminho+"cep"] = "CEP inválido"
		}
		if !domain.UFValida(e.UF) {
			campos[caminho+"uf"] = "UF inválida"
		}
		obrigatorios := map[string]string{
			"rotulo": e.Rotulo, "destinatario": e.Destinatario, "logradouro": e.Logradouro,
			"numero": e.Numero, "bairro": e.Bairro, "cidade": e.Cidade,
		}
		for campo, valor := range obrigatorios {
			if valor == "" {
				campos[caminho+campo] = "Campo obrigatório"
			}
		}
		if e.ID != uuid.Nil {
			if vistos[e.ID] {
				campos[caminho+"id"] = "Item repetido na lista"
			}
			vistos[e.ID] = true
		}
	}

	if len(campos) > 0 {
		return &domain.ErroDeValidacao{Campos: campos}
	}
	return nil
}
