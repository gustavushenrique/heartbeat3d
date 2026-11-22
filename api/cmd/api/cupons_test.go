package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type cupomRecebido struct {
	ID              string  `json:"id"`
	Codigo          string  `json:"codigo"`
	Percentual      *string `json:"percentual"`
	Ativo           bool    `json:"ativo"`
	UsosReservados  int     `json:"usos_reservados"`
	UsosConfirmados int     `json:"usos_confirmados"`
}

type carrinhoComCupom struct {
	SubtotalCentavos int64 `json:"subtotal_centavos"`
	DescontoCentavos int64 `json:"desconto_centavos"`
	CupomAplicado    *struct {
		Codigo           string `json:"codigo"`
		Automatico       bool   `json:"automatico"`
		DescontoCentavos int64  `json:"desconto_centavos"`
		FreteGratis      bool   `json:"frete_gratis"`
	} `json:"cupom_aplicado"`
	CupomRecusado *struct {
		Codigo   string `json:"codigo"`
		Erro     string `json:"erro"`
		Mensagem string `json:"mensagem"`
	} `json:"cupom_recusado"`
	PrimeiraCompraNoCheckout bool `json:"primeira_compra_no_checkout"`
}

// cupom monta o corpo do cadastro com o padrão de um cupom por código para o pedido todo.
func cupom(codigo string, mudar func(gin.H)) gin.H {
	c := gin.H{
		"codigo": codigo, "descricao": "Cupom de teste", "tipo": "PERCENTUAL", "percentual": "10",
		"aplicacao": "CODIGO", "escopo": "PEDIDO", "valido_de": time.Now().AddDate(0, 0, -1).Format(time.DateOnly), "ativo": true,
	}
	if mudar != nil {
		mudar(c)
	}
	return c
}

func (n *navegador) criarCupom(corpo gin.H) cupomRecebido {
	n.loja.t.Helper()
	r := n.pedir(http.MethodPost, "/api/v1/admin/cupons", corpo)
	require.Equalf(n.loja.t, http.StatusCreated, r.status, "%s %s %s", r.codigo(), r.Message, string(r.Data))
	return dado[cupomRecebido](n.loja.t, r)
}

func (n *navegador) calcularComCupom(item gin.H, extras gin.H) carrinhoComCupom {
	n.loja.t.Helper()
	corpo := gin.H{"itens": []gin.H{item}}
	for k, v := range extras {
		corpo[k] = v
	}
	return dado[carrinhoComCupom](n.loja.t, n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", corpo))
}

// RN-060, RN-065, RN-069: o cadastro no admin, com as travas do código, do automático e do uso.
func TestCadastroDeCupons(t *testing.T) {
	l, admin := novoAdmin(t)
	c := admin.criarCupom(cupom("natal15", func(c gin.H) { c["percentual"] = "15,5" }))
	assert.Equal(t, "NATAL15", c.Codigo, "o código é gravado em maiúsculas")
	assert.Equal(t, "15.50", *c.Percentual, "o percentual volta como decimal em texto")

	r := admin.pedir(http.MethodPost, "/api/v1/admin/cupons", cupom("Natal15", nil))
	assert.Equal(t, "ERR_CODIGO_CUPOM_EM_USO", r.codigo(), "o código não diferencia maiúscula")
	assert.Contains(t, r.campos(t), "codigo")

	r = admin.pedir(http.MethodPost, "/api/v1/admin/cupons", cupom("TODOMUNDO", func(c gin.H) { c["aplicacao"] = "AUTOMATICA" }))
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Contains(t, r.campos(t), "aplicacao", "automático só existe para a primeira compra")

	r = admin.pedir(http.MethodPost, "/api/v1/admin/cupons", cupom("DECORACAO", func(c gin.H) { c["escopo"] = "CATEGORIAS"; c["categorias"] = []string{"nao-existe"} }))
	assert.Contains(t, r.campos(t), "categorias")
	dec := admin.criarCupom(cupom("DECORACAO", func(c gin.H) { c["escopo"] = "CATEGORIAS"; c["categorias"] = []string{"decoracao/porta"} }))

	lista := itens[cupomRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/cupons", nil))
	assert.Len(t, lista, 2)
	assert.Equal(t, http.StatusUnauthorized, l.navegador().pedir(http.MethodGet, "/api/v1/admin/cupons", nil).status, "o cadastro é só do admin")

	// Desativar e excluir o cupom sem uso.
	assert.False(t, dado[cupomRecebido](t, admin.pedir(http.MethodPost, "/api/v1/admin/cupons/"+dec.ID+"/desativar", nil)).Ativo)
	assert.Equal(t, http.StatusOK, admin.pedir(http.MethodDelete, "/api/v1/admin/cupons/"+dec.ID, nil).status)
	assert.Equal(t, "ERR_CUPOM_NAO_ENCONTRADO", admin.pedir(http.MethodGet, "/api/v1/admin/cupons/"+dec.ID, nil).codigo())

	// Com uso confirmado, o valor não muda e o cupom não sai (RN-069).
	l.executar(`INSERT INTO usuario (id, nome, email, papel, status, origem) VALUES ($1, 'Lucas Lima', 'lucas.cupom@exemplo.com', 'CLIENTE', 'ATIVO', 'CHECKOUT')`, uuid.New())
	n := l.navegador()
	porta, _ := n.opcao("http-200-ok", 0)
	co := novoCheckout(n, "38400000", gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1})
	co.corpo["cupom"] = "natal15"
	pedido := dado[pedidoRecebido](t, co.finalizar(uuid.NewString()))
	l.executar(`UPDATE cupom_uso SET situacao = 'CONFIRMADO' WHERE pedido_id = $1`, pedido.ID)

	r = admin.pedir(http.MethodPut, "/api/v1/admin/cupons/"+c.ID, cupom("NATAL15", func(c gin.H) { c["percentual"] = "20" }))
	assert.Equal(t, "ERR_CUPOM_COM_USO", r.codigo())
	assert.Equal(t, http.StatusOK, admin.pedir(http.MethodPut, "/api/v1/admin/cupons/"+c.ID, cupom("NATAL15", func(c gin.H) {
		c["percentual"] = "15.50"
		c["descricao"] = "Só a descrição muda"
	})).status)
	assert.Equal(t, "ERR_CUPOM_COM_USO", admin.pedir(http.MethodDelete, "/api/v1/admin/cupons/"+c.ID, nil).codigo())

	type usosRecebidos struct {
		Itens []struct {
			Situacao     string `json:"situacao"`
			PedidoNumero string `json:"pedido_numero"`
		} `json:"itens"`
		Total int `json:"total"`
	}
	usos := dado[usosRecebidos](t, admin.pedir(http.MethodGet, "/api/v1/admin/cupons/"+c.ID+"/usos", nil))
	require.Equal(t, 1, usos.Total)
	assert.Equal(t, "CONFIRMADO", usos.Itens[0].Situacao)
}

// RN-062, RN-065, RN-066: o carrinho mostra o desconto e o motivo de o código não valer.
func TestCupomNoCarrinho(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	porta, preco := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1}

	admin.criarCupom(cupom("DEZ", nil))
	admin.criarCupom(cupom("GRANDE", func(c gin.H) { c["valor_minimo_centavos"] = preco + 5000 }))
	admin.criarCupom(cupom("ACABOU", func(c gin.H) { c["valido_de"] = "2026-01-01"; c["valido_ate"] = "2026-01-31" }))

	c := n.calcularComCupom(item, gin.H{"cupom": "dez"})
	require.NotNil(t, c.CupomAplicado)
	assert.Equal(t, preco/10, c.DescontoCentavos)

	assert.Equal(t, "NAOEXISTE", n.calcularComCupom(item, gin.H{"cupom": " naoexiste "}).CupomRecusado.Codigo, "o código volta normalizado")
	for codigo, erro := range map[string]string{"NAOEXISTE": "ERR_CUPOM_INVALIDO", "GRANDE": "ERR_CUPOM_VALOR_MINIMO", "ACABOU": "ERR_CUPOM_EXPIRADO"} {
		c = n.calcularComCupom(item, gin.H{"cupom": codigo})
		assert.Nil(t, c.CupomAplicado, codigo)
		require.NotNil(t, c.CupomRecusado, codigo)
		assert.Equal(t, erro, c.CupomRecusado.Erro, codigo)
	}
	assert.Equal(t, "Faltam R$ 50,00 para usar este cupom", n.calcularComCupom(item, gin.H{"cupom": "GRANDE"}).CupomRecusado.Mensagem)
}

// RN-064 e RN-066: primeira compra automática, conferida pela conta ou pelo CPF, e o maior
// desconto vence o código digitado.
func TestPrimeiraCompraAutomatica(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	porta, preco := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1}
	admin.criarCupom(cupom("PRIMEIRA", func(c gin.H) { c["aplicacao"] = "AUTOMATICA"; c["so_primeira_compra"] = true; c["percentual"] = "20" }))
	admin.criarCupom(cupom("CINCO", func(c gin.H) { c["percentual"] = "5" }))

	// Visitante sem CPF: o aviso, sem desconto.
	c := n.calcularComCupom(item, nil)
	assert.Nil(t, c.CupomAplicado)
	assert.True(t, c.PrimeiraCompraNoCheckout)

	// Com o CPF do checkout: aplicado, e ganha do código menor.
	c = n.calcularComCupom(item, gin.H{"cpf": "52998224725", "cupom": "CINCO"})
	require.NotNil(t, c.CupomAplicado)
	assert.Equal(t, "PRIMEIRA", c.CupomAplicado.Codigo)
	assert.True(t, c.CupomAplicado.Automatico)
	assert.Equal(t, preco*20/100, c.DescontoCentavos)
	require.NotNil(t, c.CupomRecusado)
	assert.Equal(t, "ERR_CUPOM_SUPERADO", c.CupomRecusado.Erro)

	// Com pedido pago nesse CPF, não é mais primeira compra.
	co := novoCheckout(n, "38400000", item)
	pedido := dado[pedidoRecebido](t, co.finalizar(uuid.NewString()))
	// RN-086: o desconto do Pix vale sobre o item já com o cupom, e os dois se somam (RN-067).
	comCupom := preco - preco*20/100
	assert.Equal(t, comCupom-comCupom*3/100+2290, pedido.TotalCentavos, "o pedido aplicou a primeira compra")
	l.executar(`UPDATE pedido SET status = 'PAGO' WHERE id = $1`, pedido.ID)
	c = n.calcularComCupom(item, gin.H{"cpf": "52998224725"})
	assert.Nil(t, c.CupomAplicado)
}

// RN-063 e RN-069: "as 3 primeiras" com seis pedidos ao mesmo tempo, cada um de uma pessoa: três
// levam o cupom, e os outros são recusados com o cupom esgotado.
func TestLimiteDoCupomComPedidosSimultaneos(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	porta, _ := n.opcao("http-200-ok", 0)
	admin.criarCupom(cupom("TRES", func(c gin.H) { c["limite_usos_total"] = 3 }))

	cpfs := []string{"52998224725", "11144477735", "39053344705", "15350946056", "71428793860", "87748248800"}
	corpos := make([][]byte, len(cpfs))
	for i, cpf := range cpfs {
		co := novoCheckout(n, "38400000", gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1})
		co.corpo["cupom"] = "TRES"
		co.corpo["cliente"].(gin.H)["cpf"] = cpf
		co.corpo["cliente"].(gin.H)["email"] = fmt.Sprintf("cliente%d@exemplo.com", i)
		corpos[i], _ = json.Marshal(co.corpo)
	}

	status := make([]int, len(cpfs))
	codigos := make([]string, len(cpfs))
	var espera sync.WaitGroup
	for i := range cpfs {
		espera.Add(1)
		go func() {
			defer espera.Done()
			requisicao := httptest.NewRequest(http.MethodPost, "/api/v1/pedidos", bytes.NewReader(corpos[i]))
			requisicao.Header.Set("Content-Type", "application/json")
			requisicao.Header.Set("Idempotency-Key", uuid.NewString())
			requisicao.RemoteAddr = "203.0.113.20:40000"
			gravador := httptest.NewRecorder()
			l.roteador.ServeHTTP(gravador, requisicao)
			var e envelope
			_ = json.Unmarshal(gravador.Body.Bytes(), &e)
			status[i] = gravador.Code
			if e.Error != nil {
				codigos[i] = *e.Error
			}
		}()
	}
	espera.Wait()

	criados, esgotados := 0, 0
	for i := range cpfs {
		switch {
		case status[i] == http.StatusCreated:
			criados++
		case codigos[i] == "ERR_CUPOM_ESGOTADO":
			esgotados++
		}
	}
	assert.Equal(t, 3, criados)
	assert.Equal(t, 3, esgotados)
	var usos int
	require.NoError(t, l.consultar(`SELECT count(*) FROM cupom_uso WHERE situacao = 'RESERVADO'`).Scan(&usos))
	assert.Equal(t, 3, usos)
}

// RN-060: o cupom de frete grátis zera a entrega mais barata; RN-065: o destaque no produto;
// e o código que não vale recusa o pedido, no campo do cupom.
func TestFreteGratisDestaqueERecusaNoPedido(t *testing.T) {
	l, admin := novoAdmin(t)
	n := l.navegador()
	porta, _ := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1}
	admin.criarCupom(cupom("FRETE", func(c gin.H) {
		c["tipo"] = "FRETE_GRATIS"
		delete(c, "percentual")
		c["destacar_no_produto"] = true
		c["texto_destaque"] = "Frete grátis com FRETE"
	}))

	type comDestaque struct {
		CuponsDestaque []struct {
			Codigo string `json:"codigo"`
			Texto  string `json:"texto"`
		} `json:"cupons_destaque"`
	}
	d := dado[comDestaque](t, n.pedir(http.MethodGet, "/api/v1/produtos/http-200-ok", nil))
	require.Len(t, d.CuponsDestaque, 1)
	assert.Equal(t, "FRETE", d.CuponsDestaque[0].Codigo)

	co := novoCheckout(n, "38400000", item)
	co.corpo["cupom"] = "FRETE"
	p := dado[pedidoRecebido](t, co.finalizar(uuid.NewString()))
	assert.Zero(t, p.FreteCentavos, "o PAC, a entrega mais barata, saiu grátis")

	sedex := novoCheckout(n, "38400000", item)
	sedex.corpo["cupom"] = "FRETE"
	sedex.corpo["frete_opcao_id"] = sedex.cotacao.Opcoes[1].ID
	p = dado[pedidoRecebido](t, sedex.finalizar(uuid.NewString()))
	assert.Equal(t, int64(3890), p.FreteCentavos, "o SEDEX continua cobrado")

	invalido := novoCheckout(n, "38400000", item)
	invalido.corpo["cupom"] = "NAOEXISTE"
	r := invalido.finalizar(uuid.NewString())
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_CUPOM_INVALIDO", r.codigo())
	assert.Contains(t, r.campos(t), "cupom")
}
