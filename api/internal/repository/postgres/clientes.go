package postgres

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// ClientesRepo guarda os dados do cliente: nome, CPF, telefones e endereços
// (docs/features/clientes.md). Todo método recebe o dono e só alcança o que é dele (RN-016).
type ClientesRepo struct {
	q *sqlc.Queries
}

// NewClientesRepo recebe o pool ou uma transação.
func NewClientesRepo(db sqlc.DBTX) *ClientesRepo {
	return &ClientesRepo{q: sqlc.New(db)}
}

// BuscarUsuario devolve a conta, sem travar a linha.
func (r *ClientesRepo) BuscarUsuario(ctx context.Context, id uuid.UUID) (domain.Usuario, error) {
	linha, err := r.q.BuscarUsuarioPorID(ctx, id)
	if err != nil {
		return domain.Usuario{}, fmt.Errorf("buscar usuário: %w", traduzir(err))
	}
	return usuarioDoBanco(linha), nil
}

// BuscarUsuarioParaAlterar trava a conta até o fim da transação: duas edições simultâneas do
// mesmo perfil entram em fila.
func (r *ClientesRepo) BuscarUsuarioParaAlterar(ctx context.Context, id uuid.UUID) (domain.Usuario, error) {
	linha, err := r.q.BuscarUsuarioPorIDParaAlterar(ctx, id)
	if err != nil {
		return domain.Usuario{}, fmt.Errorf("buscar usuário para alterar: %w", traduzir(err))
	}
	return usuarioDoBanco(linha), nil
}

// AtualizarDados grava o nome e o CPF. CPF vazio apaga o que havia.
func (r *ClientesRepo) AtualizarDados(ctx context.Context, usuarioID uuid.UUID, nome, cpf string) error {
	err := r.q.AtualizarDadosDoUsuario(ctx, sqlc.AtualizarDadosDoUsuarioParams{ID: usuarioID, Nome: nome, Cpf: texto(cpf)})
	if err != nil {
		return fmt.Errorf("atualizar dados do usuário: %w", traduzir(err))
	}
	return nil
}

// ListarTelefones devolve os telefones da pessoa, na ordem em que foram criados.
func (r *ClientesRepo) ListarTelefones(ctx context.Context, usuarioID uuid.UUID) ([]domain.Telefone, error) {
	linhas, err := r.q.ListarTelefones(ctx, usuarioID)
	if err != nil {
		return nil, fmt.Errorf("listar telefones: %w", traduzir(err))
	}
	telefones := make([]domain.Telefone, 0, len(linhas))
	for _, l := range linhas {
		telefones = append(telefones, domain.Telefone{ID: l.ID, Numero: l.Numero, Rotulo: l.Rotulo, WhatsApp: l.Whatsapp, Principal: l.Principal})
	}
	return telefones, nil
}

// SubstituirTelefones troca a lista inteira: exclui o que saiu dela, cria o que não tem id e
// atualiza o resto. Id que não é da pessoa devolve ErrRegistroNaoEncontrado (RN-016), e a
// transação de quem chamou desfaz tudo.
func (r *ClientesRepo) SubstituirTelefones(ctx context.Context, usuarioID uuid.UUID, telefones []domain.Telefone) error {
	mantidos := make([]uuid.UUID, 0, len(telefones))
	for _, t := range telefones {
		if t.ID != uuid.Nil {
			mantidos = append(mantidos, t.ID)
		}
	}
	err := r.q.ExcluirTelefonesForaDaLista(ctx, sqlc.ExcluirTelefonesForaDaListaParams{UsuarioID: usuarioID, IdsMantidos: mantidos})
	if err != nil {
		return fmt.Errorf("excluir telefones: %w", traduzir(err))
	}
	if err := r.q.DesmarcarTelefonesPrincipais(ctx, usuarioID); err != nil {
		return fmt.Errorf("desmarcar telefone principal: %w", traduzir(err))
	}

	for _, t := range telefones {
		if t.ID == uuid.Nil {
			err := r.q.CriarTelefone(ctx, sqlc.CriarTelefoneParams{
				ID: domain.NovoID(), UsuarioID: usuarioID, Numero: t.Numero, Rotulo: t.Rotulo, Whatsapp: t.WhatsApp, Principal: t.Principal,
			})
			if err != nil {
				return fmt.Errorf("criar telefone: %w", traduzir(err))
			}
			continue
		}
		alteradas, err := r.q.AtualizarTelefone(ctx, sqlc.AtualizarTelefoneParams{
			ID: t.ID, UsuarioID: usuarioID, Numero: t.Numero, Rotulo: t.Rotulo, Whatsapp: t.WhatsApp, Principal: t.Principal,
		})
		if err != nil {
			return fmt.Errorf("atualizar telefone: %w", traduzir(err))
		}
		if alteradas == 0 {
			return fmt.Errorf("telefone %s: %w", t.ID, domain.ErrRegistroNaoEncontrado)
		}
	}
	return nil
}

// ListarEnderecos devolve os endereços da pessoa, na ordem em que foram criados.
func (r *ClientesRepo) ListarEnderecos(ctx context.Context, usuarioID uuid.UUID) ([]domain.Endereco, error) {
	linhas, err := r.q.ListarEnderecos(ctx, usuarioID)
	if err != nil {
		return nil, fmt.Errorf("listar endereços: %w", traduzir(err))
	}
	enderecos := make([]domain.Endereco, 0, len(linhas))
	for _, l := range linhas {
		enderecos = append(enderecos, domain.Endereco{
			ID: l.ID, Rotulo: l.Rotulo, Destinatario: l.Destinatario, CEP: l.Cep, Logradouro: l.Logradouro, Numero: l.Numero,
			Complemento: l.Complemento.String, Bairro: l.Bairro, Cidade: l.Cidade, UF: l.Uf, Principal: l.Principal,
		})
	}
	return enderecos, nil
}

// SubstituirEnderecos troca a lista inteira, com as mesmas regras de SubstituirTelefones.
func (r *ClientesRepo) SubstituirEnderecos(ctx context.Context, usuarioID uuid.UUID, enderecos []domain.Endereco) error {
	mantidos := make([]uuid.UUID, 0, len(enderecos))
	for _, e := range enderecos {
		if e.ID != uuid.Nil {
			mantidos = append(mantidos, e.ID)
		}
	}
	err := r.q.ExcluirEnderecosForaDaLista(ctx, sqlc.ExcluirEnderecosForaDaListaParams{UsuarioID: usuarioID, IdsMantidos: mantidos})
	if err != nil {
		return fmt.Errorf("excluir endereços: %w", traduzir(err))
	}
	if err := r.q.DesmarcarEnderecosPrincipais(ctx, usuarioID); err != nil {
		return fmt.Errorf("desmarcar endereço principal: %w", traduzir(err))
	}

	for _, e := range enderecos {
		if e.ID == uuid.Nil {
			err := r.q.CriarEndereco(ctx, sqlc.CriarEnderecoParams{
				ID: domain.NovoID(), UsuarioID: usuarioID, Rotulo: e.Rotulo, Destinatario: e.Destinatario, Cep: e.CEP,
				Logradouro: e.Logradouro, Numero: e.Numero, Complemento: texto(e.Complemento), Bairro: e.Bairro,
				Cidade: e.Cidade, Uf: e.UF, Principal: e.Principal,
			})
			if err != nil {
				return fmt.Errorf("criar endereço: %w", traduzir(err))
			}
			continue
		}
		alteradas, err := r.q.AtualizarEndereco(ctx, sqlc.AtualizarEnderecoParams{
			ID: e.ID, UsuarioID: usuarioID, Rotulo: e.Rotulo, Destinatario: e.Destinatario, Cep: e.CEP,
			Logradouro: e.Logradouro, Numero: e.Numero, Complemento: texto(e.Complemento), Bairro: e.Bairro,
			Cidade: e.Cidade, Uf: e.UF, Principal: e.Principal,
		})
		if err != nil {
			return fmt.Errorf("atualizar endereço: %w", traduzir(err))
		}
		if alteradas == 0 {
			return fmt.Errorf("endereço %s: %w", e.ID, domain.ErrRegistroNaoEncontrado)
		}
	}
	return nil
}

// UsuarioTemPedidoPago diz se a conta já tem pedido pago (RN-020).
func (r *ClientesRepo) UsuarioTemPedidoPago(ctx context.Context, usuarioID uuid.UUID) (bool, error) {
	pago, err := r.q.UsuarioTemPedidoPago(ctx, usuarioID)
	if err != nil {
		return false, fmt.Errorf("conferir pedido pago: %w", traduzir(err))
	}
	return pago, nil
}
