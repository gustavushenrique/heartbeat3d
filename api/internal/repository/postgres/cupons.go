package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// CuponsRepo lê e grava cupons e usos (docs/features/cupons.md). O pedido usa o repositório sobre
// a transação dele: a trava do cupom, a contagem e a reserva acontecem juntas (RN-069).
type CuponsRepo struct {
	q      *sqlc.Queries
	acesso *AcessoRepo
}

// NewCuponsRepo recebe o pool ou uma transação.
func NewCuponsRepo(db sqlc.DBTX) *CuponsRepo {
	return &CuponsRepo{q: sqlc.New(db), acesso: NewAcessoRepo(db)}
}

// linhaDeCupom são as colunas comuns às consultas de cupom, para uma conversão só.
type linhaDeCupom struct {
	ID                     uuid.UUID
	Codigo                 string
	Descricao              string
	TextoDestaque          pgtype.Text
	Tipo                   string
	PercentualCentesimos   int64
	ValorCentavos          pgtype.Int8
	DescontoMaximoCentavos pgtype.Int8
	Aplicacao              string
	Escopo                 string
	ValorMinimoCentavos    pgtype.Int8
	LimiteUsosTotal        pgtype.Int4
	LimiteUsosCliente      pgtype.Int4
	SoPrimeiraCompra       bool
	AceitaKit              bool
	DestacarNoProduto      bool
	ValidoDe               pgtype.Date
	ValidoAte              pgtype.Date
	Ativo                  bool
}

func (l linhaDeCupom) dominio() domain.Cupom {
	c := domain.Cupom{
		ID: l.ID, Codigo: l.Codigo, Descricao: l.Descricao, TextoDestaque: l.TextoDestaque.String, Tipo: l.Tipo,
		PercentualCentesimos: l.PercentualCentesimos, ValorCentavos: l.ValorCentavos.Int64,
		DescontoMaximoCentavos: l.DescontoMaximoCentavos.Int64, Aplicacao: l.Aplicacao, Escopo: l.Escopo,
		ValorMinimoCentavos: l.ValorMinimoCentavos.Int64, LimiteUsosTotal: int(l.LimiteUsosTotal.Int32),
		LimiteUsosCliente: int(l.LimiteUsosCliente.Int32), SoPrimeiraCompra: l.SoPrimeiraCompra, AceitaKit: l.AceitaKit,
		DestacarNoProduto: l.DestacarNoProduto, ValidoDe: l.ValidoDe.Time, Ativo: l.Ativo,
	}
	if l.ValidoAte.Valid {
		ate := l.ValidoAte.Time
		c.ValidoAte = &ate
	}
	return c
}

// completarEscopo lê os produtos e as categorias de cada cupom de uma vez.
func (r *CuponsRepo) completarEscopo(ctx context.Context, cupons []domain.Cupom) error {
	if len(cupons) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(cupons))
	posicao := map[uuid.UUID]int{}
	for i, c := range cupons {
		ids = append(ids, c.ID)
		posicao[c.ID] = i
	}
	produtos, err := r.q.ListarProdutosDosCupons(ctx, ids)
	if err != nil {
		return fmt.Errorf("listar produtos dos cupons: %w", traduzir(err))
	}
	for _, p := range produtos {
		c := &cupons[posicao[p.CupomID]]
		c.ProdutoIDs = append(c.ProdutoIDs, p.ProdutoID)
	}
	categorias, err := r.q.ListarCategoriasDosCupons(ctx, ids)
	if err != nil {
		return fmt.Errorf("listar categorias dos cupons: %w", traduzir(err))
	}
	for _, c := range categorias {
		cupom := &cupons[posicao[c.CupomID]]
		cupom.Categorias = append(cupom.Categorias, c.Caminho)
	}
	return nil
}

// CupomPorCodigo acha o cupom pelo código, sem diferenciar maiúscula. Inexistente é
// ErrCupomInvalido, a mesma resposta do desativado (RN-060).
func (r *CuponsRepo) CupomPorCodigo(ctx context.Context, codigo string) (domain.Cupom, error) {
	l, err := r.q.BuscarCupomPorCodigo(ctx, codigo)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.Cupom{}, fmt.Errorf("buscar cupom: %w", domain.ErrCupomInvalido)
		}
		return domain.Cupom{}, fmt.Errorf("buscar cupom: %w", err)
	}
	cupons := []domain.Cupom{linhaDeCupom(l).dominio()}
	if err := r.completarEscopo(ctx, cupons); err != nil {
		return domain.Cupom{}, err
	}
	return cupons[0], nil
}

// CuponsAutomaticos devolve os automáticos ativos (RN-065).
func (r *CuponsRepo) CuponsAutomaticos(ctx context.Context) ([]domain.Cupom, error) {
	linhas, err := r.q.ListarCuponsAutomaticos(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar cupons automáticos: %w", traduzir(err))
	}
	cupons := make([]domain.Cupom, 0, len(linhas))
	for _, l := range linhas {
		cupons = append(cupons, linhaDeCupom(l).dominio())
	}
	return cupons, r.completarEscopo(ctx, cupons)
}

// CuponsEmDestaque devolve os cupons marcados para a página do produto (RN-065).
func (r *CuponsRepo) CuponsEmDestaque(ctx context.Context) ([]domain.Cupom, error) {
	linhas, err := r.q.ListarCuponsEmDestaque(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar cupons em destaque: %w", traduzir(err))
	}
	cupons := make([]domain.Cupom, 0, len(linhas))
	for _, l := range linhas {
		cupons = append(cupons, linhaDeCupom(l).dominio())
	}
	return cupons, r.completarEscopo(ctx, cupons)
}

// TravarCupons trava as linhas até o fim da transação (RN-069).
func (r *CuponsRepo) TravarCupons(ctx context.Context, ids []uuid.UUID) error {
	if err := r.q.TravarCupons(ctx, ids); err != nil {
		return fmt.Errorf("travar cupons: %w", traduzir(err))
	}
	return nil
}

// UsosDosCupons conta os usos reservados e confirmados de cada cupom, no total e do cliente.
func (r *CuponsRepo) UsosDosCupons(ctx context.Context, ids []uuid.UUID, usuarioID *uuid.UUID, cpf string) (map[uuid.UUID]domain.UsosDoCupom, error) {
	linhas, err := r.q.ContarUsosDosCupons(ctx, sqlc.ContarUsosDosCuponsParams{CupomIds: ids, UsuarioID: idNulo(usuarioID), Cpf: texto(cpf)})
	if err != nil {
		return nil, fmt.Errorf("contar usos dos cupons: %w", traduzir(err))
	}
	usos := make(map[uuid.UUID]domain.UsosDoCupom, len(linhas))
	for _, l := range linhas {
		usos[l.CupomID] = domain.UsosDoCupom{Total: int(l.Total), DoCliente: int(l.DoCliente)}
	}
	return usos, nil
}

// ClienteTemPedidoPago diz se a conta ou o CPF já têm pedido pago (RN-064).
func (r *CuponsRepo) ClienteTemPedidoPago(ctx context.Context, usuarioID *uuid.UUID, cpf string) (bool, error) {
	pago, err := r.q.ClienteTemPedidoPago(ctx, sqlc.ClienteTemPedidoPagoParams{UsuarioID: idNulo(usuarioID), Cpf: texto(cpf)})
	if err != nil {
		return false, fmt.Errorf("conferir pedido pago do cliente: %w", traduzir(err))
	}
	return pago, nil
}

// ReservarUso grava o uso como reservado (RN-069).
func (r *CuponsRepo) ReservarUso(ctx context.Context, u domain.ReservaDoCupom) error {
	err := r.q.ReservarUsoDoCupom(ctx, sqlc.ReservarUsoDoCupomParams{
		ID: domain.NovoID(), CupomID: u.CupomID, PedidoID: u.PedidoID, UsuarioID: u.UsuarioID, Cpf: u.CPF, DescontoCentavos: u.DescontoCentavos,
		ReservadoAte: momento(&u.ReservadoAte),
	})
	if err != nil {
		return fmt.Errorf("reservar uso do cupom: %w", traduzir(err))
	}
	return nil
}

// LiberarUso devolve a vaga do pedido cancelado ou expirado (RN-069).
func (r *CuponsRepo) LiberarUso(ctx context.Context, pedidoID uuid.UUID) error {
	if err := r.q.LiberarUsoDoCupom(ctx, pedidoID); err != nil {
		return fmt.Errorf("liberar uso do cupom: %w", traduzir(err))
	}
	return nil
}

// ---------- Admin ----------

// ListarDoAdmin devolve os cupons com os filtros e a contagem de usos.
func (r *CuponsRepo) ListarDoAdmin(ctx context.Context, f domain.FiltroDeCupons) ([]domain.CupomDoAdmin, error) {
	params := sqlc.ListarCuponsDoAdminParams{Aplicacao: texto(f.Aplicacao), Busca: texto(f.Busca)}
	if f.Ativo != nil {
		params.Ativo = pgtype.Bool{Bool: *f.Ativo, Valid: true}
	}
	linhas, err := r.q.ListarCuponsDoAdmin(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("listar cupons: %w", traduzir(err))
	}
	cupons := make([]domain.Cupom, 0, len(linhas))
	for _, l := range linhas {
		cupons = append(cupons, linhaDeCupom{
			ID: l.ID, Codigo: l.Codigo, Descricao: l.Descricao, TextoDestaque: l.TextoDestaque, Tipo: l.Tipo,
			PercentualCentesimos: l.PercentualCentesimos, ValorCentavos: l.ValorCentavos, DescontoMaximoCentavos: l.DescontoMaximoCentavos,
			Aplicacao: l.Aplicacao, Escopo: l.Escopo, ValorMinimoCentavos: l.ValorMinimoCentavos, LimiteUsosTotal: l.LimiteUsosTotal,
			LimiteUsosCliente: l.LimiteUsosCliente, SoPrimeiraCompra: l.SoPrimeiraCompra, AceitaKit: l.AceitaKit,
			DestacarNoProduto: l.DestacarNoProduto, ValidoDe: l.ValidoDe, ValidoAte: l.ValidoAte, Ativo: l.Ativo,
		}.dominio())
	}
	if err := r.completarEscopo(ctx, cupons); err != nil {
		return nil, err
	}
	lista := make([]domain.CupomDoAdmin, 0, len(cupons))
	for i, c := range cupons {
		lista = append(lista, domain.CupomDoAdmin{Cupom: c, UsosReservados: int(linhas[i].UsosReservados), UsosConfirmados: int(linhas[i].UsosConfirmados)})
	}
	return lista, nil
}

// BuscarDoAdmin devolve um cupom com o escopo e os usos.
func (r *CuponsRepo) BuscarDoAdmin(ctx context.Context, id uuid.UUID) (domain.CupomDoAdmin, error) {
	l, err := r.q.BuscarCupomDoAdmin(ctx, id)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.CupomDoAdmin{}, fmt.Errorf("buscar cupom: %w", domain.ErrCupomNaoEncontrado)
		}
		return domain.CupomDoAdmin{}, fmt.Errorf("buscar cupom: %w", err)
	}
	cupons := []domain.Cupom{linhaDeCupom{
		ID: l.ID, Codigo: l.Codigo, Descricao: l.Descricao, TextoDestaque: l.TextoDestaque, Tipo: l.Tipo,
		PercentualCentesimos: l.PercentualCentesimos, ValorCentavos: l.ValorCentavos, DescontoMaximoCentavos: l.DescontoMaximoCentavos,
		Aplicacao: l.Aplicacao, Escopo: l.Escopo, ValorMinimoCentavos: l.ValorMinimoCentavos, LimiteUsosTotal: l.LimiteUsosTotal,
		LimiteUsosCliente: l.LimiteUsosCliente, SoPrimeiraCompra: l.SoPrimeiraCompra, AceitaKit: l.AceitaKit,
		DestacarNoProduto: l.DestacarNoProduto, ValidoDe: l.ValidoDe, ValidoAte: l.ValidoAte, Ativo: l.Ativo,
	}.dominio()}
	if err := r.completarEscopo(ctx, cupons); err != nil {
		return domain.CupomDoAdmin{}, err
	}
	return domain.CupomDoAdmin{Cupom: cupons[0], UsosReservados: int(l.UsosReservados), UsosConfirmados: int(l.UsosConfirmados)}, nil
}

// TravarDoAdmin trava o cupom na edição, para a conferência de uso não correr com um pedido.
func (r *CuponsRepo) TravarDoAdmin(ctx context.Context, id uuid.UUID) error {
	if err := r.q.TravarCupomDoAdmin(ctx, id); err != nil {
		return fmt.Errorf("travar cupom: %w", traduzir(err))
	}
	return nil
}

func dataNula(t *time.Time) pgtype.Date {
	if t == nil {
		return pgtype.Date{}
	}
	return pgtype.Date{Time: *t, Valid: true}
}

func inteiroNulo(v int64) pgtype.Int8 { return pgtype.Int8{Int64: v, Valid: v != 0} }
func int4Nulo(v int) pgtype.Int4      { return pgtype.Int4{Int32: int32(v), Valid: v != 0} }

// Criar grava o cupom (sem o escopo).
func (r *CuponsRepo) Criar(ctx context.Context, c domain.Cupom) error {
	err := r.q.CriarCupom(ctx, sqlc.CriarCupomParams{
		ID: c.ID, Codigo: c.Codigo, Descricao: c.Descricao, TextoDestaque: texto(c.TextoDestaque), Tipo: c.Tipo,
		PercentualCentesimos: inteiroNulo(c.PercentualCentesimos), ValorCentavos: inteiroNulo(c.ValorCentavos),
		DescontoMaximoCentavos: inteiroNulo(c.DescontoMaximoCentavos), Aplicacao: c.Aplicacao, Escopo: c.Escopo,
		ValorMinimoCentavos: inteiroNulo(c.ValorMinimoCentavos), LimiteUsosTotal: int4Nulo(c.LimiteUsosTotal),
		LimiteUsosCliente: int4Nulo(c.LimiteUsosCliente), SoPrimeiraCompra: c.SoPrimeiraCompra, AceitaKit: c.AceitaKit,
		DestacarNoProduto: c.DestacarNoProduto, ValidoDe: pgtype.Date{Time: c.ValidoDe, Valid: true}, ValidoAte: dataNula(c.ValidoAte), Ativo: c.Ativo,
	})
	if err != nil {
		return fmt.Errorf("criar cupom: %w", traduzir(err))
	}
	return nil
}

// Atualizar grava a edição inteira do cupom (sem o escopo).
func (r *CuponsRepo) Atualizar(ctx context.Context, c domain.Cupom) error {
	err := r.q.AtualizarCupom(ctx, sqlc.AtualizarCupomParams{
		ID: c.ID, Codigo: c.Codigo, Descricao: c.Descricao, TextoDestaque: texto(c.TextoDestaque), Tipo: c.Tipo,
		PercentualCentesimos: inteiroNulo(c.PercentualCentesimos), ValorCentavos: inteiroNulo(c.ValorCentavos),
		DescontoMaximoCentavos: inteiroNulo(c.DescontoMaximoCentavos), Aplicacao: c.Aplicacao, Escopo: c.Escopo,
		ValorMinimoCentavos: inteiroNulo(c.ValorMinimoCentavos), LimiteUsosTotal: int4Nulo(c.LimiteUsosTotal),
		LimiteUsosCliente: int4Nulo(c.LimiteUsosCliente), SoPrimeiraCompra: c.SoPrimeiraCompra, AceitaKit: c.AceitaKit,
		DestacarNoProduto: c.DestacarNoProduto, ValidoDe: pgtype.Date{Time: c.ValidoDe, Valid: true}, ValidoAte: dataNula(c.ValidoAte), Ativo: c.Ativo,
	})
	if err != nil {
		return fmt.Errorf("atualizar cupom: %w", traduzir(err))
	}
	return nil
}

// Excluir faz a exclusão lógica (RN-153).
func (r *CuponsRepo) Excluir(ctx context.Context, id uuid.UUID) error {
	if err := r.q.ExcluirCupom(ctx, id); err != nil {
		return fmt.Errorf("excluir cupom: %w", traduzir(err))
	}
	return nil
}

// DefinirEscopo troca as listas de produtos e categorias do cupom inteiras.
func (r *CuponsRepo) DefinirEscopo(ctx context.Context, cupomID uuid.UUID, produtos, categorias []uuid.UUID) error {
	if err := r.q.ApagarEscopoDoCupom(ctx, cupomID); err != nil {
		return fmt.Errorf("apagar produtos do cupom: %w", traduzir(err))
	}
	if err := r.q.ApagarCategoriasDoCupom(ctx, cupomID); err != nil {
		return fmt.Errorf("apagar categorias do cupom: %w", traduzir(err))
	}
	for _, p := range produtos {
		if err := r.q.IncluirProdutoNoCupom(ctx, sqlc.IncluirProdutoNoCupomParams{CupomID: cupomID, ProdutoID: p}); err != nil {
			return fmt.Errorf("incluir produto no cupom: %w", traduzir(err))
		}
	}
	for _, c := range categorias {
		if err := r.q.IncluirCategoriaNoCupom(ctx, sqlc.IncluirCategoriaNoCupomParams{CupomID: cupomID, CategoriaID: c}); err != nil {
			return fmt.Errorf("incluir categoria no cupom: %w", traduzir(err))
		}
	}
	return nil
}

// CategoriasPorCaminho liga cada caminho ("decoracao", "decoracao/porta") ao id da categoria.
func (r *CuponsRepo) CategoriasPorCaminho(ctx context.Context, caminhos []string) (map[string]uuid.UUID, error) {
	linhas, err := r.q.BuscarCategoriasPorCaminho(ctx, caminhos)
	if err != nil {
		return nil, fmt.Errorf("buscar categorias: %w", traduzir(err))
	}
	ids := make(map[string]uuid.UUID, len(linhas))
	for _, l := range linhas {
		ids[l.Caminho] = l.ID
	}
	return ids, nil
}

// ProdutosExistentes devolve, dos ids pedidos, os que existem.
func (r *CuponsRepo) ProdutosExistentes(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error) {
	existentes, err := r.q.ListarProdutosExistentes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("conferir produtos: %w", traduzir(err))
	}
	return existentes, nil
}

// TemUso diz se o cupom tem uso confirmado e se tem algum uso (RN-069).
func (r *CuponsRepo) TemUso(ctx context.Context, id uuid.UUID) (confirmado, algum bool, err error) {
	l, err := r.q.CupomTemUso(ctx, id)
	if err != nil {
		return false, false, fmt.Errorf("conferir uso do cupom: %w", traduzir(err))
	}
	return l.Confirmado, l.Algum, nil
}

// Usos devolve uma página dos usos do cupom, do mais novo para o mais antigo.
func (r *CuponsRepo) Usos(ctx context.Context, id uuid.UUID, pagina, porPagina int) ([]domain.UsoDoCupomNoAdmin, int, error) {
	total, err := r.q.ContarUsosDoCupom(ctx, id)
	if err != nil {
		return nil, 0, fmt.Errorf("contar usos do cupom: %w", traduzir(err))
	}
	linhas, err := r.q.ListarUsosDoCupom(ctx, sqlc.ListarUsosDoCupomParams{CupomID: id, Limite: int32(porPagina), Deslocamento: int32((pagina - 1) * porPagina)})
	if err != nil {
		return nil, 0, fmt.Errorf("listar usos do cupom: %w", traduzir(err))
	}
	usos := make([]domain.UsoDoCupomNoAdmin, 0, len(linhas))
	for _, l := range linhas {
		usos = append(usos, domain.UsoDoCupomNoAdmin{
			Situacao: l.Situacao, DescontoCentavos: l.DescontoCentavos, CriadoEm: l.CriadoEm,
			PedidoID: l.PedidoID, PedidoNumero: l.Numero, Cliente: l.ClienteNome, PedidoStatus: l.Status,
		})
	}
	return usos, int(total), nil
}

// RegistrarAuditoria grava a escrita do admin na mesma transação (RN-140).
func (r *CuponsRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	return r.acesso.RegistrarAuditoria(ctx, e)
}

func idNulo(id *uuid.UUID) uuid.NullUUID {
	if id == nil {
		return uuid.NullUUID{}
	}
	return uuid.NullUUID{UUID: *id, Valid: true}
}
