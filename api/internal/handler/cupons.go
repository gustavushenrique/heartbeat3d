package handler

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// ServicoDeCupons é o que as rotas de /admin/cupons chamam. Quem implementa é
// service/cupons.Servico.
type ServicoDeCupons interface {
	Listar(ctx context.Context, f domain.FiltroDeCupons) ([]domain.CupomDoAdmin, error)
	Obter(ctx context.Context, id uuid.UUID) (domain.CupomDoAdmin, error)
	Usos(ctx context.Context, id uuid.UUID, pagina, porPagina int) ([]domain.UsoDoCupomNoAdmin, int, error)
	Criar(ctx context.Context, autor domain.AutorDaEscrita, dados domain.Cupom) (domain.CupomDoAdmin, error)
	Atualizar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, dados domain.Cupom) (domain.CupomDoAdmin, error)
	Desativar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.CupomDoAdmin, error)
	Excluir(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error
}

// CuponsHandler atende /admin/cupons (módulo 7.2). O papel de admin é exigido no grupo.
type CuponsHandler struct {
	servico ServicoDeCupons
}

// NewCuponsHandler monta as rotas do cadastro de cupons.
func NewCuponsHandler(servico ServicoDeCupons) *CuponsHandler {
	return &CuponsHandler{servico: servico}
}

// ---------- DTOs ----------

// edicaoDeCupomDTO é o cadastro inteiro. O percentual vem como texto decimal ("15.00"), como todo
// percentual do contrato (docs/api/conventions.md §2); dinheiro, em centavos.
type edicaoDeCupomDTO struct {
	Codigo                 string   `json:"codigo" binding:"required,max=40"`
	Descricao              string   `json:"descricao" binding:"required,max=200"`
	TextoDestaque          string   `json:"texto_destaque" binding:"max=80"`
	Tipo                   string   `json:"tipo" binding:"required,oneof=PERCENTUAL VALOR_FIXO FRETE_GRATIS"`
	Percentual             string   `json:"percentual" binding:"max=10"`
	ValorCentavos          int64    `json:"valor_centavos" binding:"min=0"`
	DescontoMaximoCentavos int64    `json:"desconto_maximo_centavos" binding:"min=0"`
	Aplicacao              string   `json:"aplicacao" binding:"required,oneof=CODIGO AUTOMATICA"`
	Escopo                 string   `json:"escopo" binding:"required,oneof=PEDIDO PRODUTOS CATEGORIAS"`
	ProdutoIDs             []string `json:"produto_ids" binding:"max=200,dive,uuid"`
	Categorias             []string `json:"categorias" binding:"max=50,dive,max=170"`
	ValorMinimoCentavos    int64    `json:"valor_minimo_centavos" binding:"min=0"`
	LimiteUsosTotal        int      `json:"limite_usos_total" binding:"min=0"`
	LimiteUsosCliente      int      `json:"limite_usos_cliente" binding:"min=0"`
	SoPrimeiraCompra       bool     `json:"so_primeira_compra"`
	AceitaKit              bool     `json:"aceita_kit"`
	DestacarNoProduto      bool     `json:"destacar_no_produto"`
	ValidoDe               string   `json:"valido_de" binding:"required,datetime=2006-01-02"`
	ValidoAte              string   `json:"valido_ate" binding:"omitempty,datetime=2006-01-02"`
	Ativo                  bool     `json:"ativo"`
}

// centesimosDoPercentual lê "15", "15.5" ou "15,50" como 1500 ou 1550, sem float.
func centesimosDoPercentual(texto string) (int64, bool) {
	texto = strings.ReplaceAll(strings.TrimSpace(texto), ",", ".")
	if texto == "" {
		return 0, true
	}
	inteiro, fracao, _ := strings.Cut(texto, ".")
	if len(fracao) > 2 {
		return 0, false
	}
	fracao = (fracao + "00")[:2]
	i, err1 := strconv.ParseInt(inteiro, 10, 64)
	f, err2 := strconv.ParseInt(fracao, 10, 64)
	if err1 != nil || err2 != nil || i < 0 {
		return 0, false
	}
	return i*100 + f, true
}

func (d edicaoDeCupomDTO) paraDominio() (domain.Cupom, error) {
	campos := map[string]string{}
	percentual, ok := centesimosDoPercentual(d.Percentual)
	if !ok {
		campos["percentual"] = "Use um número com até duas casas, como 15 ou 12,5"
	}
	c := domain.Cupom{
		Codigo: d.Codigo, Descricao: d.Descricao, TextoDestaque: d.TextoDestaque, Tipo: d.Tipo,
		PercentualCentesimos: percentual, ValorCentavos: d.ValorCentavos, DescontoMaximoCentavos: d.DescontoMaximoCentavos,
		Aplicacao: d.Aplicacao, Escopo: d.Escopo, Categorias: d.Categorias, ValorMinimoCentavos: d.ValorMinimoCentavos,
		LimiteUsosTotal: d.LimiteUsosTotal, LimiteUsosCliente: d.LimiteUsosCliente, SoPrimeiraCompra: d.SoPrimeiraCompra,
		AceitaKit: d.AceitaKit, DestacarNoProduto: d.DestacarNoProduto, Ativo: d.Ativo,
	}
	// O binding já conferiu o formato dos ids e das datas.
	for _, id := range d.ProdutoIDs {
		c.ProdutoIDs = append(c.ProdutoIDs, uuid.MustParse(id))
	}
	c.ValidoDe, _ = time.Parse(time.DateOnly, d.ValidoDe)
	if d.ValidoAte != "" {
		ate, _ := time.Parse(time.DateOnly, d.ValidoAte)
		c.ValidoAte = &ate
	}
	if len(campos) > 0 {
		return c, &domain.ErroDeValidacao{Campos: campos}
	}
	return c, nil
}

type cupomResposta struct {
	ID                     string   `json:"id"`
	Codigo                 string   `json:"codigo"`
	Descricao              string   `json:"descricao"`
	TextoDestaque          *string  `json:"texto_destaque"`
	Tipo                   string   `json:"tipo"`
	Percentual             *string  `json:"percentual"`
	ValorCentavos          *int64   `json:"valor_centavos"`
	DescontoMaximoCentavos *int64   `json:"desconto_maximo_centavos"`
	Aplicacao              string   `json:"aplicacao"`
	Escopo                 string   `json:"escopo"`
	ProdutoIDs             []string `json:"produto_ids"`
	Categorias             []string `json:"categorias"`
	ValorMinimoCentavos    *int64   `json:"valor_minimo_centavos"`
	LimiteUsosTotal        *int     `json:"limite_usos_total"`
	LimiteUsosCliente      *int     `json:"limite_usos_cliente"`
	SoPrimeiraCompra       bool     `json:"so_primeira_compra"`
	AceitaKit              bool     `json:"aceita_kit"`
	DestacarNoProduto      bool     `json:"destacar_no_produto"`
	ValidoDe               string   `json:"valido_de"`
	ValidoAte              *string  `json:"valido_ate"`
	Ativo                  bool     `json:"ativo"`
	UsosReservados         int      `json:"usos_reservados"`
	UsosConfirmados        int      `json:"usos_confirmados"`
}

func nuloSeZero[T int | int64](v T) *T {
	if v == 0 {
		return nil
	}
	return &v
}

func paraCupomResposta(c domain.CupomDoAdmin) cupomResposta {
	r := cupomResposta{
		ID: c.ID.String(), Codigo: c.Codigo, Descricao: c.Descricao, TextoDestaque: opcional(c.TextoDestaque),
		Tipo: c.Tipo, ValorCentavos: nuloSeZero(c.ValorCentavos), DescontoMaximoCentavos: nuloSeZero(c.DescontoMaximoCentavos),
		Aplicacao: c.Aplicacao, Escopo: c.Escopo, ProdutoIDs: make([]string, 0, len(c.ProdutoIDs)),
		Categorias: vazioSeNulo(c.Categorias), ValorMinimoCentavos: nuloSeZero(c.ValorMinimoCentavos),
		LimiteUsosTotal: nuloSeZero(c.LimiteUsosTotal), LimiteUsosCliente: nuloSeZero(c.LimiteUsosCliente),
		SoPrimeiraCompra: c.SoPrimeiraCompra, AceitaKit: c.AceitaKit, DestacarNoProduto: c.DestacarNoProduto,
		ValidoDe: c.ValidoDe.Format(time.DateOnly), Ativo: c.Ativo,
		UsosReservados: c.UsosReservados, UsosConfirmados: c.UsosConfirmados,
	}
	if c.Tipo == domain.CupomPercentual {
		p := fmt.Sprintf("%d.%02d", c.PercentualCentesimos/100, c.PercentualCentesimos%100)
		r.Percentual = &p
	}
	for _, id := range c.ProdutoIDs {
		r.ProdutoIDs = append(r.ProdutoIDs, id.String())
	}
	if c.ValidoAte != nil {
		ate := c.ValidoAte.Format(time.DateOnly)
		r.ValidoAte = &ate
	}
	return r
}

type usoDoCupomResposta struct {
	Situacao         string    `json:"situacao"`
	DescontoCentavos int64     `json:"desconto_centavos"`
	CriadoEm         time.Time `json:"criado_em"`
	PedidoID         string    `json:"pedido_id"`
	PedidoNumero     string    `json:"pedido_numero"`
	Cliente          string    `json:"cliente"`
	PedidoStatus     string    `json:"pedido_status"`
}

type filtroDeCuponsDTO struct {
	Ativo     string `form:"ativo" binding:"omitempty,oneof=true false"`
	Aplicacao string `form:"aplicacao" binding:"omitempty,oneof=CODIGO AUTOMATICA"`
	Busca     string `form:"busca" binding:"omitempty,max=60"`
}

func idDoCupom(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrCupomNaoEncontrado)
		return uuid.Nil, false
	}
	return id, true
}

// ---------- Rotas ----------

// Listar atende GET /admin/cupons.
func (h *CuponsHandler) Listar(c *gin.Context) {
	var f filtroDeCuponsDTO
	if err := c.ShouldBindQuery(&f); err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"filtro": "Filtro inválido"}})
		return
	}
	filtro := domain.FiltroDeCupons{Aplicacao: f.Aplicacao, Busca: strings.TrimSpace(f.Busca)}
	if f.Ativo != "" {
		ativo := f.Ativo == "true"
		filtro.Ativo = &ativo
	}
	cupons, err := h.servico.Listar(c.Request.Context(), filtro)
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]cupomResposta, 0, len(cupons))
	for _, cp := range cupons {
		itens = append(itens, paraCupomResposta(cp))
	}
	Sucesso(c, http.StatusOK, "Cupons", gin.H{"itens": itens})
}

// Obter atende GET /admin/cupons/:id.
func (h *CuponsHandler) Obter(c *gin.Context) {
	id, ok := idDoCupom(c)
	if !ok {
		return
	}
	cp, err := h.servico.Obter(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cupom", paraCupomResposta(cp))
}

// Criar atende POST /admin/cupons.
func (h *CuponsHandler) Criar(c *gin.Context) {
	var dto edicaoDeCupomDTO
	if !LerJSON(c, &dto) {
		return
	}
	dados, err := dto.paraDominio()
	if err != nil {
		Erro(c, err)
		return
	}
	cp, err := h.servico.Criar(c.Request.Context(), autorDaEscrita(c), dados)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Cupom criado", paraCupomResposta(cp))
}

// Atualizar atende PUT /admin/cupons/:id: a edição inteira.
func (h *CuponsHandler) Atualizar(c *gin.Context) {
	id, ok := idDoCupom(c)
	if !ok {
		return
	}
	var dto edicaoDeCupomDTO
	if !LerJSON(c, &dto) {
		return
	}
	dados, err := dto.paraDominio()
	if err != nil {
		Erro(c, err)
		return
	}
	cp, err := h.servico.Atualizar(c.Request.Context(), autorDaEscrita(c), id, dados)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cupom salvo", paraCupomResposta(cp))
}

// Desativar atende POST /admin/cupons/:id/desativar.
func (h *CuponsHandler) Desativar(c *gin.Context) {
	id, ok := idDoCupom(c)
	if !ok {
		return
	}
	cp, err := h.servico.Desativar(c.Request.Context(), autorDaEscrita(c), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cupom desativado", paraCupomResposta(cp))
}

// Excluir atende DELETE /admin/cupons/:id: só o cupom sem uso (RN-069).
func (h *CuponsHandler) Excluir(c *gin.Context) {
	id, ok := idDoCupom(c)
	if !ok {
		return
	}
	if err := h.servico.Excluir(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cupom excluído", nil)
}

// Usos atende GET /admin/cupons/:id/usos, paginado.
func (h *CuponsHandler) Usos(c *gin.Context) {
	id, ok := idDoCupom(c)
	if !ok {
		return
	}
	pagina, porPagina := paginacao(c)
	usos, total, err := h.servico.Usos(c.Request.Context(), id, pagina, porPagina)
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]usoDoCupomResposta, 0, len(usos))
	for _, u := range usos {
		itens = append(itens, usoDoCupomResposta{
			Situacao: u.Situacao, DescontoCentavos: u.DescontoCentavos, CriadoEm: u.CriadoEm.UTC(),
			PedidoID: u.PedidoID.String(), PedidoNumero: fmt.Sprintf("#%04d", u.PedidoNumero), Cliente: u.Cliente, PedidoStatus: u.PedidoStatus,
		})
	}
	Sucesso(c, http.StatusOK, "Usos do cupom", gin.H{"itens": itens, "total": total, "pagina": pagina, "por_pagina": porPagina})
}
