package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/carrinho"
)

// ServicoDeCarrinho é o que os handlers de carrinho e frete chamam. Quem implementa é
// service/carrinho.Servico.
type ServicoDeCarrinho interface {
	Calcular(ctx context.Context, itens []domain.ItemPedido, opcoes carrinho.OpcoesDoCalculo) (domain.Carrinho, error)
	Cotar(ctx context.Context, cep string, itens []domain.ItemPedido) (domain.Cotacao, error)
	Cotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error)
}

// CarrinhoHandler atende o cálculo do carrinho e a cotação de frete (módulo 6). Rotas públicas:
// visitante também tem carrinho.
type CarrinhoHandler struct {
	servico ServicoDeCarrinho
}

// NewCarrinhoHandler monta os handlers de carrinho e frete.
func NewCarrinhoHandler(servico ServicoDeCarrinho) *CarrinhoHandler {
	return &CarrinhoHandler{servico: servico}
}

// ---------- DTOs ----------

// itemDTO é o item como o cliente manda (docs/api/endpoints.md, "Item no corpo"). Não existe
// campo de preço: valor vindo do cliente não tem onde entrar (RN-070).
type itemDTO struct {
	Tipo               string    `json:"tipo" binding:"required,oneof=PRODUTO KIT PLACA_MONTADA"`
	ProdutoOpcaoID     string    `json:"produto_opcao_id" binding:"required_if=Tipo PRODUTO,omitempty,uuid"`
	KitID              string    `json:"kit_id" binding:"required_if=Tipo KIT,omitempty,uuid"`
	Material           string    `json:"material" binding:"required_if=Tipo PRODUTO,omitempty,max=40"`
	Paleta             string    `json:"paleta" binding:"required_unless=Tipo PLACA_MONTADA,omitempty,max=80"`
	TextoPersonalizado string    `json:"texto_personalizado" binding:"omitempty,max=200"`
	Placa              *placaDTO `json:"placa" binding:"required_if=Tipo PLACA_MONTADA,omitempty"`
	Quantidade         int32     `json:"quantidade" binding:"required,min=1,max=99"`
}

// placaDTO são as escolhas do montador. Frase pronta ou frase própria: uma das duas.
type placaDTO struct {
	Formato     string   `json:"formato" binding:"required,max=80"`
	Material    string   `json:"material" binding:"required,max=40"`
	Acabamento  string   `json:"acabamento" binding:"required,max=80"`
	CorBase     string   `json:"cor_base" binding:"required,max=80"`
	CorTexto    string   `json:"cor_texto" binding:"required,max=80"`
	CorDestaque string   `json:"cor_destaque" binding:"required,max=80"`
	Frase       string   `json:"frase" binding:"required_without=Linhas,omitempty,max=80"`
	Linhas      []string `json:"linhas" binding:"required_without=Frase,omitempty,max=6,dive,max=60"`
}

type calcularDTO struct {
	Itens    []itemDTO `json:"itens" binding:"required,min=1,max=50,dive"`
	Embrulho bool      `json:"embrulho"`
	// Cupom é o código digitado (RN-065).
	Cupom string `json:"cupom" binding:"omitempty,max=40"`
	// CPF vem do checkout, só dígitos: sem conta, é por ele que a primeira compra é conferida (RN-064).
	CPF string `json:"cpf" binding:"omitempty,len=11,numeric"`
	// CotacaoID vem do checkout, depois de cotar: dá valor ao cupom de frete grátis (RN-060).
	CotacaoID string `json:"cotacao_id" binding:"omitempty,uuid"`
}

type cotarDTO struct {
	CEP   string    `json:"cep" binding:"required,max=9"`
	Itens []itemDTO `json:"itens" binding:"required,min=1,max=50,dive"`
}

func paraItens(dtos []itemDTO) []domain.ItemPedido {
	itens := make([]domain.ItemPedido, 0, len(dtos))
	for _, d := range dtos {
		item := domain.ItemPedido{
			Tipo: d.Tipo, Material: d.Material, Paleta: d.Paleta,
			TextoPersonalizado: strings.TrimSpace(d.TextoPersonalizado), Quantidade: d.Quantidade,
		}
		// O binding já conferiu o formato: o id que não é do tipo do item fica zerado.
		if d.Tipo == domain.ItemProduto {
			item.OpcaoID, _ = uuid.Parse(d.ProdutoOpcaoID)
		}
		if d.Tipo == domain.ItemKit {
			item.KitID, _ = uuid.Parse(d.KitID)
		}
		if d.Tipo == domain.ItemPlacaMontada && d.Placa != nil {
			p := d.Placa
			item.Placa = &domain.PlacaEscolhida{
				Formato: p.Formato, Material: p.Material, Acabamento: p.Acabamento,
				CorBase: p.CorBase, CorTexto: p.CorTexto, CorDestaque: p.CorDestaque,
				Frase: p.Frase, Linhas: domain.LimparLinhas(p.Linhas),
			}
			// A placa não tem paleta nem texto de catálogo: as cores e a frase vêm na própria placa.
			item.Paleta, item.Material, item.TextoPersonalizado = "", "", ""
		}
		itens = append(itens, item)
	}
	return itens
}

type problemaResposta struct {
	Codigo   string            `json:"codigo"`
	Mensagem string            `json:"mensagem"`
	Campos   map[string]string `json:"campos,omitempty"`
}

type itemCalculadoResposta struct {
	Indice                int               `json:"indice"`
	DescontoCentavos      int64             `json:"desconto_centavos"`
	Tipo                  string            `json:"tipo"`
	Titulo                string            `json:"titulo"`
	Descricao             string            `json:"descricao"`
	Quantidade            int32             `json:"quantidade"`
	PrecoUnitarioCentavos int64             `json:"preco_unitario_centavos"`
	TotalCentavos         int64             `json:"total_centavos"`
	DiasProducao          int32             `json:"dias_producao"`
	Disponivel            bool              `json:"disponivel"`
	Problema              *problemaResposta `json:"problema"`
}

type avisoResposta struct {
	Codigo   string   `json:"codigo"`
	Campos   []string `json:"campos"`
	Mensagem string   `json:"mensagem"`
}

type carrinhoResposta struct {
	Itens            []itemCalculadoResposta `json:"itens"`
	SubtotalCentavos int64                   `json:"subtotal_centavos"`
	DescontoCentavos int64                   `json:"desconto_centavos"`
	CupomAplicado    *cupomAplicadoResposta  `json:"cupom_aplicado"`
	CupomRecusado    *cupomRecusadoResposta  `json:"cupom_recusado"`
	// PrimeiraCompraNoCheckout pede o aviso "o desconto aparece no checkout, com o CPF" (RN-064).
	PrimeiraCompraNoCheckout bool            `json:"primeira_compra_no_checkout"`
	EmbrulhoCentavos         int64           `json:"embrulho_centavos"`
	EmbrulhoPrecoCentavos    int64           `json:"embrulho_preco_centavos"`
	TotalEstimadoCentavos    int64           `json:"total_estimado_centavos"`
	DiasProducao             int32           `json:"dias_producao"`
	Avisos                   []avisoResposta `json:"avisos"`
	// Pagamento é o preço no Pix e as parcelas (RN-085, RN-086), calculados aqui.
	Pagamento condicoesDePagamentoResposta `json:"pagamento"`
}

type cupomAplicadoResposta struct {
	Codigo           string `json:"codigo"`
	Tipo             string `json:"tipo"`
	Automatico       bool   `json:"automatico"`
	DescontoCentavos int64  `json:"desconto_centavos"`
	FreteGratis      bool   `json:"frete_gratis"`
}

type cupomRecusadoResposta struct {
	Codigo   string `json:"codigo"`
	Erro     string `json:"erro"`
	Mensagem string `json:"mensagem"`
}

// codigosDoProblema liga o motivo do item ao código com que o pedido o recusaria.
var codigosDoProblema = []struct {
	erro   error
	codigo string
}{
	{domain.ErrItemIndisponivel, CodigoItemIndisponivel},
	{domain.ErrPlacaInvalida, CodigoPlacaInvalida},
	{domain.ErrTextoInvalido, CodigoTextoInvalido},
}

func paraProblema(p *domain.ProblemaDoItem) *problemaResposta {
	if p == nil {
		return nil
	}
	r := &problemaResposta{Codigo: CodigoItemIndisponivel, Mensagem: p.Mensagem}
	for _, c := range codigosDoProblema {
		if errors.Is(p.Erro, c.erro) {
			r.Codigo = c.codigo
			break
		}
	}
	if p.Campo != "" {
		r.Campos = map[string]string{p.Campo: p.Mensagem}
	}
	return r
}

func paraCarrinhoResposta(c domain.Carrinho) carrinhoResposta {
	r := carrinhoResposta{
		Itens:            make([]itemCalculadoResposta, 0, len(c.Itens)),
		SubtotalCentavos: c.SubtotalCentavos, DescontoCentavos: c.DescontoCentavos,
		EmbrulhoCentavos: c.EmbrulhoCentavos, TotalEstimadoCentavos: c.TotalEstimadoCentavos(),
		// O preço do embrulho vem sempre, para a tela oferecê-lo antes de a pessoa marcar.
		EmbrulhoPrecoCentavos: domain.EmbrulhoCentavos,
		DiasProducao:          c.DiasProducao, Avisos: make([]avisoResposta, 0, len(c.Avisos)),
		PrimeiraCompraNoCheckout: c.PrimeiraCompraNoCheckout,
		Pagamento:                condicoesDePagamento(c),
	}
	if a := c.CupomAplicado; a != nil {
		r.CupomAplicado = &cupomAplicadoResposta{
			Codigo: a.Cupom.Codigo, Tipo: a.Cupom.Tipo, Automatico: a.Cupom.Aplicacao == domain.CupomAutomatico,
			DescontoCentavos: a.Desconto.TotalCentavos(), FreteGratis: a.Desconto.FreteGratis,
		}
	}
	if rec := c.CupomRecusado; rec != nil {
		codigo, mensagem := traducaoDoCupom(rec.Erro)
		r.CupomRecusado = &cupomRecusadoResposta{Codigo: rec.Codigo, Erro: codigo, Mensagem: mensagem}
	}
	for _, i := range c.Itens {
		r.Itens = append(r.Itens, itemCalculadoResposta{
			Indice: i.Indice, DescontoCentavos: i.DescontoCentavos, Tipo: i.Tipo, Titulo: i.Titulo, Descricao: i.Descricao, Quantidade: i.Quantidade,
			PrecoUnitarioCentavos: i.PrecoUnitarioCentavos, TotalCentavos: i.TotalCentavos(),
			DiasProducao: i.DiasProducao, Disponivel: i.Disponivel(), Problema: paraProblema(i.Problema),
		})
	}
	for _, a := range c.Avisos {
		r.Avisos = append(r.Avisos, avisoResposta{Codigo: a.Codigo, Campos: a.Campos, Mensagem: a.Mensagem})
	}
	return r
}

type opcaoDeFreteResposta struct {
	ID                    string `json:"id"`
	Servico               string `json:"servico"`
	Transportadora        string `json:"transportadora"`
	Nome                  string `json:"nome"`
	PrazoDias             *int32 `json:"prazo_dias"`
	ValorCentavos         int64  `json:"valor_centavos"`
	ValorOriginalCentavos int64  `json:"valor_original_centavos"`
	Gratis                bool   `json:"gratis"`
}

type cotacaoResposta struct {
	CotacaoID                    string                 `json:"cotacao_id"`
	CEP                          string                 `json:"cep"`
	ExpiraEm                     time.Time              `json:"expira_em"`
	SubtotalCentavos             int64                  `json:"subtotal_centavos"`
	FreteGratisAPartirDeCentavos int64                  `json:"frete_gratis_a_partir_de_centavos"`
	Opcoes                       []opcaoDeFreteResposta `json:"opcoes"`
}

func paraCotacaoResposta(c domain.Cotacao) cotacaoResposta {
	r := cotacaoResposta{
		CotacaoID: c.ID.String(), CEP: c.CEP, ExpiraEm: c.ExpiraEm.UTC(), SubtotalCentavos: c.SubtotalCentavos,
		FreteGratisAPartirDeCentavos: domain.FreteGratisAPartirDeCentavos,
		Opcoes:                       make([]opcaoDeFreteResposta, 0, len(c.Opcoes)),
	}
	for _, o := range c.Opcoes {
		r.Opcoes = append(r.Opcoes, opcaoDeFreteResposta(o))
	}
	return r
}

// ---------- Rotas ----------

// Calcular atende POST /carrinho/calcular (RN-070). A resposta nunca é guardada: o preço muda
// quando o admin muda o catálogo.
func (h *CarrinhoHandler) Calcular(c *gin.Context) {
	var dto calcularDTO
	if !LerJSON(c, &dto) {
		return
	}
	opcoes := carrinho.OpcoesDoCalculo{Embrulho: dto.Embrulho, Cupom: strings.ToUpper(strings.TrimSpace(dto.Cupom)), Cliente: carrinho.ClienteDaCompra{CPF: dto.CPF}}
	if atual := sessaoOpcional(c); atual != nil {
		opcoes.Cliente.UsuarioID = &atual.UsuarioID
	}
	opcoes.CotacaoID, _ = uuid.Parse(dto.CotacaoID)
	calculado, err := h.servico.Calcular(c.Request.Context(), paraItens(dto.Itens), opcoes)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Carrinho calculado", paraCarrinhoResposta(calculado))
}

// Cotar atende POST /frete/cotacao (RN-159 a RN-161). O CEP chega com ou sem hífen; vale o que
// sobra em dígitos.
func (h *CarrinhoHandler) Cotar(c *gin.Context) {
	var dto cotarDTO
	if !LerJSON(c, &dto) {
		return
	}
	cotacao, err := h.servico.Cotar(c.Request.Context(), strings.ReplaceAll(strings.TrimSpace(dto.CEP), "-", ""), paraItens(dto.Itens))
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Frete cotado", paraCotacaoResposta(cotacao))
}

// Cotacao atende GET /frete/cotacao/:id: a cotação ainda válida, como o pedido vai usá-la.
func (h *CarrinhoHandler) Cotacao(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrCotacaoNaoEncontrada)
		return
	}
	cotacao, err := h.servico.Cotacao(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Cotação de frete", paraCotacaoResposta(cotacao))
}
