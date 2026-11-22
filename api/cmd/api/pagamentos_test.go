package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/pagamento"
)

// gatewayFalso é o Mercado Pago dos testes: guarda as orders em memória e responde como o
// gateway respondeu no sandbox. O cliente real é testado contra o formato do Mercado Pago no
// pacote pagamento; aqui o que se testa é o que a loja faz com cada resposta.
type gatewayFalso struct {
	mu      sync.Mutex
	orders  map[string]pagamento.Situacao
	cobrado map[string]int64
	// recusar faz o próximo cartão voltar recusado, com o motivo.
	recusar string
	// estornos são os pedidos de estorno recebidos, em ordem.
	estornos []estornoPedido
	// estornoFalha faz o próximo estorno ser recusado pelo gateway.
	estornoFalha bool
	// foraDoAr faz toda consulta falhar, como o gateway indisponível.
	foraDoAr bool
	contador int
}

type estornoPedido struct {
	OrderID string
	Valor   *int64
}

const assinaturaDeTeste = "assinatura-de-teste"

func novoGatewayFalso() *gatewayFalso {
	return &gatewayFalso{orders: map[string]pagamento.Situacao{}, cobrado: map[string]int64{}}
}

func (g *gatewayFalso) novaOrder(c pagamento.Cobranca, situacao pagamento.Situacao) pagamento.Situacao {
	g.contador++
	situacao.OrderID = fmt.Sprintf("ORD%04d", g.contador)
	situacao.TransacaoID = fmt.Sprintf("PAY%04d", g.contador)
	situacao.Referencia = c.Referencia
	g.orders[situacao.OrderID] = situacao
	g.cobrado[situacao.OrderID] = c.ValorCentavos
	return situacao
}

func (g *gatewayFalso) CobrarPix(_ context.Context, c pagamento.Cobranca) (pagamento.Situacao, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	expira := c.ExpiraEm
	return g.novaOrder(c, pagamento.Situacao{
		Situacao: domain.PagamentoPendente, Detalhe: "waiting_transfer", ExpiraEm: &expira,
		Pix: &domain.CobrancaPix{CopiaECola: "00020126copiaecola", QRBase64: "iVBORw0KGgo="},
	}), nil
}

func (g *gatewayFalso) CobrarCartao(_ context.Context, c pagamento.Cobranca, cartao pagamento.Cartao) (pagamento.Situacao, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if cartao.Token == "usado" {
		return pagamento.Situacao{}, domain.ErrCartaoInvalido
	}
	if motivo := g.recusar; motivo != "" {
		g.recusar = ""
		return g.novaOrder(c, pagamento.Situacao{Situacao: domain.PagamentoRecusado, Detalhe: motivo}), nil
	}
	valor := c.ValorCentavos
	if cartao.Parcelas > domain.ParcelasSemJuros(c.ValorCentavos) {
		// Com juros, o cliente paga mais (RN-085); a loja recebe sobre o total.
		valor = valor * 111 / 100
	}
	return g.novaOrder(c, pagamento.Situacao{Situacao: domain.PagamentoAprovado, Detalhe: "accredited", ValorClienteCentavos: &valor}), nil
}

func (g *gatewayFalso) Consultar(_ context.Context, orderID string) (pagamento.Situacao, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.foraDoAr {
		return pagamento.Situacao{}, fmt.Errorf("%w: gateway fora do ar", domain.ErrServicoIndisponivel)
	}
	s, ok := g.orders[orderID]
	if !ok {
		return pagamento.Situacao{}, fmt.Errorf("%w: order %s", domain.ErrServicoIndisponivel, orderID)
	}
	return s, nil
}

func (g *gatewayFalso) Valores(_ context.Context, referencia string) (pagamento.Valores, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	for id, s := range g.orders {
		if s.Referencia != referencia {
			continue
		}
		valor := g.cobrado[id]
		// 4,98% de taxa, como no painel; o estorno devolve a taxa na proporção (sandbox, 22/11).
		taxa := valor * 498 / 10000
		var estornado int64
		for _, e := range g.estornos {
			if e.OrderID == id {
				if e.Valor == nil {
					estornado = valor
				} else {
					estornado += *e.Valor
				}
			}
		}
		return pagamento.Valores{TaxaCentavos: taxa, LiquidoCentavos: valor - taxa, TaxaDevolvidaCentavos: taxa * estornado / valor}, nil
	}
	return pagamento.Valores{}, fmt.Errorf("%w: referência %s", domain.ErrServicoIndisponivel, referencia)
}

func (g *gatewayFalso) Estornar(_ context.Context, orderID, _ string, valor *int64, _ uuid.UUID) (pagamento.EstornoFeito, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.estornoFalha {
		g.estornoFalha = false
		return pagamento.EstornoFeito{Situacao: domain.EstornoFalhou}, fmt.Errorf("mercado pago recusou o estorno")
	}
	g.estornos = append(g.estornos, estornoPedido{OrderID: orderID, Valor: valor})
	return pagamento.EstornoFeito{ID: fmt.Sprintf("REF%04d", len(g.estornos)), Situacao: domain.EstornoConcluido}, nil
}

func (g *gatewayFalso) ReferenciaDaContestacao(_ context.Context, contestacaoID string) (string, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	s, ok := g.orders[contestacaoID]
	if !ok {
		return "", fmt.Errorf("contestação %s desconhecida", contestacaoID)
	}
	return s.Referencia, nil
}

// ConferirAviso aceita só o aviso com a assinatura de teste: a conferência do HMAC do Mercado
// Pago é testada no cliente real.
func (g *gatewayFalso) ConferirAviso(cabecalhos http.Header, consulta map[string]string, corpo []byte) (pagamento.Aviso, error) {
	if cabecalhos.Get("x-signature") != assinaturaDeTeste {
		return pagamento.Aviso{}, domain.ErrAssinaturaInvalida
	}
	var aviso struct {
		ID   string `json:"id"`
		Tipo string `json:"type"`
	}
	if err := json.Unmarshal(corpo, &aviso); err != nil {
		return pagamento.Aviso{}, domain.ErrAssinaturaInvalida
	}
	return pagamento.Aviso{EventoID: aviso.ID, Tipo: aviso.Tipo, RecursoID: consulta["data.id"]}, nil
}

// mudar faz o gateway passar a responder outra situação para a order, como acontece quando o
// cliente paga o Pix.
func (g *gatewayFalso) mudar(orderID string, situacao domain.SituacaoPagamento) {
	g.mu.Lock()
	defer g.mu.Unlock()
	s := g.orders[orderID]
	s.Situacao = situacao
	g.orders[orderID] = s
}

// ---------- Ajudantes ----------

type pagamentoRecebido struct {
	ID              string  `json:"id"`
	Forma           string  `json:"forma"`
	Situacao        string  `json:"situacao"`
	SituacaoDetalhe *string `json:"situacao_detalhe"`
	ValorCentavos   int64   `json:"valor_centavos"`
	Parcelas        *int    `json:"parcelas"`
	Pix             *struct {
		CopiaECola string `json:"copia_cola"`
	} `json:"pix"`
}

// pedidoPronto cria um pedido na forma pedida, sem login, e devolve o pedido e o link de
// acompanhamento, como a página do pedido recebe.
func pedidoPronto(t *testing.T, l *loja, n *navegador, forma string, cupom string) (pedidoRecebido, string) {
	t.Helper()
	opcao, _ := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": opcao, "material": "pla", "paleta": "deep", "quantidade": 2}
	c := novoCheckout(n, "38400000", item)
	c.corpo["forma_pagamento"] = forma
	if cupom != "" {
		c.corpo["cupom"] = cupom
	}
	r := c.finalizar(uuid.NewString())
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	p := dado[pedidoRecebido](t, r)
	return p, "?token=" + p.TokenAcompanhamento
}

func (n *navegador) pagar(pedidoID, link string, corpo gin.H) resposta {
	n.loja.t.Helper()
	n.extras = map[string]string{"Idempotency-Key": uuid.NewString()}
	defer func() { n.extras = nil }()
	return n.pedir(http.MethodPost, "/api/v1/pedidos/"+pedidoID+"/pagamento"+link, corpo)
}

// avisar manda o aviso do gateway como o Mercado Pago manda: assinado, com o id na consulta.
func (l *loja) avisar(tipo, recursoID, eventoID string, assinatura string) int {
	l.t.Helper()
	corpo := fmt.Sprintf(`{"id":%q,"type":%q,"action":"order.processed","data":{"id":%q}}`, eventoID, tipo, recursoID)
	requisicao := l.navegador().requisicao(http.MethodPost, "/api/v1/webhooks/pagamentos?data.id="+recursoID+"&type="+tipo,
		strings.NewReader(corpo), "application/json")
	requisicao.Header.Set("x-signature", assinatura)
	gravador, _ := pedir(l.t, l.roteador, requisicao)
	return gravador.Code
}

func (l *loja) statusDoPedido(id string) string {
	l.t.Helper()
	var status string
	require.NoError(l.t, l.consultar(`SELECT status FROM pedido WHERE id = $1`, id).Scan(&status))
	return status
}

func (l *loja) situacaoDoCupom(pedidoID string) string {
	l.t.Helper()
	var situacao string
	require.NoError(l.t, l.consultar(`SELECT situacao FROM cupom_uso WHERE pedido_id = $1`, pedidoID).Scan(&situacao))
	return situacao
}

func (l *loja) orderDoPedido(pedidoID string) string {
	l.t.Helper()
	var order string
	require.NoError(l.t, l.consultar(`SELECT gateway_order_id FROM pagamento WHERE pedido_id = $1 ORDER BY criado_em DESC LIMIT 1`, pedidoID).Scan(&order))
	return order
}

// pagarEConfirmar cobra o pedido e manda o aviso de aprovado, como o gateway faz.
func pagarEConfirmar(t *testing.T, l *loja, n *navegador, p pedidoRecebido, link string) {
	t.Helper()
	corpo := gin.H{}
	if p.FormaPagamento == "CARTAO" {
		corpo = gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 1}
	}
	r := n.pagar(p.ID, link, corpo)
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	order := l.orderDoPedido(p.ID)
	l.gateway.mudar(order, domain.PagamentoAprovado)
	require.Equal(t, http.StatusOK, l.avisar("order", order, uuid.NewString(), assinaturaDeTeste))
	require.Equal(t, "NA_FILA", l.statusDoPedido(p.ID))
}

// ---------- Testes ----------

// RN-080 a RN-082 e RN-086: o Pix mostra o QR com o total já com o desconto; outro clique
// devolve o mesmo Pix; o pedido só muda com o aviso assinado, que confirma o cupom, põe na fila,
// avisa por e-mail e grava a taxa; o aviso repetido não faz nada de novo.
func TestPagamentoPix(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	p, link := pedidoPronto(t, l, n, "PIX", "")

	r := n.pagar(p.ID, link, gin.H{})
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	pix := dado[pagamentoRecebido](t, r)
	assert.Equal(t, "PENDENTE", pix.Situacao)
	assert.Equal(t, p.TotalCentavos, pix.ValorCentavos, "o Pix cobra o total com os 3%")
	require.NotNil(t, pix.Pix)
	assert.NotEmpty(t, pix.Pix.CopiaECola)

	outro := dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{}))
	assert.Equal(t, pix.ID, outro.ID, "o Pix pendente volta igual")

	// Sem o link nem a sessão, o pedido não existe para quem pede.
	assert.Equal(t, http.StatusNotFound, l.navegador().pagar(p.ID, "", gin.H{}).status)
	// Parcela no Pix é recusada.
	assert.Equal(t, "ERR_PARCELAS_INVALIDAS", n.pagar(p.ID, link, gin.H{"parcelas": 2}).codigo())

	// RN-081: sem a assinatura, o aviso é recusado e nada muda.
	order := l.orderDoPedido(p.ID)
	l.gateway.mudar(order, domain.PagamentoAprovado)
	assert.Equal(t, http.StatusUnauthorized, l.avisar("order", order, "evt-1", "falsa"))
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", l.statusDoPedido(p.ID))

	require.Equal(t, http.StatusOK, l.avisar("order", order, "evt-1", assinaturaDeTeste))
	assert.Equal(t, "NA_FILA", l.statusDoPedido(p.ID))
	var pagoEm *time.Time
	var taxa, liquido *int64
	require.NoError(t, l.consultar(`SELECT pago_em FROM pedido WHERE id = $1`, p.ID).Scan(&pagoEm))
	require.NoError(t, l.consultar(`SELECT taxa_centavos, liquido_centavos FROM pagamento WHERE id = $1`, pix.ID).Scan(&taxa, &liquido))
	assert.NotNil(t, pagoEm)
	require.NotNil(t, taxa)
	assert.Equal(t, p.TotalCentavos*498/10000, *taxa, "a taxa real fica gravada para o financeiro")
	assert.Equal(t, p.TotalCentavos-*taxa, *liquido)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PAGAMENTO_APROVADO"))

	// O mesmo aviso de novo: nada muda, nenhum e-mail a mais.
	require.Equal(t, http.StatusOK, l.avisar("order", order, "evt-1", assinaturaDeTeste))
	require.Equal(t, http.StatusOK, l.avisar("order", order, "evt-2", assinaturaDeTeste))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PAGAMENTO_APROVADO"))

	// A página do pedido vê a mudança e não oferece mais o QR.
	situacao := n.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID+"/pagamento"+link, nil)
	var s struct {
		Status    string            `json:"status"`
		Pagamento pagamentoRecebido `json:"pagamento"`
	}
	require.NoError(t, json.Unmarshal(situacao.Data, &s))
	assert.Equal(t, "NA_FILA", s.Status)
	assert.Equal(t, "APROVADO", s.Pagamento.Situacao)
	assert.Nil(t, s.Pagamento.Pix)

	// Pago, não se cobra de novo.
	assert.Equal(t, "ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO", n.pagar(p.ID, link, gin.H{}).codigo())
}

// RN-082 e RN-085: o cartão recusado pode ser tentado de novo; aprovado na hora, o pedido ainda
// espera o aviso (RN-081); parcelas fora de 1 a 5 e token recusado têm erro próprio; o cartão não
// tem desconto do Pix.
func TestPagamentoNoCartao(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	p, link := pedidoPronto(t, l, n, "CARTAO", "")
	assert.Zero(t, p.DescontoPagamentoCentavos, "no cartão não há desconto")
	assert.WithinDuration(t, time.Now().Add(time.Hour), p.PagamentoExpiraEm, time.Minute, "o cartão tem 1 hora")

	assert.Equal(t, "ERR_PARCELAS_INVALIDAS", n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 6}).codigo())
	assert.Equal(t, "ERR_VALIDACAO", n.pagar(p.ID, link, gin.H{}).codigo(), "no cartão, falta o cartão")
	assert.Equal(t, "ERR_CARTAO_INVALIDO", n.pagar(p.ID, link, gin.H{"token_cartao": "usado", "meio": "master", "parcelas": 1}).codigo())

	l.gateway.recusar = "insufficient_amount"
	recusado := dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 1}))
	assert.Equal(t, "RECUSADO", recusado.Situacao)
	require.NotNil(t, recusado.SituacaoDetalhe)
	assert.Equal(t, "insufficient_amount", *recusado.SituacaoDetalhe)

	aprovado := dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 5}))
	assert.Equal(t, "APROVADO", aprovado.Situacao)
	require.NotNil(t, aprovado.Parcelas)
	assert.Equal(t, 5, *aprovado.Parcelas)
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", l.statusDoPedido(p.ID), "só o aviso muda o pedido")

	require.Equal(t, http.StatusOK, l.avisar("order", l.orderDoPedido(p.ID), uuid.NewString(), assinaturaDeTeste))
	assert.Equal(t, "NA_FILA", l.statusDoPedido(p.ID))
}

// RN-082 e RN-069: o pedido vencido é cancelado pelo worker, o cupom volta e o cliente é
// avisado; o Pix pago depois disso é devolvido sozinho.
func TestPedidoVencidoEPixPagoDepois(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	admin := l.cadastrar("Carla Mendes", "carla@exemplo.com", senhaBoa)
	l.executar(`UPDATE usuario SET papel = 'ADMIN' WHERE email = 'carla@exemplo.com'`)
	admin.criarCupom(cupom("DEZ", func(c gin.H) { c["percentual"] = "10" }))

	p, link := pedidoPronto(t, l, n, "PIX", "DEZ")
	require.Equal(t, http.StatusCreated, n.pagar(p.ID, link, gin.H{}).status)
	order := l.orderDoPedido(p.ID)
	assert.Equal(t, "RESERVADO", l.situacaoDoCupom(p.ID))

	l.executar(`UPDATE pedido SET pagamento_expira_em = now() - interval '1 second' WHERE id = $1`, p.ID)
	cancelados, err := l.pagamentos.ExpirarVencidos(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 1, cancelados)
	assert.Equal(t, "CANCELADO", l.statusDoPedido(p.ID))
	assert.Equal(t, "LIBERADO", l.situacaoDoCupom(p.ID), "o cupom volta a valer")
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PAGAMENTO_EXPIRADO"))
	var situacao string
	require.NoError(t, l.consultar(`SELECT situacao FROM pagamento WHERE pedido_id = $1`, p.ID).Scan(&situacao))
	assert.Equal(t, "EXPIRADO", situacao)
	assert.Equal(t, "ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO", n.pagar(p.ID, link, gin.H{}).codigo())

	// O cliente pagou o Pix no último segundo: o dinheiro volta sozinho, e o pedido segue cancelado.
	l.gateway.mudar(order, domain.PagamentoAprovado)
	require.Equal(t, http.StatusOK, l.avisar("order", order, uuid.NewString(), assinaturaDeTeste))
	assert.Equal(t, "CANCELADO", l.statusDoPedido(p.ID))
	require.NoError(t, l.consultar(`SELECT situacao FROM pagamento WHERE pedido_id = $1`, p.ID).Scan(&situacao))
	assert.Equal(t, "ESTORNADO", situacao)
	var origem string
	require.NoError(t, l.consultar(`SELECT e.origem FROM estorno e JOIN pagamento g ON g.id = e.pagamento_id WHERE g.pedido_id = $1`, p.ID).Scan(&origem))
	assert.Equal(t, "SISTEMA", origem)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "ESTORNO_FEITO"))
}

// RN-087 e RN-088: o cliente cancela até a fila; pago, o estorno total é automático e o cupom
// volta; a partir da impressão, não.
func TestCancelamentoPeloCliente(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	admin := l.cadastrar("Carla Mendes", "carla@exemplo.com", senhaBoa)
	l.executar(`UPDATE usuario SET papel = 'ADMIN' WHERE email = 'carla@exemplo.com'`)
	admin.criarCupom(cupom("DEZ", func(c gin.H) { c["percentual"] = "10" }))

	p, link := pedidoPronto(t, l, n, "CARTAO", "DEZ")
	pagarEConfirmar(t, l, n, p, link)
	assert.Equal(t, "CONFIRMADO", l.situacaoDoCupom(p.ID))

	r := n.pedir(http.MethodPost, "/api/v1/pedidos/"+p.ID+"/cancelamento"+link, gin.H{"motivo": "Comprei a cor errada"})
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	assert.Equal(t, "CANCELADO", l.statusDoPedido(p.ID))
	assert.Equal(t, "LIBERADO", l.situacaoDoCupom(p.ID), "cancelado, o cupom volta (RN-088)")
	require.Len(t, l.gateway.estornos, 1)
	assert.Nil(t, l.gateway.estornos[0].Valor, "estorno total, frete inclusive")
	var valor int64
	var incluiFrete bool
	require.NoError(t, l.consultar(`SELECT e.valor_centavos, e.inclui_frete FROM estorno e JOIN pagamento g ON g.id = e.pagamento_id WHERE g.pedido_id = $1`, p.ID).Scan(&valor, &incluiFrete))
	assert.Equal(t, p.TotalCentavos, valor)
	assert.True(t, incluiFrete)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PEDIDO_CANCELADO"))

	// A partir da impressão, só pelo suporte.
	outro, outroLink := pedidoPronto(t, l, l.navegador(), "PIX", "")
	pagarEConfirmar(t, l, n, outro, outroLink)
	l.executar(`UPDATE pedido SET status = 'IMPRIMINDO' WHERE id = $1`, outro.ID)
	assert.Equal(t, "ERR_CANCELAMENTO_NAO_PERMITIDO", n.pedir(http.MethodPost, "/api/v1/pedidos/"+outro.ID+"/cancelamento"+outroLink, gin.H{}).codigo())

	// Sem pagamento ainda: cancela sem estorno.
	terceiro, terceiroLink := pedidoPronto(t, l, l.navegador(), "PIX", "")
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/pedidos/"+terceiro.ID+"/cancelamento"+terceiroLink, gin.H{}).status)
	assert.Len(t, l.gateway.estornos, 1, "nenhum estorno a mais")
}

// RN-083: o admin estorna parte, nunca mais que o pago; o recusado pelo gateway fica como falho;
// o manual registra o que foi devolvido por fora; tudo na trilha.
func TestEstornoPeloAdmin(t *testing.T) {
	l, admin := novoAdmin(t)
	l.executar(`UPDATE pedido_contador SET ultimo = 0`)
	n := l.navegador()
	p, link := pedidoPronto(t, l, n, "PIX", "")

	estornar := func(caminho string, corpo gin.H) resposta {
		admin.extras = map[string]string{"Idempotency-Key": uuid.NewString()}
		defer func() { admin.extras = nil }()
		return admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+p.ID+caminho, corpo)
	}
	assert.Equal(t, "ERR_SEM_PAGAMENTO_APROVADO", estornar("/estornos", gin.H{"valor_centavos": 100, "motivo": "Teste"}).codigo())

	pagarEConfirmar(t, l, n, p, link)
	r := estornar("/estornos", gin.H{"valor_centavos": 1000, "motivo": "Peça com risco na borda"})
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	var feito struct {
		Situacao              string `json:"situacao"`
		TaxaDevolvidaCentavos *int64 `json:"taxa_devolvida_centavos"`
	}
	require.NoError(t, json.Unmarshal(r.Data, &feito))
	assert.Equal(t, "CONCLUIDO", feito.Situacao)
	require.NotNil(t, feito.TaxaDevolvidaCentavos)
	assert.Equal(t, int64(1000)*(p.TotalCentavos*498/10000)/p.TotalCentavos, *feito.TaxaDevolvidaCentavos)

	acima := estornar("/estornos", gin.H{"valor_centavos": p.TotalCentavos, "motivo": "De novo"})
	assert.Equal(t, "ERR_ESTORNO_ACIMA_DO_PAGO", acima.codigo())
	assert.Contains(t, acima.Message, domain.Reais(p.TotalCentavos-1000))

	l.gateway.estornoFalha = true
	falho := estornar("/estornos", gin.H{"valor_centavos": 500, "motivo": "Atraso na entrega"})
	require.Equal(t, http.StatusCreated, falho.status)
	require.NoError(t, json.Unmarshal(falho.Data, &feito))
	assert.Equal(t, "FALHOU", feito.Situacao)

	manual := estornar("/estornos/manual", gin.H{"valor_centavos": 500, "motivo": "Atraso na entrega", "comprovante": "Pix enviado pelo banco em 22/11"})
	require.Equal(t, http.StatusCreated, manual.status, "%s %s", manual.codigo(), manual.Message)

	resumo := admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID+"/pagamentos", nil)
	var rs struct {
		Pagamentos []struct {
			Situacao     string `json:"situacao"`
			TaxaCentavos *int64 `json:"taxa_centavos"`
		} `json:"pagamentos"`
		Estornos                []struct{ Situacao string } `json:"estornos"`
		ValorEstornavelCentavos int64                       `json:"valor_estornavel_centavos"`
		SugestaoPorItem         []struct {
			ValorPagoCentavos int64 `json:"valor_pago_centavos"`
		} `json:"sugestao_por_item"`
	}
	require.NoError(t, json.Unmarshal(resumo.Data, &rs))
	require.Len(t, rs.Pagamentos, 1)
	assert.Equal(t, "ESTORNADO_PARCIAL", rs.Pagamentos[0].Situacao)
	assert.NotNil(t, rs.Pagamentos[0].TaxaCentavos)
	assert.Len(t, rs.Estornos, 3)
	assert.Equal(t, p.TotalCentavos-1500, rs.ValorEstornavelCentavos, "o falho não conta")
	require.Len(t, rs.SugestaoPorItem, 1)
	assert.Equal(t, p.TotalCentavos-p.FreteCentavos, rs.SugestaoPorItem[0].ValorPagoCentavos, "o item, sem o frete e já com o Pix")
	assert.Equal(t, 3, l.eventos("pedido", p.ID, "ESTORNAR"))

	// Quem não é admin não vê nem estorna.
	assert.Equal(t, http.StatusUnauthorized, n.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID+"/pagamentos", nil).status)
}

// RN-081, rede de segurança: sem o aviso do gateway, a cobrança aprovada é conferida pelo worker
// depois de 2 minutos e o pedido vai para a fila, com o e-mail e o cupom, como faria o aviso.
func TestRedeDeSegurancaConfirmaSemAviso(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	p, link := pedidoPronto(t, l, n, "CARTAO", "")
	aprovado := dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 1}))
	require.Equal(t, "APROVADO", aprovado.Situacao)

	// Antes dos 2 minutos, nada é consultado.
	_, err := l.pagamentos.ConferirSemAviso(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", l.statusDoPedido(p.ID))

	l.executar(`UPDATE pagamento SET atualizado_em = now() - interval '3 minutes' WHERE id = $1`, aprovado.ID)
	conferidas, err := l.pagamentos.ConferirSemAviso(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 1, conferidas)
	assert.Equal(t, "NA_FILA", l.statusDoPedido(p.ID))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PAGAMENTO_APROVADO"))

	// O aviso atrasado que chegar depois não faz nada de novo.
	require.Equal(t, http.StatusOK, l.avisar("order", l.orderDoPedido(p.ID), uuid.NewString(), assinaturaDeTeste))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PAGAMENTO_APROVADO"))
}

// RN-081 e RN-082: o pedido vencido com o cartão aprovado e sem aviso não é cancelado; a conferência
// antes de cancelar o leva para a fila. Com o gateway fora do ar, ele fica para a próxima rodada.
func TestPedidoVencidoComCartaoAprovado(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	p, link := pedidoPronto(t, l, n, "CARTAO", "")
	require.Equal(t, "APROVADO", dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 1})).Situacao)
	l.executar(`UPDATE pedido SET pagamento_expira_em = now() - interval '1 second' WHERE id = $1`, p.ID)

	l.gateway.foraDoAr = true
	cancelados, err := l.pagamentos.ExpirarVencidos(context.Background())
	require.NoError(t, err)
	assert.Zero(t, cancelados)
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", l.statusDoPedido(p.ID), "sem conferir, não cancela")

	l.gateway.foraDoAr = false
	cancelados, err = l.pagamentos.ExpirarVencidos(context.Background())
	require.NoError(t, err)
	assert.Zero(t, cancelados)
	assert.Equal(t, "NA_FILA", l.statusDoPedido(p.ID))
}

// RN-082: o cartão aprovado num pedido já cancelado (o aviso nunca chegou, como no pedido #0011 do
// sandbox) é devolvido pela rede de segurança, sem esperar o aviso.
func TestRedeDeSegurancaDevolvePagoEmPedidoCancelado(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	p, link := pedidoPronto(t, l, n, "CARTAO", "")
	aprovado := dado[pagamentoRecebido](t, n.pagar(p.ID, link, gin.H{"token_cartao": "tok", "meio": "master", "parcelas": 1}))
	l.executar(`UPDATE pedido SET status = 'CANCELADO' WHERE id = $1`, p.ID)
	l.executar(`UPDATE pagamento SET atualizado_em = now() - interval '3 minutes' WHERE id = $1`, aprovado.ID)

	_, err := l.pagamentos.ConferirSemAviso(context.Background())
	require.NoError(t, err)
	var situacao, origem string
	require.NoError(t, l.consultar(`SELECT situacao FROM pagamento WHERE id = $1`, aprovado.ID).Scan(&situacao))
	require.NoError(t, l.consultar(`SELECT origem FROM estorno WHERE pagamento_id = $1`, aprovado.ID).Scan(&origem))
	assert.Equal(t, "ESTORNADO", situacao)
	assert.Equal(t, "SISTEMA", origem)
	assert.Equal(t, "CANCELADO", l.statusDoPedido(p.ID))
	require.Len(t, l.gateway.estornos, 1)
	var devolvida *int64
	require.NoError(t, l.consultar(`SELECT taxa_devolvida_centavos FROM estorno WHERE pagamento_id = $1`, aprovado.ID).Scan(&devolvida))
	require.NotNil(t, devolvida, "a taxa que voltou fica gravada para o financeiro")
	assert.Equal(t, p.TotalCentavos*498/10000, *devolvida)
}
