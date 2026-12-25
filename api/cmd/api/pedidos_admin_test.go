package main

import (
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type listaDePedidosRecebida struct {
	Itens []struct {
		ID              string  `json:"id"`
		NumeroExibido   string  `json:"numero_exibido"`
		Status          string  `json:"status"`
		ClienteNome     string  `json:"cliente_nome"`
		PrimeiroItem    string  `json:"primeiro_item"`
		Atrasado        bool    `json:"atrasado"`
		PrevisaoDeEnvio *string `json:"previsao_de_envio"`
	} `json:"itens"`
	Total     int `json:"total"`
	Contagens struct {
		PorStatus map[string]int `json:"por_status"`
		Atrasados int            `json:"atrasados"`
	} `json:"contagens"`
}

type pedidoDoAdminRecebido struct {
	pedidoRecebido
	ClienteCPF          string   `json:"cliente_cpf"`
	Acoes               []string `json:"acoes"`
	Atrasado            bool     `json:"atrasado"`
	EnvioPrevistoEm     *string  `json:"envio_previsto_em"`
	NovaPrevisaoEnvioEm *string  `json:"nova_previsao_envio_em"`
	Status              string   `json:"status"`
	Impressao           []struct {
		ItemID     string     `json:"item_id"`
		ImpressoEm *time.Time `json:"impresso_em"`
	} `json:"impressao"`
	PecasPorImprimir int  `json:"pecas_por_imprimir"`
	ImpressaoAberta  bool `json:"impressao_aberta"`
	Contestacoes     []struct {
		ContestacaoID string `json:"contestacao_id"`
	} `json:"contestacoes"`
}

// imprimirTudo marca como impressos todos os itens do pedido, como o admin faz na fila de impressão
// (RN-179). A primeira peça leva o pedido a IMPRIMINDO.
func imprimirTudo(t *testing.T, admin *navegador, pedidoID string) pedidoDoAdminRecebido {
	t.Helper()
	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+pedidoID, nil))
	for _, i := range d.Impressao {
		r := admin.pedir(http.MethodPut, "/api/v1/admin/pedidos/"+pedidoID+"/itens/"+i.ItemID+"/impressao", nil)
		require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
		d = dado[pedidoDoAdminRecebido](t, r)
	}
	return d
}

// lojaComPedidoPago monta a loja com um admin e um pedido no Pix já pago e na fila.
func lojaComPedidoPago(t *testing.T) (*loja, *navegador, *navegador, pedidoRecebido, string) {
	t.Helper()
	l, admin := novoAdmin(t)
	l.executar(`UPDATE pedido_contador SET ultimo = 0`)
	n := l.navegador()
	p, link := pedidoPronto(t, l, n, "PIX", "")
	pagarEConfirmar(t, l, n, p, link)
	return l, admin, n, p, link
}

// RN-077: a lista do admin filtra por status, busca e atraso, com as contagens; o detalhe traz o
// CPF e as ações possíveis; o cliente não alcança nada disso.
func TestListaEDetalheDoAdmin(t *testing.T) {
	l, admin, n, p, _ := lojaComPedidoPago(t)
	_, _ = pedidoPronto(t, l, l.navegador(), "CARTAO", "")

	lista := dado[listaDePedidosRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos", nil))
	assert.Equal(t, 2, lista.Total)
	assert.Equal(t, 1, lista.Contagens.PorStatus["NA_FILA"])
	assert.Equal(t, 1, lista.Contagens.PorStatus["AGUARDANDO_PAGAMENTO"])
	assert.Equal(t, "HTTP/1.1 200 OK", lista.Itens[1].PrimeiroItem)
	require.NotNil(t, lista.Itens[1].PrevisaoDeEnvio, "pago tem previsão de envio")

	filtrada := dado[listaDePedidosRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos?status=NA_FILA", nil))
	require.Len(t, filtrada.Itens, 1)
	assert.Equal(t, p.ID, filtrada.Itens[0].ID)
	busca := dado[listaDePedidosRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos?busca=%230001", nil))
	require.Len(t, busca.Itens, 1)
	assert.Equal(t, "#0001", busca.Itens[0].NumeroExibido)

	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID, nil))
	assert.Equal(t, "52998224725", d.ClienteCPF)
	assert.Equal(t, []string{"CANCELADO"}, d.Acoes, "a impressão começa pela primeira peça marcada (RN-179)")
	assert.Equal(t, 2, d.PecasPorImprimir)
	assert.True(t, d.ImpressaoAberta)

	contadores := admin.pedir(http.MethodGet, "/api/v1/admin/contadores", nil)
	var c struct {
		AProduzir int `json:"a_produzir"`
	}
	require.NoError(t, json.Unmarshal(contadores.Data, &c))
	assert.Equal(t, 1, c.AProduzir)

	assert.Equal(t, http.StatusUnauthorized, n.pedir(http.MethodGet, "/api/v1/admin/pedidos", nil).status)
}

// RN-077 e RN-179: a ida à impressão não é manual, é a primeira peça impressa; transição fora das
// ações é recusada; impresso, o pedido não cancela mais.
func TestMudarStatusPeloAdmin(t *testing.T) {
	l, admin, _, p, _ := lojaComPedidoPago(t)
	r := admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "ENVIADO"})
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", r.codigo())
	r = admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "IMPRIMINDO", "observacao": "Lote das 14h"})
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", r.codigo(), "a impressão começa pela peça marcada (RN-179)")

	d := imprimirTudo(t, admin, p.ID)
	assert.Equal(t, "IMPRIMINDO", l.statusDoPedido(p.ID))
	assert.Equal(t, []string{"AGUARDANDO_POSTAGEM"}, d.Acoes, "tudo impresso, a entrega pede a etiqueta (RN-162)")
	assert.Equal(t, 1, l.eventos("pedido", p.ID, "STATUS"))

	// Impresso, não cancela mais (RN-077).
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "CANCELADO"}).codigo())
}

// RN-087 e RN-088 pela loja: o cancelamento do pedido pago devolve tudo, frete inclusive, e o
// e-mail diz que foi a loja, com o motivo.
func TestCancelamentoPeloAdmin(t *testing.T) {
	l, admin, _, p, _ := lojaComPedidoPago(t)
	r := admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "CANCELADO", "observacao": "Filamento da cor acabou"})
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	assert.Equal(t, "CANCELADO", l.statusDoPedido(p.ID))
	require.Len(t, l.gateway.estornos, 1)
	var origem string
	require.NoError(t, l.consultar(`SELECT e.origem FROM estorno e JOIN pagamento g ON g.id = e.pagamento_id WHERE g.pedido_id = $1`, p.ID).Scan(&origem))
	assert.Equal(t, "ADMIN", origem)
	var texto string
	require.NoError(t, l.consultar(`SELECT corpo_texto FROM email_saida WHERE destinatario = 'ana@exemplo.com' AND tipo = 'PEDIDO_CANCELADO'`).Scan(&texto))
	assert.Contains(t, texto, "Precisamos cancelar")
	assert.Contains(t, texto, "Filamento da cor acabou")
	assert.Equal(t, 1, l.eventos("pedido", p.ID, "STATUS"))
}

// RN-077: passou a previsão sem envio, o pedido está atrasado, para o admin e para o cliente; a
// nova previsão tira o atraso, vai para o histórico e por e-mail.
func TestAtrasoENovaPrevisao(t *testing.T) {
	l, admin, n, p, link := lojaComPedidoPago(t)
	l.executar(`UPDATE pedido SET envio_previsto_em = current_date - 2 WHERE id = $1`, p.ID)

	atrasados := dado[listaDePedidosRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos?atrasado=true", nil))
	require.Len(t, atrasados.Itens, 1)
	assert.True(t, atrasados.Itens[0].Atrasado)
	assert.Equal(t, 1, atrasados.Contagens.Atrasados)
	doCliente := dado[pedidoDoAdminRecebido](t, n.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID+link, nil))
	assert.True(t, doCliente.Atrasado, "o cliente vê o atraso (PN-056)")

	ontem := time.Now().AddDate(0, 0, -1).Format(time.DateOnly)
	assert.Equal(t, "ERR_VALIDACAO", admin.pedir(http.MethodPut, "/api/v1/admin/pedidos/"+p.ID+"/previsao", gin.H{"data": ontem}).codigo())

	daquiATres := time.Now().AddDate(0, 0, 3).Format(time.DateOnly)
	r := admin.pedir(http.MethodPut, "/api/v1/admin/pedidos/"+p.ID+"/previsao", gin.H{"data": daquiATres, "motivo": "Troca de bico da impressora"})
	require.Equal(t, http.StatusOK, r.status, "%s %s", r.codigo(), r.Message)
	d := dado[pedidoDoAdminRecebido](t, r)
	assert.False(t, d.Atrasado)
	require.NotNil(t, d.NovaPrevisaoEnvioEm)
	assert.Equal(t, daquiATres, *d.NovaPrevisaoEnvioEm)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PREVISAO_ATUALIZADA"))
	assert.Equal(t, 1, l.eventos("pedido", p.ID, "ALTERAR"))
}
