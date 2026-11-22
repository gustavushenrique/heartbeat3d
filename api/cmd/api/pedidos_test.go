package main

import (
	"bytes"
	"encoding/json"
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

type pedidoRecebido struct {
	ID            string `json:"id"`
	Numero        int64  `json:"numero"`
	NumeroExibido string `json:"numero_exibido"`
	Status        string `json:"status"`
	Cliente       struct {
		Nome  string `json:"nome"`
		Email string `json:"email"`
	} `json:"cliente"`
	Entrega *struct {
		CEP          string `json:"cep"`
		Destinatario string `json:"destinatario"`
	} `json:"entrega"`
	Frete struct {
		ID            string `json:"id"`
		Servico       string `json:"servico"`
		ValorCentavos int64  `json:"valor_centavos"`
		Gratis        bool   `json:"gratis"`
	} `json:"frete"`
	SubtotalCentavos          int64     `json:"subtotal_centavos"`
	DescontoPagamentoCentavos int64     `json:"desconto_pagamento_centavos"`
	FreteCentavos             int64     `json:"frete_centavos"`
	EmbrulhoCentavos          int64     `json:"embrulho_centavos"`
	TotalCentavos             int64     `json:"total_centavos"`
	FormaPagamento            string    `json:"forma_pagamento"`
	PagamentoExpiraEm         time.Time `json:"pagamento_expira_em"`
	PodeCancelar              bool      `json:"pode_cancelar"`
	Parcelas                  struct {
		Maximo      int `json:"maximo"`
		SemJurosAte int `json:"sem_juros_ate"`
	} `json:"parcelas"`
	TextoCorrigivel bool `json:"texto_corrigivel"`
	Itens           []struct {
		ID                    string  `json:"id"`
		Tipo                  string  `json:"tipo"`
		Titulo                string  `json:"titulo"`
		TextoPersonalizado    *string `json:"texto_personalizado"`
		PrecoUnitarioCentavos int64   `json:"preco_unitario_centavos"`
		Quantidade            int     `json:"quantidade"`
		RegraDoTexto          *struct {
			MaxCaracteres int `json:"max_caracteres"`
		} `json:"regra_do_texto"`
	} `json:"itens"`
	Historico []struct {
		StatusNovo string `json:"status_novo"`
		Observacao string `json:"observacao"`
	} `json:"historico"`
	TokenAcompanhamento string `json:"token_acompanhamento"`
}

// checkout é o que a tela de finalizar compra junta: o carrinho, a cotação e os dados.
type checkout struct {
	n       *navegador
	itens   []gin.H
	cotacao cotacaoRecebida
	corpo   gin.H
}

// novoCheckout cota o frete dos itens para o CEP e monta o corpo do pedido, com entrega.
func novoCheckout(n *navegador, cep string, itens ...gin.H) *checkout {
	n.loja.t.Helper()
	c := dado[cotacaoRecebida](n.loja.t, n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": cep, "itens": itens}))
	return &checkout{n: n, itens: itens, cotacao: c, corpo: gin.H{
		"cliente":    gin.H{"nome": "Ana Souza", "email": "ana@exemplo.com", "cpf": "52998224725", "telefone": "34991234567"},
		"entrega":    gin.H{"cep": cep, "logradouro": "Rua dos Testes", "numero": "42", "bairro": "Centro", "cidade": "Uberlândia", "uf": "MG"},
		"cotacao_id": c.CotacaoID, "frete_opcao_id": c.Opcoes[0].ID, "forma_pagamento": "PIX", "itens": itens,
	}}
}

// finalizar manda o pedido com a chave dada, como o clique em "Finalizar compra".
func (c *checkout) finalizar(chave string) resposta {
	c.n.loja.t.Helper()
	c.n.extras = map[string]string{"Idempotency-Key": chave}
	defer func() { c.n.extras = nil }()
	return c.n.pedir(http.MethodPost, "/api/v1/pedidos", c.corpo)
}

func (l *loja) itemDaPorta(n *navegador, quantidade int, texto string) gin.H {
	l.t.Helper()
	opcao, _ := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": opcao, "material": "pla", "paleta": "deep", "quantidade": quantidade}
	if texto != "" {
		item["texto_personalizado"] = texto
	}
	return item
}

// novaLojaDePedidos é a vitrine com o contador de pedidos zerado: o número começa em 1.
func novaLojaDePedidos(t *testing.T) (*loja, *navegador) {
	t.Helper()
	l, n := novaVitrine(t)
	l.alterar(`UPDATE pedido_contador SET ultimo = 0`)
	return l, n
}

// RN-070, RN-073, RN-075, RN-076, RN-078: a compra sem login cria a conta, recalcula tudo, guarda
// cópia, enfileira a confirmação e abre pelo link do e-mail.
func TestCompraSemLogin(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	opcao, preco := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": opcao, "material": "pla", "paleta": "deep", "quantidade": 2}
	c := novoCheckout(n, "38400000", item)
	c.corpo["presente"] = gin.H{"mensagem": "Parabéns, Lucas!", "embrulho": true}

	r := c.finalizar(uuid.NewString())
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	p := dado[pedidoRecebido](t, r)
	assert.Equal(t, "#0001", p.NumeroExibido)
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", p.Status)
	assert.Equal(t, 2*preco, p.SubtotalCentavos, "o preço é do catálogo")
	assert.Equal(t, int64(2290), p.FreteCentavos, "o PAC da cotação")
	assert.Equal(t, int64(500), p.EmbrulhoCentavos)
	// RN-086: 3% no Pix, só sobre os itens; frete e embrulho cheios.
	assert.Equal(t, 2*preco*3/100, p.DescontoPagamentoCentavos)
	assert.Equal(t, 2*preco-2*preco*3/100+2290+500, p.TotalCentavos)
	// RN-082 e RN-087: o Pix vale 15 minutos, e o cliente ainda pode cancelar.
	assert.WithinDuration(t, time.Now().Add(15*time.Minute), p.PagamentoExpiraEm, time.Minute)
	assert.True(t, p.PodeCancelar)
	assert.Equal(t, 5, p.Parcelas.Maximo)
	assert.Equal(t, "Ana Souza", p.Entrega.Destinatario, "sem destinatário, quem recebe é quem comprou")
	require.NotEmpty(t, p.TokenAcompanhamento)
	assert.Equal(t, "AGUARDANDO_PAGAMENTO", p.Historico[0].StatusNovo)

	// RN-073: a conta nasceu sem senha, com o CPF, o WhatsApp e o endereço da compra.
	var origem string
	var temSenha bool
	var cpf *string
	require.NoError(t, l.consultar(`SELECT origem, senha_hash IS NOT NULL, cpf FROM usuario WHERE email = 'ana@exemplo.com'`).Scan(&origem, &temSenha, &cpf))
	assert.Equal(t, "CHECKOUT", origem)
	assert.False(t, temSenha)
	assert.Equal(t, "52998224725", *cpf)
	var telefones, enderecos int
	require.NoError(t, l.consultar(`SELECT (SELECT count(*) FROM telefone), (SELECT count(*) FROM endereco)`).Scan(&telefones, &enderecos))
	assert.Equal(t, 1, telefones)
	assert.Equal(t, 1, enderecos)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PEDIDO_CONFIRMADO"))

	// RN-078: o link do e-mail abre o pedido sem login; sem token, e com token errado, é 404.
	visitante := l.navegador()
	aberto := dado[pedidoRecebido](t, visitante.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID+"?token="+p.TokenAcompanhamento, nil))
	assert.Equal(t, p.ID, aberto.ID)
	for _, caminho := range []string{"/api/v1/pedidos/" + p.ID, "/api/v1/pedidos/" + p.ID + "?token=errado"} {
		r := visitante.pedir(http.MethodGet, caminho, nil)
		assert.Equal(t, http.StatusNotFound, r.status, caminho)
		assert.Equal(t, "ERR_PEDIDO_NAO_ENCONTRADO", r.codigo())
	}
	var corpo string
	require.NoError(t, l.consultar(`SELECT corpo_texto FROM email_saida WHERE tipo = 'PEDIDO_CONFIRMADO'`).Scan(&corpo))
	assert.Contains(t, corpo, "/pedido/"+p.ID+"?token="+p.TokenAcompanhamento)

	// A segunda compra do mesmo e-mail entra na mesma conta, sem duplicar o contato.
	c2 := novoCheckout(n, "38400000", item)
	require.Equal(t, http.StatusCreated, c2.finalizar(uuid.NewString()).status)
	require.NoError(t, l.consultar(`SELECT (SELECT count(*) FROM usuario), (SELECT count(*) FROM telefone)`).Scan(&enderecos, &telefones))
	assert.Equal(t, 1, enderecos, "uma conta só")
	assert.Equal(t, 1, telefones, "o telefone não é duplicado")
}

// RN-079: cliques repetidos, até ao mesmo tempo, viram um pedido só.
func TestCliquesRepetidosViramUmPedido(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	c := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	chave := uuid.NewString()
	corpo, err := json.Marshal(c.corpo)
	require.NoError(t, err)

	// Dez cliques simultâneos com a mesma chave.
	const cliques = 10
	ids := make([]string, cliques)
	status := make([]int, cliques)
	var espera sync.WaitGroup
	for i := range cliques {
		espera.Add(1)
		go func() {
			defer espera.Done()
			requisicao := httptest.NewRequest(http.MethodPost, "/api/v1/pedidos", bytes.NewReader(corpo))
			requisicao.Header.Set("Content-Type", "application/json")
			requisicao.Header.Set("Idempotency-Key", chave)
			requisicao.RemoteAddr = "203.0.113.20:40000"
			gravador := httptest.NewRecorder()
			l.roteador.ServeHTTP(gravador, requisicao)
			var e struct {
				Data struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			_ = json.Unmarshal(gravador.Body.Bytes(), &e)
			ids[i], status[i] = e.Data.ID, gravador.Code
		}()
	}
	espera.Wait()
	for i := range cliques {
		assert.Equal(t, http.StatusCreated, status[i], "todo clique recebe a confirmação")
		assert.Equal(t, ids[0], ids[i], "e é o mesmo pedido")
	}
	var pedidos int
	require.NoError(t, l.consultar(`SELECT count(*) FROM pedido`).Scan(&pedidos))
	assert.Equal(t, 1, pedidos)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PEDIDO_CONFIRMADO"), "um e-mail só")

	// A mesma chave com outro conteúdo é recusada.
	c.corpo["forma_pagamento"] = "CARTAO"
	r := c.finalizar(chave)
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_IDEMPOTENCIA_CONFLITO", r.codigo())

	// Chave nova (outra aba) com a mesma cotação: o pedido já existe, e a resposta diz qual.
	c.corpo["forma_pagamento"] = "PIX"
	r = c.finalizar(uuid.NewString())
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_PEDIDO_DUPLICADO", r.codigo())
	var dados struct {
		PedidoID string `json:"pedido_id"`
	}
	require.NoError(t, json.Unmarshal(r.Data, &dados))
	assert.Equal(t, ids[0], dados.PedidoID)

	// Sem a chave, o pedido nem é tentado.
	r = n.pedir(http.MethodPost, "/api/v1/pedidos", c.corpo)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Contains(t, r.campos(t), "idempotency_key")
}

// RN-072 e RN-160: a cotação vale 30 minutos, para os itens e o CEP cotados.
func TestPedidoConfereACotacao(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	item := l.itemDaPorta(n, 1, "")

	outroItem := novoCheckout(n, "38400000", item)
	outroItem.corpo["itens"] = []gin.H{l.itemDaPorta(n, 2, "")}
	assert.Equal(t, "ERR_COTACAO_EXPIRADA", outroItem.finalizar(uuid.NewString()).codigo(), "itens diferentes dos cotados")

	outroCEP := novoCheckout(n, "38400000", item)
	outroCEP.corpo["entrega"].(gin.H)["cep"] = "38400100"
	assert.Equal(t, "ERR_COTACAO_EXPIRADA", outroCEP.finalizar(uuid.NewString()).codigo(), "CEP diferente do cotado")

	vencida := novoCheckout(n, "38400000", item)
	l.relogio.Adiantar(31 * time.Minute)
	assert.Equal(t, "ERR_COTACAO_EXPIRADA", vencida.finalizar(uuid.NewString()).codigo())

	var pedidos int
	require.NoError(t, l.consultar(`SELECT count(*) FROM pedido`).Scan(&pedidos))
	assert.Zero(t, pedidos)
}

// RN-161: retirada sem endereço; RN-159: o frete grátis é recalculado no pedido.
func TestRetiradaEFreteGratisNoPedido(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	retirada := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	retirada.corpo["frete_opcao_id"] = "retirada"
	delete(retirada.corpo, "entrega")
	p := dado[pedidoRecebido](t, retirada.finalizar(uuid.NewString()))
	assert.Equal(t, "RETIRADA", p.Frete.Servico)
	assert.Nil(t, p.Entrega)
	assert.Zero(t, p.FreteCentavos)

	gratis := novoCheckout(n, "38400000", l.itemDaPorta(n, 4, ""))
	p = dado[pedidoRecebido](t, gratis.finalizar(uuid.NewString()))
	assert.True(t, p.Frete.Gratis)
	assert.Zero(t, p.FreteCentavos)

	// Entrega sem endereço é recusada, com os campos.
	semEndereco := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	semEndereco.corpo["entrega"] = gin.H{"cep": "38400000"}
	r := semEndereco.finalizar(uuid.NewString())
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Contains(t, r.campos(t), "entrega.logradouro")
}

// RN-165: texto personalizado só com a conferência; RN-071: item fora de venda recusa o pedido.
func TestPedidoConfereTextoEItens(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	c := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, "Location: /quarto"))
	r := c.finalizar(uuid.NewString())
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Contains(t, r.campos(t), "texto_conferido")

	c.corpo["texto_conferido"] = true
	p := dado[pedidoRecebido](t, c.finalizar(uuid.NewString()))
	require.NotNil(t, p.Itens[0].TextoPersonalizado)
	assert.Equal(t, "Location: /quarto", *p.Itens[0].TextoPersonalizado)

	foraDeVenda := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	l.alterar(`UPDATE produto SET status = 'INATIVO' WHERE slug = 'http-200-ok'`)
	r = foraDeVenda.finalizar(uuid.NewString())
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_ITEM_INDISPONIVEL", r.codigo())
	assert.Contains(t, r.campos(t), "itens[0]")
}

// RN-075: o texto corrige até a impressão começar, pela regra gravada na compra.
func TestCorrecaoDoTexto(t *testing.T) {
	l, n := novaLojaDePedidos(t)
	c := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, "Location: /quarto"))
	c.corpo["texto_conferido"] = true
	p := dado[pedidoRecebido](t, c.finalizar(uuid.NewString()))
	item := p.Itens[0]
	require.NotNil(t, item.RegraDoTexto)
	caminho := "/api/v1/pedidos/" + p.ID + "/itens/" + item.ID + "/texto?token=" + p.TokenAcompanhamento

	visitante := l.navegador()
	corrigido := dado[pedidoRecebido](t, visitante.pedir(http.MethodPut, caminho, gin.H{"texto": "Location: /escritorio"}))
	assert.Equal(t, "Location: /escritorio", *corrigido.Itens[0].TextoPersonalizado)
	assert.Equal(t, "Texto corrigido em HTTP/1.1 200 OK", corrigido.Historico[len(corrigido.Historico)-1].Observacao)

	r := visitante.pedir(http.MethodPut, caminho, gin.H{"texto": "Location: /um-texto-longo-demais-para-esta-placa"})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo(), "a regra do produto vale na correção")

	r = visitante.pedir(http.MethodPut, "/api/v1/pedidos/"+p.ID+"/itens/"+item.ID+"/texto", gin.H{"texto": "Location: /sala"})
	assert.Equal(t, "ERR_PEDIDO_NAO_ENCONTRADO", r.codigo(), "sem token nem sessão, o pedido não existe")

	l.alterar(`UPDATE pedido SET status = 'IMPRIMINDO' WHERE id = $1`, p.ID)
	r = visitante.pedir(http.MethodPut, caminho, gin.H{"texto": "Location: /sala"})
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_TEXTO_TRAVADO", r.codigo())
}

// Logado: o pedido entra na conta da sessão, aparece em "meus pedidos", e o CPF de outra conta
// vira marca. Depois do primeiro pedido pago, o CPF da conta trava (RN-020).
func TestPedidoDeQuemEstaLogado(t *testing.T) {
	l, _ := novaLojaDePedidos(t)
	ana := l.cadastrar("Ana Souza", "ana.logada@exemplo.com", "Senha-forte-123")
	lucas := l.cadastrar("Lucas Lima", "lucas@exemplo.com", "Senha-forte-123")
	perfilDoLucas := perfilDeTeste(nil, nil)
	perfilDoLucas["cpf"] = "11144477735"
	r := lucas.pedir(http.MethodPut, "/api/v1/sessao", perfilDoLucas)
	require.Equal(t, http.StatusOK, r.status, r.Message)

	c := novoCheckout(ana, "38400000", l.itemDaPorta(ana, 1, ""))
	// O CPF do checkout é o do perfil do Lucas (perfilDeTeste).
	var cpfDoLucas string
	require.NoError(t, l.consultar(`SELECT cpf FROM usuario WHERE email = 'lucas@exemplo.com'`).Scan(&cpfDoLucas))
	c.corpo["cliente"].(gin.H)["cpf"] = cpfDoLucas
	c.corpo["cliente"].(gin.H)["email"] = "outro-email@exemplo.com"
	p := dado[pedidoRecebido](t, c.finalizar(uuid.NewString()))

	var dono string
	var marca bool
	require.NoError(t, l.consultar(`SELECT u.email, p.cpf_em_outra_conta FROM pedido p JOIN usuario u ON u.id = p.usuario_id WHERE p.id = $1`, p.ID).Scan(&dono, &marca))
	assert.Equal(t, "ana.logada@exemplo.com", dono, "com sessão, o pedido é da conta da sessão")
	assert.True(t, marca, "PN-032: CPF de outra conta vira marca para o admin")

	type pagina struct {
		Itens []struct {
			ID            string `json:"id"`
			NumeroExibido string `json:"numero_exibido"`
		} `json:"itens"`
		Total int `json:"total"`
	}
	minha := dado[pagina](t, ana.pedir(http.MethodGet, "/api/v1/sessao/pedidos", nil))
	require.Equal(t, 1, minha.Total)
	assert.Equal(t, p.ID, minha.Itens[0].ID)
	assert.Zero(t, dado[pagina](t, lucas.pedir(http.MethodGet, "/api/v1/sessao/pedidos", nil)).Total, "um cliente não vê o pedido do outro")
	assert.Equal(t, http.StatusNotFound, lucas.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID, nil).status)
	assert.Equal(t, p.ID, dado[pedidoRecebido](t, ana.pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID, nil)).ID)

	// RN-020: com pedido pago, o CPF do Lucas não muda mais pela loja.
	c2 := novoCheckout(lucas, "38400000", l.itemDaPorta(lucas, 1, ""))
	c2.corpo["cliente"].(gin.H)["cpf"] = cpfDoLucas
	pago := dado[pedidoRecebido](t, c2.finalizar(uuid.NewString()))
	l.alterar(`UPDATE pedido SET status = 'PAGO' WHERE id = $1`, pago.ID)
	outroCPF := perfilDeTeste(nil, nil)
	outroCPF["cpf"] = "39053344705"
	r = lucas.pedir(http.MethodPut, "/api/v1/sessao", outroCPF)
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_CPF_TRAVADO", r.codigo())
	assert.Equal(t, http.StatusOK, lucas.pedir(http.MethodPut, "/api/v1/sessao", perfilDoLucas).status, "o mesmo CPF continua valendo")
}
