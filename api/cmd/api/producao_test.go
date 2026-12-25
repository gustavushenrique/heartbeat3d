package main

import (
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/producao"
)

type loteRecebido struct {
	Cores struct {
		Paleta *string `json:"paleta"`
		Rotulo string  `json:"rotulo"`
	} `json:"cores"`
	Acabamento string `json:"acabamento"`
	Material   string `json:"material"`
	Pecas      int    `json:"pecas"`
	Itens      []struct {
		PedidoID           string  `json:"pedido_id"`
		NumeroExibido      string  `json:"numero_exibido"`
		ItemID             string  `json:"item_id"`
		Titulo             string  `json:"titulo"`
		TextoPersonalizado *string `json:"texto_personalizado"`
		Quantidade         int32   `json:"quantidade"`
	} `json:"itens"`
}

type filaRecebida struct {
	Imprimindo []struct {
		Peca   string `json:"peca"`
		Cores  string `json:"cores"`
		Cidade string `json:"cidade"`
	} `json:"imprimindo"`
	PecasNaFila    int `json:"pecas_na_fila"`
	PrazoAtualDias int `json:"prazo_atual_dias"`
	PrazoBaseDias  int `json:"prazo_base_dias"`
}

// pedidoPagoComItens faz e paga um pedido com os itens dados, no navegador de um cliente novo.
func pedidoPagoComItens(t *testing.T, l *loja, itens ...gin.H) pedidoRecebido {
	t.Helper()
	n := l.navegador()
	c := novoCheckout(n, "38400000", itens...)
	// RN-165: com texto personalizado, o pedido só sai com a conferência.
	c.corpo["texto_conferido"] = true
	r := c.finalizar(uuid.NewString())
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	p := dado[pedidoRecebido](t, r)
	pagarEConfirmar(t, l, n, p, "?token="+p.TokenAcompanhamento)
	return p
}

func impressao(admin *navegador, metodo, pedidoID, itemID string) resposta {
	return admin.pedir(metodo, "/api/v1/admin/pedidos/"+pedidoID+"/itens/"+itemID+"/impressao", nil)
}

// RN-090 e RN-179: os itens não impressos formam os lotes, do pagamento mais antigo; a primeira peça
// impressa leva o pedido a IMPRIMINDO; com peça faltando não há etiqueta; desmarcar só sem etiqueta.
func TestLotesEAndamentoDaImpressao(t *testing.T) {
	l, admin, _, primeiro, _ := lojaComPedidoPago(t)
	segundo := pedidoPagoComItens(t, l, l.itemDaPorta(l.navegador(), 1, "Casa da Marina"), l.itemDaPorta(l.navegador(), 3, "Casa do Rafael"))

	lotes := dado[[]loteRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/producao/lotes", nil))
	require.Len(t, lotes, 1, "mesmas cores, acabamento e material: uma placa só")
	assert.Equal(t, "PLA", lotes[0].Material)
	assert.Equal(t, 6, lotes[0].Pecas, "2 do primeiro pedido + 1 + 3 do segundo")
	require.Len(t, lotes[0].Itens, 3)
	assert.Equal(t, primeiro.ID, lotes[0].Itens[0].PedidoID, "o pagamento mais antigo vem primeiro")
	assert.Equal(t, "#0001", lotes[0].Itens[0].NumeroExibido)

	// A primeira peça do segundo pedido leva ele a IMPRIMINDO, com histórico e trilha.
	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+segundo.ID, nil))
	require.Len(t, d.Impressao, 2)
	r := impressao(admin, http.MethodPut, segundo.ID, d.Impressao[0].ItemID)
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	d = dado[pedidoDoAdminRecebido](t, r)
	assert.Equal(t, "IMPRIMINDO", l.statusDoPedido(segundo.ID))
	assert.Equal(t, 3, d.PecasPorImprimir)
	assert.Empty(t, d.Acoes, "com peça por imprimir, nada de etiqueta (RN-179)")
	assert.Equal(t, 1, l.eventos("pedido", segundo.ID, "STATUS"))
	assert.Equal(t, 1, l.eventos("pedido_item", d.Impressao[0].ItemID, "ALTERAR"))
	// Marcar de novo não muda nada.
	require.Equal(t, http.StatusOK, impressao(admin, http.MethodPut, segundo.ID, d.Impressao[0].ItemID).status)
	assert.Equal(t, 1, l.eventos("pedido_item", d.Impressao[0].ItemID, "ALTERAR"))

	lotes = dado[[]loteRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/producao/lotes", nil))
	require.Len(t, lotes, 1)
	assert.Equal(t, 5, lotes[0].Pecas, "o item impresso sai do lote")

	caixa := configurarEnvio(t, admin)
	etiqueta := gin.H{"embalagem_id": caixa, "peso_conteudo_g": 400}
	assert.Equal(t, "ERR_PECAS_POR_IMPRIMIR", admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+segundo.ID+"/etiqueta", etiqueta).codigo())

	// Desmarcar volta a peça, mas o pedido segue em IMPRIMINDO: a impressão já começou.
	r = impressao(admin, http.MethodDelete, segundo.ID, d.Impressao[0].ItemID)
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	assert.Equal(t, 4, dado[pedidoDoAdminRecebido](t, r).PecasPorImprimir)
	assert.Equal(t, "IMPRIMINDO", l.statusDoPedido(segundo.ID))

	// Tudo impresso, a etiqueta sai; com ela começada, desmarcar é recusado.
	d = imprimirTudo(t, admin, segundo.ID)
	assert.Equal(t, []string{"AGUARDANDO_POSTAGEM"}, d.Acoes)
	require.Equal(t, http.StatusOK, admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+segundo.ID+"/etiqueta", etiqueta).status)
	assert.Equal(t, "ERR_IMPRESSAO_FECHADA", impressao(admin, http.MethodDelete, segundo.ID, d.Impressao[0].ItemID).codigo())
	assert.Equal(t, "ERR_IMPRESSAO_FECHADA", impressao(admin, http.MethodPut, segundo.ID, d.Impressao[0].ItemID).codigo())

	// Item de outro pedido não é encontrado; pedido sem pagamento não imprime.
	assert.Equal(t, "ERR_ITEM_NAO_ENCONTRADO", impressao(admin, http.MethodPut, primeiro.ID, d.Impressao[0].ItemID).codigo())
	aguardando, _ := pedidoPronto(t, l, l.navegador(), "PIX", "")
	assert.Equal(t, "ERR_IMPRESSAO_FECHADA", impressao(admin, http.MethodPut, aguardando.ID, aguardando.Itens[0].ID).codigo())
	// O cliente não alcança nada disso.
	assert.Equal(t, http.StatusUnauthorized, l.navegador().pedir(http.MethodGet, "/api/v1/admin/producao/lotes", nil).status)
}

// RN-179: a retirada também espera todas as peças impressas.
func TestRetiradaEsperaTudoImpresso(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	c := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, "Casa da Carla"), l.itemDaPorta(n, 1, "Casa do Bruno"))
	c.corpo["frete_opcao_id"] = domain.IDRetirada
	c.corpo["texto_conferido"] = true
	delete(c.corpo, "entrega")
	r := c.finalizar(uuid.NewString())
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	p := dado[pedidoRecebido](t, r)
	pagarEConfirmar(t, l, n, p, "?token="+p.TokenAcompanhamento)

	require.Equal(t, http.StatusOK, impressao(admin, http.MethodPut, p.ID, p.Itens[0].ID).status)
	assert.Equal(t, "ERR_PECAS_POR_IMPRIMIR", admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "AGUARDANDO_RETIRADA"}).codigo())
	require.Equal(t, http.StatusOK, impressao(admin, http.MethodPut, p.ID, p.Itens[1].ID).status)
	assert.True(t, admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "AGUARDANDO_RETIRADA"}).Success)
}

// RN-091: a capacidade e o prazo base começam em 6 e 3, são conferidos e mudam o prazo da fila.
func TestConfiguracaoDeProducao(t *testing.T) {
	l, admin := novoAdmin(t)
	cfg := dado[struct {
		PecasPorDia   int `json:"pecas_por_dia"`
		PrazoBaseDias int `json:"prazo_base_dias"`
	}](t, admin.pedir(http.MethodGet, "/api/v1/admin/configuracao/producao", nil))
	assert.Equal(t, 6, cfg.PecasPorDia)
	assert.Equal(t, 3, cfg.PrazoBaseDias)

	r := admin.pedir(http.MethodPut, "/api/v1/admin/configuracao/producao", gin.H{"pecas_por_dia": 0, "prazo_base_dias": 3})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	r = admin.pedir(http.MethodPut, "/api/v1/admin/configuracao/producao", gin.H{"pecas_por_dia": 10, "prazo_base_dias": 5})
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	assert.Equal(t, 1, l.eventos("configuracao_loja", uuid.Nil.String(), "ALTERAR"))

	fila := dado[filaRecebida](t, l.navegador().pedir(http.MethodGet, "/api/v1/fila", nil))
	assert.Equal(t, 5, fila.PrazoBaseDias)
	assert.Equal(t, 5, fila.PrazoAtualDias, "fila vazia: o prazo base")
	assert.Equal(t, http.StatusUnauthorized, l.navegador().pedir(http.MethodPut, "/api/v1/admin/configuracao/producao", gin.H{"pecas_por_dia": 1, "prazo_base_dias": 1}).status)
}

// RN-091 e RN-092: a fila pública conta as peças por imprimir, lista o que está na impressora com o
// tipo, as cores e a cidade, sem dado pessoal, e fica guardada por um minuto.
func TestFilaPublica(t *testing.T) {
	l, admin, _, p, _ := lojaComPedidoPago(t)
	pedidoPagoComItens(t, l, l.itemDaPorta(l.navegador(), 5, ""))

	r := l.navegador().pedir(http.MethodGet, "/api/v1/fila", nil)
	require.Equal(t, http.StatusOK, r.status)
	assert.Equal(t, "public, max-age=60", r.cabecalho.Get("Cache-Control"))
	fila := dado[filaRecebida](t, r)
	assert.Equal(t, 7, fila.PecasNaFila, "2 + 5")
	assert.Equal(t, 5, fila.PrazoAtualDias, "3 de base + 7 peças em 6 por dia")
	assert.Empty(t, fila.Imprimindo)

	imprimirTudo(t, admin, p.ID)
	r = l.navegador().pedir(http.MethodGet, "/api/v1/fila", nil)
	fila = dado[filaRecebida](t, r)
	require.Len(t, fila.Imprimindo, 1, "a marcação nesta instância descarta a fila guardada")
	assert.Equal(t, "Uberlândia/MG", fila.Imprimindo[0].Cidade)
	assert.Equal(t, "Deep Blue", fila.Imprimindo[0].Cores)
	assert.NotEmpty(t, fila.Imprimindo[0].Peca)
	assert.Equal(t, 5, fila.PecasNaFila)
	corpo := string(r.Data)
	for _, pessoal := range []string{"Ana", "ana@exemplo.com", "Rua dos Testes", "52998224725"} {
		assert.NotContains(t, corpo, pessoal, "a fila não traz dado pessoal (RN-092)")
	}

	// Mudança feita por fora (outra instância) só aparece depois do minuto.
	l.executar(`UPDATE configuracao_loja SET prazo_base_dias = 10`)
	assert.Equal(t, 4, dado[filaRecebida](t, l.navegador().pedir(http.MethodGet, "/api/v1/fila", nil)).PrazoAtualDias)
	l.relogio.Adiantar(producao.ValidadeDaFila + time.Second)
	assert.Equal(t, 11, dado[filaRecebida](t, l.navegador().pedir(http.MethodGet, "/api/v1/fila", nil)).PrazoAtualDias)
}

// RN-089: a contestação do cartão fica registrada no pedido uma vez só, mesmo com o aviso repetido.
func TestContestacaoNoPedido(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	p, link := pedidoPronto(t, l, n, "CARTAO", "")
	pagarEConfirmar(t, l, n, p, link)
	order := l.orderDoPedido(p.ID)

	require.Equal(t, http.StatusOK, l.avisar("chargebacks", order, uuid.NewString(), assinaturaDeTeste))
	require.Equal(t, http.StatusOK, l.avisar("chargebacks", order, uuid.NewString(), assinaturaDeTeste))

	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID, nil))
	require.Len(t, d.Contestacoes, 1)
	assert.Equal(t, order, d.Contestacoes[0].ContestacaoID)
	var historico int
	require.NoError(t, l.consultar(`SELECT count(*) FROM pedido_historico WHERE pedido_id = $1 AND observacao LIKE 'Contestação%'`, p.ID).Scan(&historico))
	assert.Equal(t, 1, historico)
	// O cliente não vê a contestação.
	assert.NotContains(t, string(n.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID+link, nil).Data), "contestacoes")
}
