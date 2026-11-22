package handler

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/pagamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pagamentos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// ServicoDePagamentos é o que os handlers de pagamento chamam. Quem implementa é
// service/pagamentos.Servico.
type ServicoDePagamentos interface {
	Cobrar(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token string, chave uuid.UUID, cartao *pagamento.Cartao) (domain.Pagamento, error)
	Situacao(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token string) (pagamentos.SituacaoDoPagamento, error)
	Cancelar(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token, motivo string) (domain.Pedido, error)
	ReceberAviso(ctx context.Context, cabecalhos http.Header, consulta map[string]string, corpo []byte) error
	Estornar(ctx context.Context, pedidoID uuid.UUID, pedido pagamentos.PedidoDeEstorno, autor domain.AutorDaEscrita) (domain.Estorno, error)
	Resumo(ctx context.Context, pedidoID uuid.UUID) (pagamentos.ResumoDoAdmin, error)
}

// PagamentosHandler atende a cobrança, o aviso do gateway, o cancelamento e o estorno (módulo 8).
type PagamentosHandler struct {
	servico ServicoDePagamentos
}

// NewPagamentosHandler monta os handlers de pagamento.
func NewPagamentosHandler(servico ServicoDePagamentos) *PagamentosHandler {
	return &PagamentosHandler{servico: servico}
}

// tamanhoMaximoDoAviso basta para qualquer aviso do gateway, que só traz ids.
const tamanhoMaximoDoAviso = 64 * 1024

// ---------- DTOs ----------

// cobrancaDTO é o que a página do pedido manda. No Pix vem vazio; no cartão, o que o formulário
// do gateway devolveu no navegador, sem nenhum dado do cartão (RN-084).
type cobrancaDTO struct {
	TokenCartao string `json:"token_cartao" binding:"max=200"`
	Meio        string `json:"meio" binding:"max=40"`
	Parcelas    int    `json:"parcelas" binding:"min=0,max=99"`
}

type cancelamentoDTO struct {
	Motivo string `json:"motivo" binding:"max=300"`
}

type estornoDTO struct {
	ValorCentavos int64  `json:"valor_centavos" binding:"required"`
	IncluiFrete   bool   `json:"inclui_frete"`
	Motivo        string `json:"motivo" binding:"required,max=500"`
}

type estornoManualDTO struct {
	ValorCentavos int64  `json:"valor_centavos" binding:"required"`
	IncluiFrete   bool   `json:"inclui_frete"`
	Motivo        string `json:"motivo" binding:"required,max=500"`
	Comprovante   string `json:"comprovante" binding:"required,max=500"`
}

// ---------- Respostas ----------

type pixResposta struct {
	CopiaECola string     `json:"copia_cola"`
	QRBase64   string     `json:"qr_base64"`
	ExpiraEm   *time.Time `json:"expira_em"`
}

// pagamentoResposta é a cobrança como a página do pedido mostra. A taxa e o líquido são da loja:
// só aparecem na resposta do admin.
type pagamentoResposta struct {
	ID                   string       `json:"id"`
	Forma                string       `json:"forma"`
	Situacao             string       `json:"situacao"`
	SituacaoDetalhe      *string      `json:"situacao_detalhe"`
	ValorCentavos        int64        `json:"valor_centavos"`
	Parcelas             *int         `json:"parcelas"`
	ValorClienteCentavos *int64       `json:"valor_cliente_centavos"`
	Pix                  *pixResposta `json:"pix"`
	CriadoEm             time.Time    `json:"criado_em"`
}

func paraPagamentoResposta(p domain.Pagamento) pagamentoResposta {
	r := pagamentoResposta{
		ID: p.ID.String(), Forma: p.Forma, Situacao: string(p.Situacao), SituacaoDetalhe: opcional(p.SituacaoDetalhe),
		ValorCentavos: p.ValorCentavos, ValorClienteCentavos: p.ValorClienteCentavos, CriadoEm: p.CriadoEm.UTC(),
	}
	if p.Parcelas > 0 {
		parcelas := p.Parcelas
		r.Parcelas = &parcelas
	}
	// O QR só serve enquanto o Pix espera: pago ou vencido, a tela não o mostra.
	if p.Pix != nil && p.Situacao == domain.PagamentoPendente {
		r.Pix = &pixResposta{CopiaECola: p.Pix.CopiaECola, QRBase64: p.Pix.QRBase64, ExpiraEm: emUTC(p.ExpiraEm)}
	}
	return r
}

type situacaoDoPagamentoResposta struct {
	Status            string             `json:"status"`
	PagamentoExpiraEm time.Time          `json:"pagamento_expira_em"`
	Pagamento         *pagamentoResposta `json:"pagamento"`
}

type pagamentoDoAdminResposta struct {
	pagamentoResposta
	Gateway         string     `json:"gateway"`
	GatewayOrderID  string     `json:"gateway_order_id"`
	TaxaCentavos    *int64     `json:"taxa_centavos"`
	LiquidoCentavos *int64     `json:"liquido_centavos"`
	AprovadoEm      *time.Time `json:"aprovado_em"`
}

type estornoResposta struct {
	ID                    string    `json:"id"`
	PagamentoID           string    `json:"pagamento_id"`
	ValorCentavos         int64     `json:"valor_centavos"`
	IncluiFrete           bool      `json:"inclui_frete"`
	Motivo                string    `json:"motivo"`
	Origem                string    `json:"origem"`
	Situacao              string    `json:"situacao"`
	TaxaDevolvidaCentavos *int64    `json:"taxa_devolvida_centavos"`
	Comprovante           *string   `json:"comprovante"`
	CriadoEm              time.Time `json:"criado_em"`
}

func paraEstornoResposta(e domain.Estorno) estornoResposta {
	return estornoResposta{
		ID: e.ID.String(), PagamentoID: e.PagamentoID.String(), ValorCentavos: e.ValorCentavos, IncluiFrete: e.IncluiFrete,
		Motivo: e.Motivo, Origem: e.Origem, Situacao: string(e.Situacao), TaxaDevolvidaCentavos: e.TaxaDevolvidaCentavos,
		Comprovante: opcional(e.Comprovante), CriadoEm: e.CriadoEm.UTC(),
	}
}

type sugestaoPorItemResposta struct {
	ItemID            string `json:"item_id"`
	Titulo            string `json:"titulo"`
	ValorPagoCentavos int64  `json:"valor_pago_centavos"`
}

type resumoDoAdminResposta struct {
	Pagamentos              []pagamentoDoAdminResposta `json:"pagamentos"`
	Estornos                []estornoResposta          `json:"estornos"`
	ValorEstornavelCentavos int64                      `json:"valor_estornavel_centavos"`
	SugestaoPorItem         []sugestaoPorItemResposta  `json:"sugestao_por_item"`
}

// ---------- Rotas ----------

// Cobrar atende POST /pedidos/:id/pagamento (RN-080 a RN-085).
func (h *PagamentosHandler) Cobrar(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	chave, err := uuid.Parse(c.GetHeader(CabecalhoDeIdempotencia))
	if err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"idempotency_key": "Falta a chave de idempotência do pagamento"}})
		return
	}
	var dto cobrancaDTO
	if !LerJSON(c, &dto) {
		return
	}
	var cartao *pagamento.Cartao
	if token := strings.TrimSpace(dto.TokenCartao); token != "" {
		cartao = &pagamento.Cartao{Token: token, Meio: strings.TrimSpace(dto.Meio), Parcelas: dto.Parcelas}
		if cartao.Meio == "" {
			Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"meio": "Falta a bandeira do cartão"}})
			return
		}
	} else if dto.Parcelas != 0 {
		Erro(c, domain.ErrParcelasInvalidas)
		return
	}
	cobrado, err := h.servico.Cobrar(c.Request.Context(), id, sessaoOpcional(c), c.Query("token"), chave, cartao)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusCreated, "Pagamento iniciado", paraPagamentoResposta(cobrado))
}

// Situacao atende GET /pedidos/:id/pagamento: a página consulta enquanto espera (RN-081).
func (h *PagamentosHandler) Situacao(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	s, err := h.servico.Situacao(c.Request.Context(), id, sessaoOpcional(c), c.Query("token"))
	if err != nil {
		Erro(c, err)
		return
	}
	r := situacaoDoPagamentoResposta{Status: string(s.Pedido.Status), PagamentoExpiraEm: s.Pedido.PagamentoExpiraEm.UTC()}
	if s.Pagamento != nil {
		p := paraPagamentoResposta(*s.Pagamento)
		r.Pagamento = &p
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pagamento", r)
}

// Cancelar atende POST /pedidos/:id/cancelamento (RN-087).
func (h *PagamentosHandler) Cancelar(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	var dto cancelamentoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.Cancelar(c.Request.Context(), id, sessaoOpcional(c), c.Query("token"), dto.Motivo)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pedido cancelado", paraPedidoResposta(p))
}

// Aviso atende POST /webhooks/pagamentos (RN-081). Responde 200 a todo aviso com assinatura
// válida, mesmo repetido ou com falha no tratamento: ele fica gravado, e o worker tenta de novo.
// Sem a assinatura, 401, e nada é gravado.
func (h *PagamentosHandler) Aviso(c *gin.Context) {
	corpo, err := io.ReadAll(io.LimitReader(c.Request.Body, tamanhoMaximoDoAviso))
	if err != nil {
		Erro(c, domain.ErrAssinaturaInvalida)
		return
	}
	consulta := map[string]string{}
	for chave, valores := range c.Request.URL.Query() {
		if len(valores) > 0 {
			consulta[chave] = valores[0]
		}
	}
	if err := h.servico.ReceberAviso(c.Request.Context(), c.Request.Header, consulta, corpo); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Aviso recebido", nil)
}

// Estornar atende POST /admin/pedidos/:id/estornos (RN-083).
func (h *PagamentosHandler) Estornar(c *gin.Context) {
	h.estornar(c, false)
}

// EstornoManual atende POST /admin/pedidos/:id/estornos/manual: o dinheiro já voltou por fora
// (RN-083).
func (h *PagamentosHandler) EstornoManual(c *gin.Context) {
	h.estornar(c, true)
}

func (h *PagamentosHandler) estornar(c *gin.Context, manual bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	chave, err := uuid.Parse(c.GetHeader(CabecalhoDeIdempotencia))
	if err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"idempotency_key": "Falta a chave de idempotência do estorno"}})
		return
	}
	pedido := pagamentos.PedidoDeEstorno{Manual: manual, Chave: chave}
	if manual {
		var dto estornoManualDTO
		if !LerJSON(c, &dto) {
			return
		}
		pedido.ValorCentavos, pedido.IncluiFrete, pedido.Motivo, pedido.Comprovante = dto.ValorCentavos, dto.IncluiFrete, dto.Motivo, dto.Comprovante
	} else {
		var dto estornoDTO
		if !LerJSON(c, &dto) {
			return
		}
		pedido.ValorCentavos, pedido.IncluiFrete, pedido.Motivo = dto.ValorCentavos, dto.IncluiFrete, dto.Motivo
	}
	estorno, err := h.servico.Estornar(c.Request.Context(), id, pedido, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	mensagem := "Estorno feito"
	if estorno.Situacao == domain.EstornoFalhou {
		mensagem = "O gateway recusou o estorno. Devolva por fora e registre como estorno manual"
	}
	Sucesso(c, http.StatusCreated, mensagem, paraEstornoResposta(estorno))
}

// Resumo atende GET /admin/pedidos/:id/pagamentos (RN-083).
func (h *PagamentosHandler) Resumo(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	resumo, err := h.servico.Resumo(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	r := resumoDoAdminResposta{
		Pagamentos: make([]pagamentoDoAdminResposta, 0, len(resumo.Pagamentos)),
		Estornos:   make([]estornoResposta, 0, len(resumo.Estornos)), ValorEstornavelCentavos: resumo.EstornavelCentavos,
		SugestaoPorItem: make([]sugestaoPorItemResposta, 0, len(resumo.Itens)),
	}
	for _, p := range resumo.Pagamentos {
		r.Pagamentos = append(r.Pagamentos, pagamentoDoAdminResposta{
			pagamentoResposta: paraPagamentoResposta(p), Gateway: p.Gateway, GatewayOrderID: p.GatewayOrderID,
			TaxaCentavos: p.TaxaCentavos, LiquidoCentavos: p.LiquidoCentavos, AprovadoEm: emUTC(p.AprovadoEm),
		})
	}
	for _, e := range resumo.Estornos {
		r.Estornos = append(r.Estornos, paraEstornoResposta(e))
	}
	for _, i := range resumo.Itens {
		r.SugestaoPorItem = append(r.SugestaoPorItem, sugestaoPorItemResposta{ItemID: i.ID.String(), Titulo: i.Titulo, ValorPagoCentavos: resumo.PagoPorItem[i.ID]})
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pagamentos do pedido", r)
}

// ---------- Condições de pagamento (catálogo, carrinho e pedido) ----------

// faixaSemJurosResposta é um degrau da escada de RN-085.
type faixaSemJurosResposta struct {
	Parcelas          int   `json:"parcelas"`
	APartirDeCentavos int64 `json:"a_partir_de_centavos"`
}

// parcelasResposta diz o teto do parcelamento e até quantas vezes sai sem juros (RN-085). O
// carrinho manda a escada inteira, porque o total com frete só fecha no checkout; o pedido manda
// também o número já calculado sobre o total dele.
type parcelasResposta struct {
	Maximo         int                     `json:"maximo"`
	SemJurosAte    int                     `json:"sem_juros_ate"`
	EscadaSemJuros []faixaSemJurosResposta `json:"sem_juros"`
}

func parcelasDoTotal(totalCentavos int64) parcelasResposta {
	r := parcelasResposta{
		Maximo: domain.ParcelasMaximas, SemJurosAte: domain.ParcelasSemJuros(totalCentavos),
		EscadaSemJuros: make([]faixaSemJurosResposta, 0, len(domain.EscadaSemJuros)),
	}
	for _, f := range domain.EscadaSemJuros {
		r.EscadaSemJuros = append(r.EscadaSemJuros, faixaSemJurosResposta(f))
	}
	return r
}

// condicoesDePagamentoResposta é o bloco "pagamento" do carrinho calculado (RN-085, RN-086): o
// desconto do Pix sobre os itens e as parcelas. O percentual vai como decimal em texto, nunca
// float (docs/base/conventions.md).
type condicoesDePagamentoResposta struct {
	PixDescontoPercentual    string           `json:"pix_desconto_percentual"`
	PixDescontoCentavos      int64            `json:"pix_desconto_centavos"`
	PixTotalEstimadoCentavos int64            `json:"pix_total_estimado_centavos"`
	Parcelas                 parcelasResposta `json:"parcelas"`
}

func condicoesDePagamento(c domain.Carrinho) condicoesDePagamentoResposta {
	var desconto int64
	for _, d := range domain.DescontoPixPorItem(c.Itens) {
		desconto += d
	}
	total := c.TotalEstimadoCentavos()
	return condicoesDePagamentoResposta{
		PixDescontoPercentual: percentualEmTexto(domain.DescontoPixCentesimos),
		PixDescontoCentavos:   desconto, PixTotalEstimadoCentavos: total - desconto,
		Parcelas: parcelasDoTotal(total),
	}
}

// percentualEmTexto escreve centésimos de ponto como decimal: 300 é "3.00".
func percentualEmTexto(centesimos int64) string {
	return fmt.Sprintf("%d.%02d", centesimos/100, centesimos%100)
}

func emUTC(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}
