package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/producao"
)

// ServicoDeProducao é o que os handlers da produção chamam. Quem implementa é
// service/producao.Servico.
type ServicoDeProducao interface {
	Lotes(ctx context.Context) ([]domain.Lote, error)
	MarcarImpresso(ctx context.Context, pedidoID, itemID uuid.UUID, autor domain.AutorDaEscrita) (domain.Pedido, error)
	DesmarcarImpresso(ctx context.Context, pedidoID, itemID uuid.UUID, autor domain.AutorDaEscrita) (domain.Pedido, error)
	Configuracao(ctx context.Context) (domain.ConfiguracaoDeProducao, error)
	SalvarConfiguracao(ctx context.Context, c domain.ConfiguracaoDeProducao, autor domain.AutorDaEscrita) (domain.ConfiguracaoDeProducao, error)
	Fila(ctx context.Context) (producao.FilaPublica, error)
}

// ProducaoHandler atende os lotes, o andamento da impressão, a configuração de produção e a fila
// pública (módulo 9.3).
type ProducaoHandler struct {
	servico ServicoDeProducao
}

// NewProducaoHandler monta os handlers.
func NewProducaoHandler(servico ServicoDeProducao) *ProducaoHandler {
	return &ProducaoHandler{servico: servico}
}

// ---------- Respostas ----------

type coresDoLoteResposta struct {
	Paleta   *string `json:"paleta"`
	Base     *string `json:"base"`
	Texto    *string `json:"texto"`
	Destaque *string `json:"destaque"`
	Rotulo   string  `json:"rotulo"`
}

type itemDoLoteResposta struct {
	PedidoID           string         `json:"pedido_id"`
	NumeroExibido      string         `json:"numero_exibido"`
	StatusPedido       string         `json:"status_pedido"`
	ItemID             string         `json:"item_id"`
	Tipo               string         `json:"tipo"`
	Titulo             string         `json:"titulo"`
	OpcaoNome          string         `json:"opcao_nome"`
	TextoPersonalizado *string        `json:"texto_personalizado"`
	LinhasPrevia       []string       `json:"linhas_previa"`
	Placa              *placaResposta `json:"placa"`
	Quantidade         int32          `json:"quantidade"`
	PagoEm             *time.Time     `json:"pago_em"`
}

type loteResposta struct {
	Cores      coresDoLoteResposta  `json:"cores"`
	Acabamento string               `json:"acabamento"`
	Material   string               `json:"material"`
	Pecas      int                  `json:"pecas"`
	Itens      []itemDoLoteResposta `json:"itens"`
}

func paraLote(l domain.Lote) loteResposta {
	r := loteResposta{
		Cores: coresDoLoteResposta{
			Paleta: opcional(l.Cores.Paleta), Base: opcional(l.Cores.Base), Texto: opcional(l.Cores.Texto),
			Destaque: opcional(l.Cores.Destaque), Rotulo: l.Cores.Rotulo(),
		},
		Acabamento: l.Acabamento, Material: l.Material, Pecas: l.Pecas, Itens: make([]itemDoLoteResposta, 0, len(l.Itens)),
	}
	for _, i := range l.Itens {
		item := itemDoLoteResposta{
			PedidoID: i.PedidoID.String(), NumeroExibido: i.NumeroExibido(), StatusPedido: string(i.StatusPedido),
			ItemID: i.ItemID.String(), Tipo: i.Tipo, Titulo: i.Titulo, OpcaoNome: i.Detalhe.OpcaoNome,
			TextoPersonalizado: opcional(i.TextoPersonalizado), LinhasPrevia: vazioSeNulo(i.Detalhe.LinhasPrevia),
			Quantidade: i.Quantidade,
		}
		if i.PagoEm != nil {
			pago := i.PagoEm.UTC()
			item.PagoEm = &pago
		}
		if pl := i.Detalhe.Placa; pl != nil {
			item.Placa = &placaResposta{
				Formato: pl.Formato, Material: pl.Material, Acabamento: pl.Acabamento, CorBase: pl.CorBase,
				CorTexto: pl.CorTexto, CorDestaque: pl.CorDestaque, Frase: opcional(pl.Frase), Linhas: vazioSeNulo(pl.Linhas),
			}
		}
		r.Itens = append(r.Itens, item)
	}
	return r
}

type configuracaoDeProducaoResposta struct {
	PecasPorDia   int32 `json:"pecas_por_dia"`
	PrazoBaseDias int32 `json:"prazo_base_dias"`
}

type pecaNaFilaResposta struct {
	Peca   string `json:"peca"`
	Cores  string `json:"cores"`
	Cidade string `json:"cidade"`
}

type filaPublicaResposta struct {
	Imprimindo     []pecaNaFilaResposta `json:"imprimindo"`
	PecasNaFila    int                  `json:"pecas_na_fila"`
	PrazoAtualDias int                  `json:"prazo_atual_dias"`
	PrazoBaseDias  int                  `json:"prazo_base_dias"`
	AtualizadaEm   time.Time            `json:"atualizada_em"`
}

// ---------- DTOs ----------

type configuracaoDeProducaoDTO struct {
	PecasPorDia   int32 `json:"pecas_por_dia"`
	PrazoBaseDias int32 `json:"prazo_base_dias"`
}

// ---------- Rotas ----------

// Lotes atende GET /admin/producao/lotes (RN-090).
func (h *ProducaoHandler) Lotes(c *gin.Context) {
	lotes, err := h.servico.Lotes(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	r := make([]loteResposta, 0, len(lotes))
	for _, l := range lotes {
		r = append(r, paraLote(l))
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Lotes de impressão", r)
}

// MarcarImpresso atende PUT /admin/pedidos/:id/itens/:item_id/impressao (RN-179).
func (h *ProducaoHandler) MarcarImpresso(c *gin.Context) {
	pedidoID, itemID, ok := idsDoItem(c)
	if !ok {
		return
	}
	p, err := h.servico.MarcarImpresso(c.Request.Context(), pedidoID, itemID, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Item marcado como impresso", paraPedidoDoAdmin(p))
}

// DesmarcarImpresso atende DELETE /admin/pedidos/:id/itens/:item_id/impressao (RN-179).
func (h *ProducaoHandler) DesmarcarImpresso(c *gin.Context) {
	pedidoID, itemID, ok := idsDoItem(c)
	if !ok {
		return
	}
	p, err := h.servico.DesmarcarImpresso(c.Request.Context(), pedidoID, itemID, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Item voltou para a impressão", paraPedidoDoAdmin(p))
}

func idsDoItem(c *gin.Context) (uuid.UUID, uuid.UUID, bool) {
	pedidoID, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return uuid.Nil, uuid.Nil, false
	}
	itemID, err := uuid.Parse(c.Param("item_id"))
	if err != nil {
		Erro(c, domain.ErrItemNaoEncontrado)
		return uuid.Nil, uuid.Nil, false
	}
	return pedidoID, itemID, true
}

// Configuracao atende GET /admin/configuracao/producao (RN-091).
func (h *ProducaoHandler) Configuracao(c *gin.Context) {
	cfg, err := h.servico.Configuracao(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Configuração de produção", configuracaoDeProducaoResposta{PecasPorDia: cfg.PecasPorDia, PrazoBaseDias: cfg.PrazoBaseDias})
}

// SalvarConfiguracao atende PUT /admin/configuracao/producao (RN-091).
func (h *ProducaoHandler) SalvarConfiguracao(c *gin.Context) {
	var dto configuracaoDeProducaoDTO
	if !LerJSON(c, &dto) {
		return
	}
	cfg, err := h.servico.SalvarConfiguracao(c.Request.Context(), domain.ConfiguracaoDeProducao{
		PecasPorDia: dto.PecasPorDia, PrazoBaseDias: dto.PrazoBaseDias,
	}, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Configuração de produção salva", configuracaoDeProducaoResposta{PecasPorDia: cfg.PecasPorDia, PrazoBaseDias: cfg.PrazoBaseDias})
}

// Fila atende GET /fila (RN-092): pública, sem dado pessoal, guardada por um minuto no servidor e no
// navegador.
func (h *ProducaoHandler) Fila(c *gin.Context) {
	fila, err := h.servico.Fila(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	r := filaPublicaResposta{
		Imprimindo: make([]pecaNaFilaResposta, 0, len(fila.Imprimindo)), PecasNaFila: fila.PecasNaFila,
		PrazoAtualDias: fila.PrazoAtual, PrazoBaseDias: fila.PrazoBaseDias, AtualizadaEm: fila.AtualizadaEm.UTC(),
	}
	for _, p := range fila.Imprimindo {
		r.Imprimindo = append(r.Imprimindo, pecaNaFilaResposta{Peca: p.Peca, Cores: p.Cores, Cidade: p.Cidade})
	}
	c.Header("Cache-Control", "public, max-age=60")
	Sucesso(c, http.StatusOK, "Fila de impressão", r)
}
