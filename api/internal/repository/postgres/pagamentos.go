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

// PagamentosRepo grava e lê pagamentos, estornos e avisos do gateway (docs/features/pagamentos.md).
// O pedido, o histórico, o e-mail e o cupom vêm do repositório de pedidos, na mesma transação:
// o pedido só muda junto com o pagamento que o mudou.
type PagamentosRepo struct {
	*PedidosRepo
	q *sqlc.Queries
}

// NewPagamentosRepo recebe o pool ou uma transação.
func NewPagamentosRepo(db sqlc.DBTX) *PagamentosRepo {
	return &PagamentosRepo{PedidosRepo: NewPedidosRepo(db), q: sqlc.New(db)}
}

// CriarPagamento grava a cobrança como o gateway a devolveu.
func (r *PagamentosRepo) CriarPagamento(ctx context.Context, p domain.Pagamento) error {
	params := sqlc.CriarPagamentoParams{
		ID: p.ID, PedidoID: p.PedidoID, Forma: p.Forma, Gateway: p.Gateway, GatewayOrderID: p.GatewayOrderID,
		GatewayPagamentoID: texto(p.GatewayPagamentoID), Situacao: string(p.Situacao), SituacaoDetalhe: texto(p.SituacaoDetalhe),
		ValorCentavos: p.ValorCentavos, ValorClienteCentavos: int8Nulo(p.ValorClienteCentavos),
		ExpiraEm: momento(p.ExpiraEm), AprovadoEm: momento(p.AprovadoEm), ChaveIdempotencia: p.Chave,
	}
	if p.Parcelas > 0 {
		params.Parcelas = pgtype.Int4{Int32: int32(p.Parcelas), Valid: true}
	}
	if p.Pix != nil {
		params.PixCopiaCola, params.PixQrBase64 = texto(p.Pix.CopiaECola), texto(p.Pix.QRBase64)
	}
	if err := r.q.CriarPagamento(ctx, params); err != nil {
		return fmt.Errorf("criar pagamento: %w", traduzir(err))
	}
	return nil
}

// AtualizarPagamento grava a última leitura do gateway.
func (r *PagamentosRepo) AtualizarPagamento(ctx context.Context, p domain.Pagamento) error {
	err := r.q.AtualizarPagamento(ctx, sqlc.AtualizarPagamentoParams{
		ID: p.ID, Situacao: string(p.Situacao), SituacaoDetalhe: texto(p.SituacaoDetalhe),
		GatewayPagamentoID: texto(p.GatewayPagamentoID), ValorClienteCentavos: int8Nulo(p.ValorClienteCentavos),
		TaxaCentavos: int8Nulo(p.TaxaCentavos), LiquidoCentavos: int8Nulo(p.LiquidoCentavos), AprovadoEm: momento(p.AprovadoEm),
	})
	if err != nil {
		return fmt.Errorf("atualizar pagamento: %w", traduzir(err))
	}
	return nil
}

// BuscarPagamentoPorChave devolve a cobrança já feita com a chave (RN-079, no pagamento).
func (r *PagamentosRepo) BuscarPagamentoPorChave(ctx context.Context, chave uuid.UUID) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.BuscarPagamentoPorChave(ctx, chave))
}

// BuscarPagamentoPorOrder devolve, travado, o pagamento de uma order do gateway.
func (r *PagamentosRepo) BuscarPagamentoPorOrder(ctx context.Context, gateway, orderID string) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.BuscarPagamentoPorOrder(ctx, sqlc.BuscarPagamentoPorOrderParams{Gateway: gateway, GatewayOrderID: orderID}))
}

// BuscarPagamentoPorID devolve o pagamento pelo nosso id (a referência externa do gateway).
func (r *PagamentosRepo) BuscarPagamentoPorID(ctx context.Context, id uuid.UUID) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.BuscarPagamentoPorID(ctx, id))
}

// BuscarPagamentoParaEstornar devolve, travado, o pagamento aprovado do pedido (RN-083).
func (r *PagamentosRepo) BuscarPagamentoParaEstornar(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.BuscarPagamentoParaEstornar(ctx, pedidoID))
}

// UltimoPagamento devolve a tentativa mais recente do pedido.
func (r *PagamentosRepo) UltimoPagamento(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.UltimoPagamentoDoPedido(ctx, pedidoID))
}

// PagamentoPendente devolve a cobrança pendente do pedido, se houver.
func (r *PagamentosRepo) PagamentoPendente(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error) {
	return pagamentoOuNada(r.q.PagamentoPendenteDoPedido(ctx, pedidoID))
}

// ListarPagamentos devolve todas as tentativas do pedido, da primeira à última.
func (r *PagamentosRepo) ListarPagamentos(ctx context.Context, pedidoID uuid.UUID) ([]domain.Pagamento, error) {
	linhas, err := r.q.ListarPagamentosDoPedido(ctx, pedidoID)
	if err != nil {
		return nil, fmt.Errorf("listar pagamentos: %w", traduzir(err))
	}
	pagamentos := make([]domain.Pagamento, 0, len(linhas))
	for _, l := range linhas {
		pagamentos = append(pagamentos, pagamentoDoBanco(l))
	}
	return pagamentos, nil
}

// EncerrarPagamentosPendentes encerra a cobrança pendente do pedido que venceu ou foi cancelado
// (RN-082, RN-087).
func (r *PagamentosRepo) EncerrarPagamentosPendentes(ctx context.Context, pedidoID uuid.UUID, situacao domain.SituacaoPagamento) error {
	err := r.q.EncerrarPagamentosPendentes(ctx, sqlc.EncerrarPagamentosPendentesParams{PedidoID: pedidoID, Situacao: string(situacao)})
	if err != nil {
		return fmt.Errorf("encerrar pagamentos pendentes: %w", traduzir(err))
	}
	return nil
}

// RegistrarAuditoria grava o estorno na trilha, na mesma transação (RN-083, RN-140).
func (r *PagamentosRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	return r.acesso.RegistrarAuditoria(ctx, e)
}

// CriarEstorno grava a devolução.
func (r *PagamentosRepo) CriarEstorno(ctx context.Context, e domain.Estorno) error {
	params := sqlc.CriarEstornoParams{
		ID: e.ID, PagamentoID: e.PagamentoID, ValorCentavos: e.ValorCentavos, IncluiFrete: e.IncluiFrete,
		Motivo: e.Motivo, Origem: e.Origem, UsuarioID: idNulo(e.UsuarioID), Situacao: string(e.Situacao),
		GatewayID: texto(e.GatewayID), TaxaDevolvidaCentavos: int8Nulo(e.TaxaDevolvidaCentavos),
		Comprovante: texto(e.Comprovante), ChaveIdempotencia: e.Chave,
	}
	if err := r.q.CriarEstorno(ctx, params); err != nil {
		return fmt.Errorf("criar estorno: %w", traduzir(err))
	}
	return nil
}

// BuscarEstornoPorChave devolve o estorno já pedido com a chave: o clique repetido do admin não
// estorna duas vezes.
func (r *PagamentosRepo) BuscarEstornoPorChave(ctx context.Context, chave uuid.UUID) (domain.Estorno, error) {
	l, err := r.q.BuscarEstornoPorChave(ctx, chave)
	if err != nil {
		return domain.Estorno{}, fmt.Errorf("buscar estorno pela chave: %w", traduzir(err))
	}
	return estornoDoBanco(l), nil
}

// ListarEstornos devolve as devoluções do pagamento.
func (r *PagamentosRepo) ListarEstornos(ctx context.Context, pagamentoID uuid.UUID) ([]domain.Estorno, error) {
	linhas, err := r.q.ListarEstornosDoPagamento(ctx, pagamentoID)
	if err != nil {
		return nil, fmt.Errorf("listar estornos: %w", traduzir(err))
	}
	return estornosDoBanco(linhas), nil
}

// ListarEstornosDoPedido devolve as devoluções de todos os pagamentos do pedido.
func (r *PagamentosRepo) ListarEstornosDoPedido(ctx context.Context, pedidoID uuid.UUID) ([]domain.Estorno, error) {
	linhas, err := r.q.ListarEstornosDoPedido(ctx, pedidoID)
	if err != nil {
		return nil, fmt.Errorf("listar estornos do pedido: %w", traduzir(err))
	}
	return estornosDoBanco(linhas), nil
}

// TaxaDevolvida soma a taxa que os estornos gravados já devolveram.
func (r *PagamentosRepo) TaxaDevolvida(ctx context.Context, pagamentoID uuid.UUID) (int64, error) {
	total, err := r.q.TaxaDevolvidaDoPagamento(ctx, pagamentoID)
	if err != nil {
		return 0, fmt.Errorf("somar a taxa devolvida: %w", traduzir(err))
	}
	return total, nil
}

// RegistrarAviso grava o aviso do gateway. Devolve false quando ele já tinha chegado antes e
// já foi processado: o repetido não é tratado de novo (RN-081).
func (r *PagamentosRepo) RegistrarAviso(ctx context.Context, a domain.AvisoDoGateway) (uuid.UUID, bool, error) {
	id, err := r.q.RegistrarEventoDePagamento(ctx, sqlc.RegistrarEventoDePagamentoParams{
		ID: a.ID, Gateway: a.Gateway, EventoID: a.EventoID, Tipo: a.Tipo, RecursoID: a.RecursoID, Payload: a.Payload,
	})
	if err == nil {
		return id, true, nil
	}
	if !errors.Is(traduzir(err), domain.ErrRegistroNaoEncontrado) {
		return uuid.Nil, false, fmt.Errorf("registrar aviso do gateway: %w", traduzir(err))
	}
	// Já existia. Se ainda não foi processado (a primeira tentativa falhou), trata de novo.
	existente, err := r.q.BuscarEventoDePagamento(ctx, sqlc.BuscarEventoDePagamentoParams{Gateway: a.Gateway, EventoID: a.EventoID})
	if err != nil {
		return uuid.Nil, false, fmt.Errorf("buscar aviso repetido: %w", traduzir(err))
	}
	return existente.ID, !existente.ProcessadoEm.Valid, nil
}

// MarcarAvisoProcessado fecha o aviso.
func (r *PagamentosRepo) MarcarAvisoProcessado(ctx context.Context, id uuid.UUID) error {
	if err := r.q.MarcarEventoProcessado(ctx, id); err != nil {
		return fmt.Errorf("marcar aviso processado: %w", traduzir(err))
	}
	return nil
}

// MarcarAvisoComErro guarda o motivo da falha, para a nova tentativa do worker.
func (r *PagamentosRepo) MarcarAvisoComErro(ctx context.Context, id uuid.UUID, motivo string) error {
	if err := r.q.MarcarEventoComErro(ctx, sqlc.MarcarEventoComErroParams{ID: id, Erro: texto(motivo)}); err != nil {
		return fmt.Errorf("marcar aviso com erro: %w", traduzir(err))
	}
	return nil
}

// AvisosParaReprocessar devolve os avisos que falharam, para o worker tentar de novo.
func (r *PagamentosRepo) AvisosParaReprocessar(ctx context.Context, maximoTentativas int32, limite int32) ([]domain.AvisoDoGateway, error) {
	linhas, err := r.q.ListarEventosParaReprocessar(ctx, sqlc.ListarEventosParaReprocessarParams{MaximoTentativas: maximoTentativas, Limite: limite})
	if err != nil {
		return nil, fmt.Errorf("listar avisos para reprocessar: %w", traduzir(err))
	}
	avisos := make([]domain.AvisoDoGateway, 0, len(linhas))
	for _, l := range linhas {
		avisos = append(avisos, domain.AvisoDoGateway{ID: l.ID, Gateway: l.Gateway, EventoID: l.EventoID, Tipo: l.Tipo, RecursoID: l.RecursoID, Payload: l.Payload})
	}
	return avisos, nil
}

// CobrancasParaConferir devolve as cobranças que a rede de segurança consulta no gateway (RN-081).
func (r *PagamentosRepo) CobrancasParaConferir(ctx context.Context, gateway string, limite int32) ([]domain.CobrancaAConferir, error) {
	linhas, err := r.q.CobrancasParaConferir(ctx, sqlc.CobrancasParaConferirParams{Gateway: gateway, Limite: limite})
	if err != nil {
		return nil, fmt.Errorf("listar cobranças para conferir: %w", traduzir(err))
	}
	cobrancas := make([]domain.CobrancaAConferir, 0, len(linhas))
	for _, l := range linhas {
		cobrancas = append(cobrancas, domain.CobrancaAConferir{PedidoID: l.PedidoID, OrderID: l.GatewayOrderID})
	}
	return cobrancas, nil
}

// CobrancasDePedidosVencidos devolve as cobranças dos pedidos que vão ser cancelados (RN-082).
func (r *PagamentosRepo) CobrancasDePedidosVencidos(ctx context.Context, gateway string, limite int32) ([]domain.CobrancaAConferir, error) {
	linhas, err := r.q.CobrancasDePedidosVencidos(ctx, sqlc.CobrancasDePedidosVencidosParams{Gateway: gateway, Limite: limite})
	if err != nil {
		return nil, fmt.Errorf("listar cobranças de pedidos vencidos: %w", traduzir(err))
	}
	cobrancas := make([]domain.CobrancaAConferir, 0, len(linhas))
	for _, l := range linhas {
		cobrancas = append(cobrancas, domain.CobrancaAConferir{PedidoID: l.PedidoID, OrderID: l.GatewayOrderID})
	}
	return cobrancas, nil
}

// MarcarPedidoPago leva o pedido a PAGO, com a data prevista de envio (RN-077, RN-081).
func (r *PagamentosRepo) MarcarPedidoPago(ctx context.Context, pedidoID uuid.UUID, envioPrevisto time.Time) error {
	err := r.q.MarcarPedidoPago(ctx, sqlc.MarcarPedidoPagoParams{ID: pedidoID, EnvioPrevistoEm: pgtype.Date{Time: envioPrevisto, Valid: true}})
	if err != nil {
		return fmt.Errorf("marcar pedido pago: %w", traduzir(err))
	}
	return nil
}

// RegistrarContestacao grava a contestação do pagamento (RN-089). Devolve false quando ela já
// estava gravada: é o aviso repetido do gateway.
func (r *PagamentosRepo) RegistrarContestacao(ctx context.Context, pag domain.Pagamento, contestacaoID string) (bool, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return false, err
	}
	linhas, err := r.q.RegistrarContestacao(ctx, sqlc.RegistrarContestacaoParams{
		ID: id, PedidoID: pag.PedidoID, PagamentoID: pag.ID, Gateway: pag.Gateway, ContestacaoID: contestacaoID,
	})
	if err != nil {
		return false, fmt.Errorf("registrar a contestação: %w", traduzir(err))
	}
	return linhas > 0, nil
}

// MudarStatus grava o novo status do pedido. A transição já foi conferida (RN-077).
func (r *PagamentosRepo) MudarStatus(ctx context.Context, pedidoID uuid.UUID, status domain.StatusPedido) error {
	if err := r.q.MudarStatusDoPedido(ctx, sqlc.MudarStatusDoPedidoParams{ID: pedidoID, Status: string(status)}); err != nil {
		return fmt.Errorf("mudar status do pedido: %w", traduzir(err))
	}
	return nil
}

// PedidosVencidos devolve, travados, os pedidos cujo prazo para pagar passou (RN-082).
func (r *PagamentosRepo) PedidosVencidos(ctx context.Context, limite int32) ([]uuid.UUID, error) {
	ids, err := r.q.ListarPedidosVencidos(ctx, limite)
	if err != nil {
		return nil, fmt.Errorf("listar pedidos vencidos: %w", traduzir(err))
	}
	return ids, nil
}

// ConfirmarUsoDoCupom confirma a vaga reservada (RN-069).
func (r *PagamentosRepo) ConfirmarUsoDoCupom(ctx context.Context, pedidoID uuid.UUID) error {
	if err := r.q.ConfirmarUsoDoCupom(ctx, pedidoID); err != nil {
		return fmt.Errorf("confirmar uso do cupom: %w", traduzir(err))
	}
	return nil
}

// LiberarUsoDoPedidoCancelado devolve a vaga do cupom, reservada ou confirmada (RN-088).
func (r *PagamentosRepo) LiberarUsoDoPedidoCancelado(ctx context.Context, pedidoID uuid.UUID) error {
	if err := r.q.LiberarUsoDoPedidoCancelado(ctx, pedidoID); err != nil {
		return fmt.Errorf("liberar uso do cupom: %w", traduzir(err))
	}
	return nil
}

func pagamentoOuNada(l sqlc.Pagamento, err error) (domain.Pagamento, error) {
	if err != nil {
		return domain.Pagamento{}, fmt.Errorf("buscar pagamento: %w", traduzir(err))
	}
	return pagamentoDoBanco(l), nil
}

func pagamentoDoBanco(l sqlc.Pagamento) domain.Pagamento {
	p := domain.Pagamento{
		ID: l.ID, PedidoID: l.PedidoID, Forma: l.Forma, Gateway: l.Gateway, GatewayOrderID: l.GatewayOrderID,
		GatewayPagamentoID: l.GatewayPagamentoID.String, Situacao: domain.SituacaoPagamento(l.Situacao),
		SituacaoDetalhe: l.SituacaoDetalhe.String, ValorCentavos: l.ValorCentavos, Parcelas: int(l.Parcelas.Int32),
		ValorClienteCentavos: ponteiroDeInt8(l.ValorClienteCentavos), TaxaCentavos: ponteiroDeInt8(l.TaxaCentavos),
		LiquidoCentavos: ponteiroDeInt8(l.LiquidoCentavos), ExpiraEm: ponteiroDeMomento(l.ExpiraEm),
		AprovadoEm: ponteiroDeMomento(l.AprovadoEm), Chave: l.ChaveIdempotencia, CriadoEm: l.CriadoEm,
	}
	if l.PixCopiaCola.Valid {
		p.Pix = &domain.CobrancaPix{CopiaECola: l.PixCopiaCola.String, QRBase64: l.PixQrBase64.String}
	}
	return p
}

func estornosDoBanco(linhas []sqlc.Estorno) []domain.Estorno {
	estornos := make([]domain.Estorno, 0, len(linhas))
	for _, l := range linhas {
		estornos = append(estornos, estornoDoBanco(l))
	}
	return estornos
}

func estornoDoBanco(l sqlc.Estorno) domain.Estorno {
	return domain.Estorno{
		ID: l.ID, PagamentoID: l.PagamentoID, ValorCentavos: l.ValorCentavos, IncluiFrete: l.IncluiFrete,
		Motivo: l.Motivo, Origem: l.Origem, UsuarioID: ponteiroDeID(l.UsuarioID), Situacao: domain.SituacaoEstorno(l.Situacao),
		GatewayID: l.GatewayID.String, TaxaDevolvidaCentavos: ponteiroDeInt8(l.TaxaDevolvidaCentavos),
		Comprovante: l.Comprovante.String, Chave: l.ChaveIdempotencia, CriadoEm: l.CriadoEm,
	}
}

func int8Nulo(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}

func ponteiroDeInt8(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	valor := v.Int64
	return &valor
}
