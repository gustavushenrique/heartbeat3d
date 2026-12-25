package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// EnvioRepo guarda a configuração da loja, as embalagens, a etiqueta e o rastreio (módulo 9.2). A
// mudança de status, o histórico, a auditoria e o e-mail vêm do repositório de pagamentos, na
// mesma transação.
type EnvioRepo struct {
	*PagamentosRepo
	q *sqlc.Queries
}

// NewEnvioRepo recebe o pool ou uma transação.
func NewEnvioRepo(db sqlc.DBTX) *EnvioRepo {
	return &EnvioRepo{PagamentosRepo: NewPagamentosRepo(db), q: sqlc.New(db)}
}

// RemetenteDaLoja lê o remetente da configuração (RN-176). Antes da primeira configuração, os
// campos vêm vazios.
func (r *EnvioRepo) RemetenteDaLoja(ctx context.Context) (domain.RemetenteDaLoja, error) {
	return remetenteDaLoja(ctx, r.q)
}

func remetenteDaLoja(ctx context.Context, q *sqlc.Queries) (domain.RemetenteDaLoja, error) {
	c, err := q.ConfiguracaoDaLoja(ctx)
	if err != nil {
		return domain.RemetenteDaLoja{}, fmt.Errorf("ler a configuração da loja: %w", traduzir(err))
	}
	return domain.RemetenteDaLoja{
		Nome: c.RemetenteNome.String, CPF: c.RemetenteCpf.String, Telefone: c.RemetenteTelefone.String,
		Email: c.RemetenteEmail.String, CEP: c.RemetenteCep.String, Logradouro: c.RemetenteLogradouro.String,
		Numero: c.RemetenteNumero.String, Complemento: c.RemetenteComplemento.String, Bairro: c.RemetenteBairro.String,
		Cidade: c.RemetenteCidade.String, UF: c.RemetenteUf.String,
	}, nil
}

// SalvarRemetente grava o remetente já conferido. O complemento vazio vira NULL, como os outros.
func (r *EnvioRepo) SalvarRemetente(ctx context.Context, rem domain.RemetenteDaLoja) error {
	err := r.q.SalvarRemetente(ctx, sqlc.SalvarRemetenteParams{
		Nome: texto(rem.Nome), Cpf: texto(rem.CPF), Telefone: texto(rem.Telefone), Email: texto(rem.Email),
		Cep: texto(rem.CEP), Logradouro: texto(rem.Logradouro), Numero: texto(rem.Numero),
		Complemento: texto(rem.Complemento), Bairro: texto(rem.Bairro), Cidade: texto(rem.Cidade), Uf: texto(rem.UF),
	})
	if err != nil {
		return fmt.Errorf("salvar o remetente: %w", traduzir(err))
	}
	return nil
}

// ListarEmbalagens devolve as caixas da loja, da menor para a maior.
func (r *EnvioRepo) ListarEmbalagens(ctx context.Context) ([]domain.EmbalagemDeEnvio, error) {
	linhas, err := r.q.ListarEmbalagens(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar embalagens: %w", traduzir(err))
	}
	embalagens := make([]domain.EmbalagemDeEnvio, 0, len(linhas))
	for _, l := range linhas {
		embalagens = append(embalagens, embalagemDoBanco(l))
	}
	return embalagens, nil
}

// BuscarEmbalagem devolve a caixa não excluída.
func (r *EnvioRepo) BuscarEmbalagem(ctx context.Context, id uuid.UUID) (domain.EmbalagemDeEnvio, error) {
	l, err := r.q.BuscarEmbalagem(ctx, id)
	if err != nil {
		return domain.EmbalagemDeEnvio{}, embalagemNaoEncontrada(err)
	}
	return embalagemDoBanco(l), nil
}

// CriarEmbalagem grava a caixa nova.
func (r *EnvioRepo) CriarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio) error {
	err := r.q.CriarEmbalagem(ctx, sqlc.CriarEmbalagemParams{
		ID: e.ID, Nome: e.Nome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm, PesoG: e.PesoG,
	})
	if err != nil {
		return fmt.Errorf("criar embalagem: %w", traduzir(err))
	}
	return nil
}

// AtualizarEmbalagem grava a caixa inteira.
func (r *EnvioRepo) AtualizarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio) error {
	n, err := r.q.AtualizarEmbalagem(ctx, sqlc.AtualizarEmbalagemParams{
		ID: e.ID, Nome: e.Nome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm, PesoG: e.PesoG,
	})
	if err != nil {
		return fmt.Errorf("atualizar embalagem: %w", traduzir(err))
	}
	if n == 0 {
		return domain.ErrEmbalagemNaoEncontrada
	}
	return nil
}

// ExcluirEmbalagem marca a caixa como excluída. A etiqueta já comprada guarda cópia dela (RN-177).
func (r *EnvioRepo) ExcluirEmbalagem(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirEmbalagem(ctx, id)
	if err != nil {
		return fmt.Errorf("excluir embalagem: %w", traduzir(err))
	}
	if n == 0 {
		return domain.ErrEmbalagemNaoEncontrada
	}
	return nil
}

// BuscarEtiqueta devolve a etiqueta do pedido, ou ErrRegistroNaoEncontrado se ainda não há.
func (r *EnvioRepo) BuscarEtiqueta(ctx context.Context, pedidoID uuid.UUID) (domain.Etiqueta, error) {
	l, err := r.q.BuscarEtiqueta(ctx, pedidoID)
	if err != nil {
		return domain.Etiqueta{}, fmt.Errorf("buscar etiqueta: %w", traduzir(err))
	}
	e := domain.Etiqueta{
		ID: l.ID, PedidoID: l.PedidoID, Situacao: domain.SituacaoDaEtiqueta(l.Situacao), EnvioID: l.EnvioID,
		Protocolo: l.Protocolo.String, CodigoRastreio: l.CodigoRastreio.String, EmbalagemNome: l.EmbalagemNome,
		LarguraMm: l.LarguraMm, AlturaMm: l.AlturaMm, ProfundidadeMm: l.ProfundidadeMm,
		PesoConteudoG: l.PesoConteudoG, PesoTotalG: l.PesoTotalG, CriadoPor: l.CriadoPor, CriadoEm: l.CriadoEm, AtualizadoEm: l.AtualizadoEm,
	}
	if l.CustoCentavos.Valid {
		custo := l.CustoCentavos.Int64
		e.CustoCentavos = &custo
	}
	return e, nil
}

// InserirEtiqueta grava a etiqueta no primeiro passo, com o envio já no carrinho do Melhor Envio.
func (r *EnvioRepo) InserirEtiqueta(ctx context.Context, e domain.Etiqueta) error {
	err := r.q.InserirEtiqueta(ctx, sqlc.InserirEtiquetaParams{
		ID: e.ID, PedidoID: e.PedidoID, EnvioID: e.EnvioID, Protocolo: texto(e.Protocolo), CustoCentavos: centavosNulos(e.CustoCentavos),
		EmbalagemNome: e.EmbalagemNome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm,
		PesoConteudoG: e.PesoConteudoG, PesoTotalG: e.PesoTotalG, CriadoPor: e.CriadoPor,
	})
	if err != nil {
		return fmt.Errorf("gravar etiqueta: %w", traduzir(err))
	}
	return nil
}

// TrocarEnvioNoCarrinho põe outro envio no lugar do que ainda não foi pago (RN-177).
func (r *EnvioRepo) TrocarEnvioNoCarrinho(ctx context.Context, e domain.Etiqueta) error {
	err := r.q.TrocarEnvioNoCarrinho(ctx, sqlc.TrocarEnvioNoCarrinhoParams{
		PedidoID: e.PedidoID, EnvioID: e.EnvioID, Protocolo: texto(e.Protocolo), CustoCentavos: centavosNulos(e.CustoCentavos),
		EmbalagemNome: e.EmbalagemNome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm,
		PesoConteudoG: e.PesoConteudoG, PesoTotalG: e.PesoTotalG, CriadoPor: e.CriadoPor,
	})
	if err != nil {
		return fmt.Errorf("trocar o envio no carrinho: %w", traduzir(err))
	}
	return nil
}

// MarcarEtiquetaPaga registra que a compra com o saldo passou.
func (r *EnvioRepo) MarcarEtiquetaPaga(ctx context.Context, pedidoID uuid.UUID) error {
	if err := r.q.MarcarEtiquetaPaga(ctx, pedidoID); err != nil {
		return fmt.Errorf("marcar etiqueta paga: %w", traduzir(err))
	}
	return nil
}

// MarcarEtiquetaGerada grava o código de rastreio e o custo final.
func (r *EnvioRepo) MarcarEtiquetaGerada(ctx context.Context, pedidoID uuid.UUID, codigo string, custo *int64) error {
	err := r.q.MarcarEtiquetaGerada(ctx, sqlc.MarcarEtiquetaGeradaParams{PedidoID: pedidoID, CodigoRastreio: texto(codigo), CustoCentavos: centavosNulos(custo)})
	if err != nil {
		return fmt.Errorf("marcar etiqueta gerada: %w", traduzir(err))
	}
	return nil
}

// RegistrarEventoDeRastreio grava o evento e diz se ele é novo. O repetido é ignorado pela chave
// única (RN-163).
func (r *EnvioRepo) RegistrarEventoDeRastreio(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoRastreio) (bool, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return false, fmt.Errorf("gerar o id do evento de rastreio: %w", err)
	}
	n, err := r.q.RegistrarEventoDeRastreio(ctx, sqlc.RegistrarEventoDeRastreioParams{ID: id, PedidoID: pedidoID, Evento: string(e.Evento), OcorridoEm: e.OcorridoEm.UTC()})
	if err != nil {
		return false, fmt.Errorf("gravar evento de rastreio: %w", traduzir(err))
	}
	return n > 0, nil
}

// EnviosParaConsultar devolve as etiquetas pagas sem código ainda e, sem soPagas, também os envios à
// espera da postagem ou da entrega.
func (r *EnvioRepo) EnviosParaConsultar(ctx context.Context, soPagas bool) ([]domain.EnvioParaConsultar, error) {
	linhas, err := r.q.EnviosParaConsultar(ctx, soPagas)
	if err != nil {
		return nil, fmt.Errorf("listar envios para consultar: %w", traduzir(err))
	}
	envios := make([]domain.EnvioParaConsultar, 0, len(linhas))
	for _, l := range linhas {
		envios = append(envios, domain.EnvioParaConsultar{PedidoID: l.PedidoID, EnvioID: l.EnvioID})
	}
	return envios, nil
}

// PesoDosItens soma os pesos embalados cadastrados dos itens do pedido, para referência (RN-177).
func (r *EnvioRepo) PesoDosItens(ctx context.Context, pedidoID uuid.UUID) (int32, error) {
	peso, err := r.q.PesoDosItensDoPedido(ctx, pedidoID)
	if err != nil {
		return 0, fmt.Errorf("somar o peso dos itens: %w", traduzir(err))
	}
	return peso, nil
}

func embalagemDoBanco(l sqlc.Embalagem) domain.EmbalagemDeEnvio {
	return domain.EmbalagemDeEnvio{
		ID: l.ID, Nome: l.Nome, LarguraMm: l.LarguraMm, AlturaMm: l.AlturaMm, ProfundidadeMm: l.ProfundidadeMm,
		PesoG: l.PesoG, CriadoEm: l.CriadoEm, AtualizadoEm: l.AtualizadoEm,
	}
}

func embalagemNaoEncontrada(err error) error {
	err = traduzir(err)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.ErrEmbalagemNaoEncontrada
	}
	return fmt.Errorf("buscar embalagem: %w", err)
}

func centavosNulos(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}
