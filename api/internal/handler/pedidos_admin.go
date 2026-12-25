package handler

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidosadmin"
)

// ServicoDePedidosDoAdmin é o que os handlers do admin de pedidos chamam. Quem implementa é
// service/pedidosadmin.Servico.
type ServicoDePedidosDoAdmin interface {
	Listar(ctx context.Context, f domain.FiltroDePedidosDoAdmin) (pedidosadmin.Lista, error)
	Obter(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	Contar(ctx context.Context) (pedidosadmin.Contadores, error)
	MudarStatus(ctx context.Context, id uuid.UUID, para domain.StatusPedido, observacao string, autor domain.AutorDaEscrita) (domain.Pedido, error)
	DefinirNovaPrevisao(ctx context.Context, id uuid.UUID, data time.Time, motivo string, autor domain.AutorDaEscrita) (domain.Pedido, error)
	Hoje() time.Time
}

// PedidosDoAdminHandler atende a lista, o detalhe, o status e a previsão dos pedidos no admin
// (módulo 9.1).
type PedidosDoAdminHandler struct {
	servico ServicoDePedidosDoAdmin
}

// NewPedidosDoAdminHandler monta os handlers.
func NewPedidosDoAdminHandler(servico ServicoDePedidosDoAdmin) *PedidosDoAdminHandler {
	return &PedidosDoAdminHandler{servico: servico}
}

// ---------- Respostas ----------

type pedidoNaListaResposta struct {
	ID              string         `json:"id"`
	Numero          int64          `json:"numero"`
	NumeroExibido   string         `json:"numero_exibido"`
	Status          string         `json:"status"`
	CriadoEm        time.Time      `json:"criado_em"`
	ClienteNome     string         `json:"cliente_nome"`
	PrimeiroItem    string         `json:"primeiro_item"`
	OutrosItens     int            `json:"outros_itens"`
	Paleta          *string        `json:"paleta"`
	Placa           *placaResposta `json:"placa"`
	Acabamento      string         `json:"acabamento"`
	Texto           *string        `json:"texto"`
	Atrasado        bool           `json:"atrasado"`
	PrevisaoDeEnvio *string        `json:"previsao_de_envio"`
	TotalCentavos   int64          `json:"total_centavos"`
	FormaPagamento  string         `json:"forma_pagamento"`
	Presente        bool           `json:"presente"`
	Retirada        bool           `json:"retirada"`
}

type contagensResposta struct {
	PorStatus map[string]int `json:"por_status"`
	Atrasados int            `json:"atrasados"`
	Total     int            `json:"total"`
}

type listaDoAdminResposta struct {
	Itens     []pedidoNaListaResposta `json:"itens"`
	Total     int                     `json:"total"`
	Pagina    int                     `json:"pagina"`
	PorPagina int                     `json:"por_pagina"`
	Contagens contagensResposta       `json:"contagens"`
}

// pedidoDoAdminResposta é o pedido como o cliente vê, mais o que só o admin vê: o CPF e o telefone
// do checkout, a marca de CPF de outra conta e as mudanças de status que ele pode fazer agora.
type pedidoDoAdminResposta struct {
	pedidoResposta
	ClienteCPF      string   `json:"cliente_cpf"`
	ClienteTelefone string   `json:"cliente_telefone"`
	CPFEmOutraConta bool     `json:"cpf_em_outra_conta"`
	Acoes           []string `json:"acoes"`
	// O andamento da impressão (RN-090, RN-179): quando cada item saiu da impressora, quantas peças
	// faltam e se a tela ainda deixa marcar.
	Impressao        []impressaoDoItemResposta `json:"impressao"`
	PecasPorImprimir int                       `json:"pecas_por_imprimir"`
	ImpressaoAberta  bool                      `json:"impressao_aberta"`
	// Contestacoes do cartão avisadas pelo gateway (RN-089).
	Contestacoes []contestacaoResposta `json:"contestacoes"`
}

type impressaoDoItemResposta struct {
	ItemID     string     `json:"item_id"`
	ImpressoEm *time.Time `json:"impresso_em"`
}

type contestacaoResposta struct {
	ContestacaoID string    `json:"contestacao_id"`
	AbertaEm      time.Time `json:"aberta_em"`
}

func paraPedidoDoAdmin(p domain.Pedido) pedidoDoAdminResposta {
	r := pedidoDoAdminResposta{
		pedidoResposta: paraPedidoResposta(p), ClienteCPF: p.Cliente.CPF, ClienteTelefone: p.Cliente.Telefone,
		CPFEmOutraConta: p.CPFEmOutraConta, Acoes: []string{}, Impressao: make([]impressaoDoItemResposta, 0, len(p.Itens)),
		PecasPorImprimir: p.PecasPorImprimir(), ImpressaoAberta: p.AceitaMarcarImpressao(),
		Contestacoes: make([]contestacaoResposta, 0, len(p.Contestacoes)),
	}
	for _, s := range p.AcoesDoAdmin() {
		r.Acoes = append(r.Acoes, string(s))
	}
	for _, i := range p.Itens {
		item := impressaoDoItemResposta{ItemID: i.ID.String()}
		if i.ImpressoEm != nil {
			em := i.ImpressoEm.UTC()
			item.ImpressoEm = &em
		}
		r.Impressao = append(r.Impressao, item)
	}
	for _, c := range p.Contestacoes {
		r.Contestacoes = append(r.Contestacoes, contestacaoResposta{ContestacaoID: c.ContestacaoID, AbertaEm: c.AbertaEm.UTC()})
	}
	return r
}

// ---------- DTOs ----------

type mudancaDeStatusDTO struct {
	Status     string `json:"status" binding:"required,max=30"`
	Observacao string `json:"observacao" binding:"max=600"`
}

type novaPrevisaoDTO struct {
	Data   string `json:"data" binding:"required,max=10"`
	Motivo string `json:"motivo" binding:"max=600"`
}

// ---------- Rotas ----------

// Listar atende GET /admin/pedidos (RN-077): filtros de status, busca e atrasados, paginada.
func (h *PedidosDoAdminHandler) Listar(c *gin.Context) {
	pagina, porPagina := paginacao(c)
	f := domain.FiltroDePedidosDoAdmin{
		Status: domain.StatusPedido(strings.ToUpper(strings.TrimSpace(c.Query("status")))), Busca: c.Query("busca"),
		Atrasados: c.Query("atrasado") == "true", Pagina: pagina, PorPagina: porPagina,
	}
	lista, err := h.servico.Listar(c.Request.Context(), f)
	if err != nil {
		Erro(c, err)
		return
	}
	r := listaDoAdminResposta{
		Itens: make([]pedidoNaListaResposta, 0, len(lista.Pedidos)), Total: lista.Total, Pagina: pagina, PorPagina: porPagina,
		Contagens: contagensResposta{PorStatus: map[string]int{}, Atrasados: lista.Contagens.Atrasados, Total: lista.Contagens.Total},
	}
	for s, n := range lista.Contagens.PorStatus {
		r.Contagens.PorStatus[string(s)] = n
	}
	for _, p := range lista.Pedidos {
		item := p.PrimeiroItem
		linha := pedidoNaListaResposta{
			ID: p.ID.String(), Numero: p.Numero, NumeroExibido: p.NumeroExibido(), Status: string(p.Status), CriadoEm: p.CriadoEm.UTC(),
			ClienteNome: p.Cliente.Nome, PrimeiroItem: item.Titulo, OutrosItens: p.QuantosItens - 1, Paleta: opcional(item.Paleta),
			Acabamento: item.Detalhe.Acabamento, Texto: opcional(item.TextoPersonalizado), Atrasado: p.Atrasado(lista.Hoje),
			PrevisaoDeEnvio: diaEmTexto(p.PrevisaoDeEnvio()), TotalCentavos: p.TotalCentavos(), FormaPagamento: p.FormaPagamento,
			Presente: p.Presente != nil, Retirada: p.Frete.Servico == domain.ServicoRetirada,
		}
		if pl := item.Detalhe.Placa; pl != nil {
			linha.Placa = &placaResposta{
				Formato: pl.Formato, Material: pl.Material, Acabamento: pl.Acabamento, CorBase: pl.CorBase,
				CorTexto: pl.CorTexto, CorDestaque: pl.CorDestaque, Frase: opcional(pl.Frase), Linhas: vazioSeNulo(pl.Linhas),
			}
		}
		r.Itens = append(r.Itens, linha)
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pedidos", r)
}

// Obter atende GET /admin/pedidos/:id.
func (h *PedidosDoAdminHandler) Obter(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	p, err := h.servico.Obter(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pedido", paraPedidoDoAdmin(p))
}

// MudarStatus atende PATCH /admin/pedidos/:id/status (RN-077).
func (h *PedidosDoAdminHandler) MudarStatus(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	var dto mudancaDeStatusDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.MudarStatus(c.Request.Context(), id, domain.StatusPedido(strings.ToUpper(strings.TrimSpace(dto.Status))), dto.Observacao, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Status do pedido atualizado", paraPedidoDoAdmin(p))
}

// DefinirPrevisao atende PUT /admin/pedidos/:id/previsao (RN-077).
func (h *PedidosDoAdminHandler) DefinirPrevisao(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	var dto novaPrevisaoDTO
	if !LerJSON(c, &dto) {
		return
	}
	data, err := time.Parse(time.DateOnly, strings.TrimSpace(dto.Data))
	if err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"data": "Escolha uma data válida"}})
		return
	}
	p, err := h.servico.DefinirNovaPrevisao(c.Request.Context(), id, data, dto.Motivo, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Nova previsão de envio registrada", paraPedidoDoAdmin(p))
}

// Contadores atende GET /admin/contadores: os números do menu do admin (PT-038).
func (h *PedidosDoAdminHandler) Contadores(c *gin.Context) {
	n, err := h.servico.Contar(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Contadores", gin.H{"a_produzir": n.AProduzir, "atrasados": n.Atrasados})
}
