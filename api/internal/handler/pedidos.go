package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// ServicoDePedidos é o que os handlers de pedido chamam. Quem implementa é
// service/pedidos.Servico.
type ServicoDePedidos interface {
	Criar(ctx context.Context, n domain.NovoPedido, atual *sessao.Atual) (pedidos.Criado, error)
	Obter(ctx context.Context, id uuid.UUID, atual *sessao.Atual, token string) (domain.Pedido, error)
	Listar(ctx context.Context, atual sessao.Atual, pagina, porPagina int) ([]domain.Pedido, int, error)
	CorrigirTexto(ctx context.Context, pedidoID, itemID uuid.UUID, texto string, atual *sessao.Atual, token string) (domain.Pedido, error)
}

// PedidosHandler atende a criação, a leitura e a correção de texto do pedido (módulo 7.1).
type PedidosHandler struct {
	servico ServicoDePedidos
}

// NewPedidosHandler monta os handlers de pedido.
func NewPedidosHandler(servico ServicoDePedidos) *PedidosHandler {
	return &PedidosHandler{servico: servico}
}

// CabecalhoDeIdempotencia é onde o checkout manda a chave de RN-079.
const CabecalhoDeIdempotencia = "Idempotency-Key"

// ---------- DTOs ----------

type clienteDTO struct {
	Nome     string `json:"nome" binding:"required,max=120"`
	Email    string `json:"email" binding:"required,email,max=254"`
	CPF      string `json:"cpf" binding:"required,max=11"`
	Telefone string `json:"telefone" binding:"required,max=11"`
}

type entregaDTO struct {
	Destinatario string `json:"destinatario" binding:"max=120"`
	CEP          string `json:"cep" binding:"max=8"`
	Logradouro   string `json:"logradouro" binding:"max=160"`
	Numero       string `json:"numero" binding:"max=20"`
	Complemento  string `json:"complemento" binding:"max=80"`
	Bairro       string `json:"bairro" binding:"max=80"`
	Cidade       string `json:"cidade" binding:"max=80"`
	UF           string `json:"uf" binding:"max=2"`
}

type presenteDTO struct {
	Mensagem string `json:"mensagem" binding:"max=400"`
	Embrulho bool   `json:"embrulho"`
}

// novoPedidoDTO é o checkout. Nenhum campo de valor: preço, desconto, frete e total são do
// servidor (RN-070).
type novoPedidoDTO struct {
	Cliente        clienteDTO   `json:"cliente" binding:"required"`
	Entrega        *entregaDTO  `json:"entrega"`
	CotacaoID      string       `json:"cotacao_id" binding:"required,uuid"`
	FreteOpcaoID   string       `json:"frete_opcao_id" binding:"required,max=40"`
	FormaPagamento string       `json:"forma_pagamento" binding:"required,max=20"`
	Itens          []itemDTO    `json:"itens" binding:"required,min=1,max=50,dive"`
	Presente       *presenteDTO `json:"presente"`
	TextoConferido bool         `json:"texto_conferido"`
	// Cupom é o código digitado; o servidor confere e reserva (RN-065, RN-069).
	Cupom string `json:"cupom" binding:"max=40"`
}

// normalizar tira os espaços sobrando antes do hash e da conferência: o mesmo checkout com um
// espaço a mais no nome continua sendo o mesmo pedido (RN-079).
func (d *novoPedidoDTO) normalizar() {
	t := strings.TrimSpace
	d.Cliente.Nome, d.Cliente.Email = domain.NormalizarNome(d.Cliente.Nome), domain.NormalizarEmail(d.Cliente.Email)
	d.Cliente.CPF, d.Cliente.Telefone = t(d.Cliente.CPF), t(d.Cliente.Telefone)
	d.FreteOpcaoID, d.FormaPagamento, d.Cupom = t(d.FreteOpcaoID), strings.ToUpper(t(d.FormaPagamento)), strings.ToUpper(t(d.Cupom))
	if e := d.Entrega; e != nil {
		e.Destinatario, e.CEP, e.Logradouro, e.Numero = t(e.Destinatario), t(e.CEP), t(e.Logradouro), t(e.Numero)
		e.Complemento, e.Bairro, e.Cidade, e.UF = t(e.Complemento), t(e.Bairro), t(e.Cidade), strings.ToUpper(t(e.UF))
	}
	if p := d.Presente; p != nil {
		p.Mensagem = t(p.Mensagem)
	}
	for i := range d.Itens {
		d.Itens[i].TextoPersonalizado = t(d.Itens[i].TextoPersonalizado)
	}
}

func (d novoPedidoDTO) hash() string {
	bruto, _ := json.Marshal(d)
	soma := sha256.Sum256(bruto)
	return hex.EncodeToString(soma[:])
}

func (d novoPedidoDTO) paraDominio(chave uuid.UUID) domain.NovoPedido {
	n := domain.NovoPedido{
		Cliente:      domain.DadosDoCliente{Nome: d.Cliente.Nome, Email: d.Cliente.Email, CPF: d.Cliente.CPF, Telefone: d.Cliente.Telefone},
		FreteOpcaoID: d.FreteOpcaoID, FormaPagamento: d.FormaPagamento, Itens: paraItens(d.Itens),
		TextoConferido: d.TextoConferido, Cupom: d.Cupom, Chave: chave, RequisicaoHash: d.hash(),
	}
	n.CotacaoID, _ = uuid.Parse(d.CotacaoID)
	if e := d.Entrega; e != nil {
		n.Entrega = &domain.Entrega{
			Destinatario: e.Destinatario, CEP: e.CEP, Logradouro: e.Logradouro, Numero: e.Numero,
			Complemento: e.Complemento, Bairro: e.Bairro, Cidade: e.Cidade, UF: e.UF,
		}
		if n.Entrega.Destinatario == "" {
			// Sem destinatário, quem recebe é quem comprou.
			n.Entrega.Destinatario = d.Cliente.Nome
		}
	}
	if p := d.Presente; p != nil {
		n.Presente = &domain.Presente{Mensagem: p.Mensagem, Embrulho: p.Embrulho}
	}
	return n
}

type correcaoDeTextoDTO struct {
	Texto string `json:"texto" binding:"max=400"`
}

type entregaResposta struct {
	Destinatario string `json:"destinatario"`
	CEP          string `json:"cep"`
	Logradouro   string `json:"logradouro"`
	Numero       string `json:"numero"`
	Complemento  string `json:"complemento"`
	Bairro       string `json:"bairro"`
	Cidade       string `json:"cidade"`
	UF           string `json:"uf"`
}

type regraDoTextoResposta struct {
	Obrigatorio   bool  `json:"obrigatorio"`
	MaxCaracteres int32 `json:"max_caracteres"`
	// MaxLinhas é zero no produto do catálogo, em que o limite é do texto inteiro.
	MaxLinhas int32 `json:"max_linhas"`
}

type placaResposta struct {
	Formato     string   `json:"formato"`
	Material    string   `json:"material"`
	Acabamento  string   `json:"acabamento"`
	CorBase     string   `json:"cor_base"`
	CorTexto    string   `json:"cor_texto"`
	CorDestaque string   `json:"cor_destaque"`
	Frase       *string  `json:"frase"`
	Linhas      []string `json:"linhas"`
}

type pecaResposta struct {
	Titulo     string `json:"titulo"`
	OpcaoNome  string `json:"opcao_nome"`
	Quantidade int32  `json:"quantidade"`
}

type itemDoPedidoResposta struct {
	ID                    string                `json:"id"`
	Tipo                  string                `json:"tipo"`
	Titulo                string                `json:"titulo"`
	Descricao             string                `json:"descricao"`
	OpcaoNome             string                `json:"opcao_nome"`
	Material              string                `json:"material"`
	Acabamento            string                `json:"acabamento"`
	Paleta                *string               `json:"paleta"`
	LinhasPrevia          []string              `json:"linhas_previa"`
	TextoPersonalizado    *string               `json:"texto_personalizado"`
	RegraDoTexto          *regraDoTextoResposta `json:"regra_do_texto"`
	TextoCorrigidoEm      *time.Time            `json:"texto_corrigido_em"`
	Placa                 *placaResposta        `json:"placa"`
	Pecas                 []pecaResposta        `json:"pecas"`
	Quantidade            int32                 `json:"quantidade"`
	PrecoUnitarioCentavos int64                 `json:"preco_unitario_centavos"`
	DescontoCentavos      int64                 `json:"desconto_centavos"`
	// DescontoPagamentoCentavos é a parte do desconto do Pix no item (RN-086).
	DescontoPagamentoCentavos int64 `json:"desconto_pagamento_centavos"`
	TotalCentavos             int64 `json:"total_centavos"`
}

type eventoResposta struct {
	StatusAnterior *string   `json:"status_anterior"`
	StatusNovo     string    `json:"status_novo"`
	Observacao     string    `json:"observacao"`
	CriadoEm       time.Time `json:"criado_em"`
}

type presenteResposta struct {
	Mensagem *string `json:"mensagem"`
	Embrulho bool    `json:"embrulho"`
}

type pedidoResposta struct {
	ID                        string                 `json:"id"`
	Numero                    int64                  `json:"numero"`
	NumeroExibido             string                 `json:"numero_exibido"`
	Status                    string                 `json:"status"`
	CriadoEm                  time.Time              `json:"criado_em"`
	Cliente                   clienteResposta        `json:"cliente"`
	Entrega                   *entregaResposta       `json:"entrega"`
	Frete                     opcaoDeFreteResposta   `json:"frete"`
	SubtotalCentavos          int64                  `json:"subtotal_centavos"`
	DescontoCentavos          int64                  `json:"desconto_centavos"`
	DescontoPagamentoCentavos int64                  `json:"desconto_pagamento_centavos"`
	FreteCentavos             int64                  `json:"frete_centavos"`
	EmbrulhoCentavos          int64                  `json:"embrulho_centavos"`
	TotalCentavos             int64                  `json:"total_centavos"`
	FormaPagamento            string                 `json:"forma_pagamento"`
	CupomCodigo               *string                `json:"cupom_codigo"`
	DiasProducao              int32                  `json:"dias_producao"`
	Presente                  *presenteResposta      `json:"presente"`
	TextoCorrigivel           bool                   `json:"texto_corrigivel"`
	Itens                     []itemDoPedidoResposta `json:"itens"`
	Historico                 []eventoResposta       `json:"historico"`
	// O pagamento (RN-082, RN-085, RN-087): o prazo, quando foi pago, as parcelas sobre o total
	// e se o cliente ainda cancela sozinho. Tudo decidido aqui, para a tela só mostrar.
	PagamentoExpiraEm time.Time  `json:"pagamento_expira_em"`
	PagoEm            *time.Time `json:"pago_em"`
	// A previsão de envio (RN-077): a calculada no pagamento, a nova do admin, se houver, e a
	// marcação de atrasado, que o cliente também vê (PN-056). Datas no formato AAAA-MM-DD.
	EnvioPrevistoEm     *string          `json:"envio_previsto_em"`
	NovaPrevisaoEnvioEm *string          `json:"nova_previsao_envio_em"`
	Atrasado            bool             `json:"atrasado"`
	Parcelas            parcelasResposta `json:"parcelas"`
	PodeCancelar        bool             `json:"pode_cancelar"`
	// Rastreio é o código, o link público e os eventos da entrega, depois da etiqueta (RN-163).
	Rastreio *rastreioResposta `json:"rastreio"`
}

type rastreioResposta struct {
	Codigo  string                     `json:"codigo"`
	Link    string                     `json:"link"`
	Eventos []eventoDeRastreioResposta `json:"eventos"`
}

type eventoDeRastreioResposta struct {
	Evento     string    `json:"evento"`
	OcorridoEm time.Time `json:"ocorrido_em"`
}

// clienteResposta não leva o CPF nem o telefone: o link do e-mail abre o pedido sem login, e
// quem o tiver não precisa ver documento (RN-078).
type clienteResposta struct {
	Nome  string `json:"nome"`
	Email string `json:"email"`
}

type pedidoCriadoResposta struct {
	pedidoResposta
	TokenAcompanhamento string `json:"token_acompanhamento"`
}

// diaEmTexto escreve um dia como AAAA-MM-DD, sem hora nem fuso: a tela não converte a data e não
// arrisca mostrar o dia anterior.
func diaEmTexto(d *time.Time) *string {
	if d == nil {
		return nil
	}
	texto := d.Format(time.DateOnly)
	return &texto
}

func opcional(valor string) *string {
	if valor == "" {
		return nil
	}
	return &valor
}

func paraPedidoResposta(p domain.Pedido) pedidoResposta {
	r := pedidoResposta{
		ID: p.ID.String(), Numero: p.Numero, NumeroExibido: p.NumeroExibido(), Status: string(p.Status),
		CriadoEm: p.CriadoEm.UTC(), Cliente: clienteResposta{Nome: p.Cliente.Nome, Email: p.Cliente.Email},
		Frete:            opcaoDeFreteResposta(p.Frete),
		SubtotalCentavos: p.SubtotalCentavos, DescontoCentavos: p.DescontoCentavos,
		DescontoPagamentoCentavos: p.DescontoPagamentoCentavos, FreteCentavos: p.FreteCentavos,
		EmbrulhoCentavos: p.EmbrulhoCentavos, TotalCentavos: p.TotalCentavos(), FormaPagamento: p.FormaPagamento,
		CupomCodigo:  opcional(p.CupomCodigo),
		DiasProducao: p.DiasProducao, TextoCorrigivel: domain.TextoCorrigivel(p.Status),
		Itens: make([]itemDoPedidoResposta, 0, len(p.Itens)), Historico: make([]eventoResposta, 0, len(p.Historico)),
		PagamentoExpiraEm: p.PagamentoExpiraEm.UTC(), PagoEm: emUTC(p.PagoEm),
		Parcelas: parcelasDoTotal(p.TotalCentavos()), PodeCancelar: domain.ClientePodeCancelar(p.Status),
		EnvioPrevistoEm: diaEmTexto(p.EnvioPrevistoEm), NovaPrevisaoEnvioEm: diaEmTexto(p.NovaPrevisaoEnvioEm),
		Atrasado: p.Atrasado(domain.HojeNaLoja(time.Now())),
	}
	if e := p.Entrega; e != nil {
		r.Entrega = &entregaResposta{
			Destinatario: e.Destinatario, CEP: e.CEP, Logradouro: e.Logradouro, Numero: e.Numero,
			Complemento: e.Complemento, Bairro: e.Bairro, Cidade: e.Cidade, UF: e.UF,
		}
	}
	if pr := p.Presente; pr != nil {
		r.Presente = &presenteResposta{Mensagem: opcional(pr.Mensagem), Embrulho: pr.Embrulho}
	}
	if ra := p.Rastreio; ra != nil {
		r.Rastreio = &rastreioResposta{Codigo: ra.Codigo, Link: domain.LinkDeRastreio(ra.Codigo), Eventos: make([]eventoDeRastreioResposta, 0, len(ra.Eventos))}
		for _, e := range ra.Eventos {
			r.Rastreio.Eventos = append(r.Rastreio.Eventos, eventoDeRastreioResposta{Evento: string(e.Evento), OcorridoEm: e.OcorridoEm.UTC()})
		}
	}
	for _, i := range p.Itens {
		item := itemDoPedidoResposta{
			ID: i.ID.String(), Tipo: i.Tipo, Titulo: i.Titulo, Descricao: i.Descricao,
			OpcaoNome: i.Detalhe.OpcaoNome, Material: i.Material, Acabamento: i.Detalhe.Acabamento,
			Paleta: opcional(i.Paleta), LinhasPrevia: vazioSeNulo(i.Detalhe.LinhasPrevia),
			TextoPersonalizado: opcional(i.TextoPersonalizado), TextoCorrigidoEm: i.TextoCorrigidoEm,
			Pecas: make([]pecaResposta, 0, len(i.Detalhe.Pecas)), Quantidade: i.Quantidade,
			PrecoUnitarioCentavos: i.PrecoUnitarioCentavos, DescontoCentavos: i.DescontoCentavos, TotalCentavos: i.TotalCentavos(),
			DescontoPagamentoCentavos: i.DescontoPagamentoCentavos,
		}
		if regra := i.Detalhe.RegraDoTexto; regra != nil {
			item.RegraDoTexto = &regraDoTextoResposta{Obrigatorio: regra.Obrigatorio, MaxCaracteres: regra.MaxCaracteres, MaxLinhas: regra.MaxLinhas}
		}
		if pl := i.Detalhe.Placa; pl != nil {
			item.Placa = &placaResposta{
				Formato: pl.Formato, Material: pl.Material, Acabamento: pl.Acabamento, CorBase: pl.CorBase,
				CorTexto: pl.CorTexto, CorDestaque: pl.CorDestaque, Frase: opcional(pl.Frase), Linhas: vazioSeNulo(pl.Linhas),
			}
		}
		for _, peca := range i.Detalhe.Pecas {
			item.Pecas = append(item.Pecas, pecaResposta(peca))
		}
		r.Itens = append(r.Itens, item)
	}
	for _, h := range p.Historico {
		r.Historico = append(r.Historico, eventoResposta{
			StatusAnterior: opcional(string(h.StatusAnterior)), StatusNovo: string(h.StatusNovo),
			Observacao: h.Observacao, CriadoEm: h.CriadoEm.UTC(),
		})
	}
	return r
}

type itemDoResumoResposta struct {
	Titulo     string `json:"titulo"`
	Quantidade int32  `json:"quantidade"`
}

type resumoDoPedidoResposta struct {
	ID            string                 `json:"id"`
	Numero        int64                  `json:"numero"`
	NumeroExibido string                 `json:"numero_exibido"`
	Status        string                 `json:"status"`
	CriadoEm      time.Time              `json:"criado_em"`
	TotalCentavos int64                  `json:"total_centavos"`
	Itens         []itemDoResumoResposta `json:"itens"`
}

type paginaDePedidosResposta struct {
	Itens     []resumoDoPedidoResposta `json:"itens"`
	Total     int                      `json:"total"`
	Pagina    int                      `json:"pagina"`
	PorPagina int                      `json:"por_pagina"`
}

func vazioSeNulo[T any](lista []T) []T {
	if lista == nil {
		return []T{}
	}
	return lista
}

// sessaoOpcional devolve a sessão da requisição, quando a rota tem autenticação opcional.
func sessaoOpcional(c *gin.Context) *sessao.Atual {
	if atual, ok := sessao.DoContexto(c.Request.Context()); ok {
		return &atual
	}
	return nil
}

// ---------- Rotas ----------

// Criar atende POST /pedidos (RN-070 a RN-079, RN-165). A repetição do mesmo checkout, com a
// mesma chave, devolve o mesmo pedido e a mesma resposta.
func (h *PedidosHandler) Criar(c *gin.Context) {
	chave, err := uuid.Parse(c.GetHeader(CabecalhoDeIdempotencia))
	if err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"idempotency_key": "Falta a chave de idempotência do checkout"}})
		return
	}
	var dto novoPedidoDTO
	if !LerJSON(c, &dto) {
		return
	}
	dto.normalizar()
	criado, err := h.servico.Criar(c.Request.Context(), dto.paraDominio(chave), sessaoOpcional(c))
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusCreated, "Pedido criado", pedidoCriadoResposta{pedidoResposta: paraPedidoResposta(criado.Pedido), TokenAcompanhamento: criado.Token})
}

// Obter atende GET /pedidos/:id, pelo dono logado ou com o ?token= do e-mail (RN-078).
func (h *PedidosHandler) Obter(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	p, err := h.servico.Obter(c.Request.Context(), id, sessaoOpcional(c), c.Query("token"))
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pedido", paraPedidoResposta(p))
}

// Listar atende GET /sessao/pedidos: "meus pedidos", paginado (docs/api/conventions.md §8).
func (h *PedidosHandler) Listar(c *gin.Context) {
	atual, ok := sessao.DoContexto(c.Request.Context())
	if !ok {
		Erro(c, domain.ErrNaoAutenticado)
		return
	}
	pagina, porPagina := paginacao(c)
	lista, total, err := h.servico.Listar(c.Request.Context(), atual, pagina, porPagina)
	if err != nil {
		Erro(c, err)
		return
	}
	r := paginaDePedidosResposta{Itens: make([]resumoDoPedidoResposta, 0, len(lista)), Total: total, Pagina: pagina, PorPagina: porPagina}
	for _, p := range lista {
		resumo := resumoDoPedidoResposta{
			ID: p.ID.String(), Numero: p.Numero, NumeroExibido: p.NumeroExibido(), Status: string(p.Status),
			CriadoEm: p.CriadoEm.UTC(), TotalCentavos: p.TotalCentavos(), Itens: make([]itemDoResumoResposta, 0, len(p.Itens)),
		}
		for _, i := range p.Itens {
			resumo.Itens = append(resumo.Itens, itemDoResumoResposta{Titulo: i.Titulo, Quantidade: i.Quantidade})
		}
		r.Itens = append(r.Itens, resumo)
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Pedidos", r)
}

// CorrigirTexto atende PUT /pedidos/:id/itens/:item_id/texto (RN-075).
func (h *PedidosHandler) CorrigirTexto(c *gin.Context) {
	pedidoID, err1 := uuid.Parse(c.Param("id"))
	itemID, err2 := uuid.Parse(c.Param("item_id"))
	if err1 != nil || err2 != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	var dto correcaoDeTextoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.CorrigirTexto(c.Request.Context(), pedidoID, itemID, dto.Texto, sessaoOpcional(c), c.Query("token"))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Texto corrigido", paraPedidoResposta(p))
}

// paginacao lê ?pagina e ?por_pagina, com os limites de docs/api/conventions.md §8. Valor fora
// do limite volta ao padrão, em vez de recusar a lista.
func paginacao(c *gin.Context) (pagina, porPagina int) {
	pagina, porPagina = 1, 20
	if v, err := strconv.Atoi(c.Query("pagina")); err == nil && v >= 1 {
		pagina = v
	}
	if v, err := strconv.Atoi(c.Query("por_pagina")); err == nil && v >= 1 && v <= 100 {
		porPagina = v
	}
	return pagina, porPagina
}
