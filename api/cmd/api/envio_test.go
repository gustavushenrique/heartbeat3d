package main

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/frete"
)

// etiquetadorFalso faz o papel do Melhor Envio na etiqueta: guarda os envios, compra com um saldo
// que pode faltar, gera na hora ou com atraso e deixa o teste mover a postagem e a entrega.
type etiquetadorFalso struct {
	mu              sync.Mutex
	envios          map[string]*envioFalso
	sequencia       int
	semSaldo        bool
	geracaoAtrasada bool
	compras         int
	removidos       []string
	ultimo          frete.EnvioParaEtiqueta
}

type envioFalso struct {
	pago, pedido bool
	codigo       string
	geradaEm     *time.Time
	postadaEm    *time.Time
	entregueEm   *time.Time
}

func novoEtiquetadorFalso() *etiquetadorFalso {
	return &etiquetadorFalso{envios: map[string]*envioFalso{}}
}

func (e *etiquetadorFalso) ColocarNoCarrinho(_ context.Context, envio frete.EnvioParaEtiqueta) (frete.EnvioNoCarrinho, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.sequencia++
	id := fmt.Sprintf("env-%d", e.sequencia)
	e.envios[id] = &envioFalso{}
	e.ultimo = envio
	custo := int64(1874)
	return frete.EnvioNoCarrinho{ID: id, Protocolo: "ORD-" + id, CustoCentavos: &custo}, nil
}

func (e *etiquetadorFalso) TirarDoCarrinho(_ context.Context, id string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.removidos = append(e.removidos, id)
	delete(e.envios, id)
	return nil
}

func (e *etiquetadorFalso) Comprar(_ context.Context, id string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.semSaldo {
		return domain.ErrSaldoInsuficiente
	}
	e.compras++
	e.envios[id].pago = true
	return nil
}

func (e *etiquetadorFalso) Gerar(_ context.Context, id string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.envios[id].pedido = true
	if !e.geracaoAtrasada {
		e.gerarAgora(id)
	}
	return nil
}

func (e *etiquetadorFalso) gerarAgora(id string) {
	agora := time.Date(2026, 11, 23, 1, 3, 37, 0, time.UTC)
	e.envios[id].codigo = "PY" + id + "BR"
	e.envios[id].geradaEm = &agora
}

func (e *etiquetadorFalso) Consultar(_ context.Context, id string) (domain.SituacaoDoEnvio, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	envio, ok := e.envios[id]
	if !ok {
		return domain.SituacaoDoEnvio{}, domain.ErrServicoIndisponivel
	}
	custo := int64(1874)
	return domain.SituacaoDoEnvio{CodigoRastreio: envio.codigo, CustoCentavos: &custo, GeradaEm: envio.geradaEm, PostadaEm: envio.postadaEm, EntregueEm: envio.entregueEm}, nil
}

func (e *etiquetadorFalso) LinkDeImpressao(_ context.Context, id string) (string, error) {
	return "https://sandbox.melhorenvio.com.br/imprimir/" + id, nil
}

// terminarGeracao é o Melhor Envio devolvendo o código da etiqueta que demorou.
func (e *etiquetadorFalso) terminarGeracao() {
	e.mu.Lock()
	defer e.mu.Unlock()
	for id, envio := range e.envios {
		if envio.pedido && envio.codigo == "" {
			e.gerarAgora(id)
		}
	}
}

// postar e entregar movem o pacote, como as datas da consulta do Melhor Envio.
func (e *etiquetadorFalso) postar(quando time.Time) {
	e.mu.Lock()
	defer e.mu.Unlock()
	for _, envio := range e.envios {
		envio.postadaEm = &quando
	}
}

func (e *etiquetadorFalso) entregar(quando time.Time) {
	e.mu.Lock()
	defer e.mu.Unlock()
	for _, envio := range e.envios {
		envio.entregueEm = &quando
	}
}

var remetenteDeTeste = gin.H{
	"nome": "Rafael Lima", "cpf": "529.982.247-25", "telefone": "(34) 99123-4567", "email": "rafael@exemplo.com",
	"cep": "38400-100", "logradouro": "Avenida Afonso Pena", "numero": "100", "complemento": "", "bairro": "Centro",
	"cidade": "Uberlândia", "uf": "MG",
}

type configuracaoRecebida struct {
	Remetente struct {
		CPF string `json:"cpf"`
		CEP string `json:"cep"`
	} `json:"remetente"`
	RemetenteCompleto bool `json:"remetente_completo"`
}

type embalagemRecebida struct {
	ID    string `json:"id"`
	Nome  string `json:"nome"`
	PesoG int32  `json:"peso_g"`
}

type dadosDaEtiquetaRecebidos struct {
	PesoDosItensG int32 `json:"peso_dos_itens_g"`
	Etiqueta      *struct {
		Situacao       string  `json:"situacao"`
		CodigoRastreio *string `json:"codigo_rastreio"`
		LinkRastreio   *string `json:"link_rastreio"`
		CustoCentavos  *int64  `json:"custo_centavos"`
		EmbalagemNome  string  `json:"embalagem_nome"`
		PesoConteudoG  int32   `json:"peso_conteudo_g"`
		PesoTotalG     int32   `json:"peso_total_g"`
	} `json:"etiqueta"`
}

type pedidoComRastreio struct {
	Status   string `json:"status"`
	Rastreio *struct {
		Codigo  string `json:"codigo"`
		Link    string `json:"link"`
		Eventos []struct {
			Evento string `json:"evento"`
		} `json:"eventos"`
	} `json:"rastreio"`
}

// configurarEnvio salva o remetente e cadastra uma caixa, como o admin faz antes da primeira
// etiqueta. Devolve o id da caixa.
func configurarEnvio(t *testing.T, admin *navegador) string {
	t.Helper()
	require.True(t, admin.pedir(http.MethodPut, "/api/v1/admin/configuracao", gin.H{"remetente": remetenteDeTeste}).Success)
	caixa := dado[embalagemRecebida](t, admin.pedir(http.MethodPost, "/api/v1/admin/embalagens",
		gin.H{"nome": "Caixa P", "largura_mm": 251, "altura_mm": 50, "profundidade_mm": 160, "peso_g": 120}))
	return caixa.ID
}

// pedidoImprimindo é o pedido pago que o admin já levou à impressora.
func pedidoImprimindo(t *testing.T) (*loja, *navegador, pedidoRecebido, string) {
	t.Helper()
	l, admin, _, p, link := lojaComPedidoPago(t)
	require.True(t, admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "IMPRIMINDO"}).Success)
	return l, admin, p, link
}

// RN-176, RN-177: o remetente é conferido e salvo inteiro, vira a origem da cotação, e as caixas
// têm nome único.
func TestConfiguracaoEEmbalagens(t *testing.T) {
	l, admin := novoAdmin(t)

	vazia := dado[configuracaoRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/configuracao", nil))
	assert.False(t, vazia.RemetenteCompleto)
	r := admin.pedir(http.MethodPut, "/api/v1/admin/configuracao", gin.H{"remetente": gin.H{"nome": "R", "cpf": "111"}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Contains(t, r.campos(t), "cpf")
	assert.Contains(t, r.campos(t), "logradouro")

	salva := dado[configuracaoRecebida](t, admin.pedir(http.MethodPut, "/api/v1/admin/configuracao", gin.H{"remetente": remetenteDeTeste}))
	assert.True(t, salva.RemetenteCompleto)
	assert.Equal(t, "52998224725", salva.Remetente.CPF)

	// A cotação parte do CEP do remetente (RN-176).
	n := l.navegador()
	_ = novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	assert.Equal(t, "38400100", l.cotador.origem)

	caixa := dado[embalagemRecebida](t, admin.pedir(http.MethodPost, "/api/v1/admin/embalagens",
		gin.H{"nome": "Caixa M", "largura_mm": 300, "altura_mm": 100, "profundidade_mm": 200, "peso_g": 180}))
	_ = dado[embalagemRecebida](t, admin.pedir(http.MethodPost, "/api/v1/admin/embalagens",
		gin.H{"nome": "Caixa P", "largura_mm": 251, "altura_mm": 50, "profundidade_mm": 160, "peso_g": 120}))
	repetida := admin.pedir(http.MethodPost, "/api/v1/admin/embalagens", gin.H{"nome": "caixa p", "largura_mm": 1, "altura_mm": 1, "profundidade_mm": 1})
	assert.Equal(t, http.StatusConflict, repetida.status)
	assert.Equal(t, "ERR_NOME_EM_USO", repetida.codigo())

	lista := dado[[]embalagemRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/embalagens", nil))
	require.Len(t, lista, 2)
	assert.Equal(t, "Caixa P", lista[0].Nome, "a menor primeiro")

	editada := dado[embalagemRecebida](t, admin.pedir(http.MethodPut, "/api/v1/admin/embalagens/"+caixa.ID,
		gin.H{"nome": "Caixa M", "largura_mm": 300, "altura_mm": 100, "profundidade_mm": 200, "peso_g": 200}))
	assert.Equal(t, int32(200), editada.PesoG)
	require.True(t, admin.pedir(http.MethodDelete, "/api/v1/admin/embalagens/"+caixa.ID, nil).Success)
	assert.Len(t, dado[[]embalagemRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/embalagens", nil)), 1)
	assert.Equal(t, http.StatusNotFound, admin.pedir(http.MethodDelete, "/api/v1/admin/embalagens/"+caixa.ID, nil).status)

	// O cliente não alcança a configuração.
	assert.Equal(t, http.StatusUnauthorized, l.navegador().pedir(http.MethodGet, "/api/v1/admin/configuracao", nil).status)
}

// RN-162, RN-177, RN-178: a etiqueta exige o remetente, para na falta de saldo, troca o envio
// quando a caixa ou o peso mudam, compra uma vez só e leva o pedido a AGUARDANDO_POSTAGEM.
func TestGerarEtiqueta(t *testing.T) {
	l, admin, p, _ := pedidoImprimindo(t)
	caminho := "/api/v1/admin/pedidos/" + p.ID + "/etiqueta"

	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID, nil))
	assert.Equal(t, []string{"AGUARDANDO_POSTAGEM"}, d.Acoes)
	pelaTroca := admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "AGUARDANDO_POSTAGEM"})
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", pelaTroca.codigo(), "só com a etiqueta")

	// Sem remetente, nada vai ao Melhor Envio.
	l.executar(`INSERT INTO embalagem (id, nome, largura_mm, altura_mm, profundidade_mm, peso_g) VALUES ('019a0000-0000-7000-8000-00000000e001', 'Avulsa', 100, 100, 100, 50)`)
	r := admin.pedir(http.MethodPost, caminho, gin.H{"embalagem_id": "019a0000-0000-7000-8000-00000000e001", "peso_conteudo_g": 400})
	assert.Equal(t, "ERR_REMETENTE_INCOMPLETO", r.codigo())
	assert.Zero(t, l.etiquetador.sequencia)

	caixa := configurarEnvio(t, admin)
	referencia := dado[dadosDaEtiquetaRecebidos](t, admin.pedir(http.MethodGet, caminho, nil))
	assert.Nil(t, referencia.Etiqueta)
	assert.Positive(t, referencia.PesoDosItensG, "a soma dos pesos embalados dos itens")

	// Sem saldo: o envio fica no carrinho, e o pedido continua impresso.
	l.etiquetador.semSaldo = true
	r = admin.pedir(http.MethodPost, caminho, gin.H{"embalagem_id": caixa, "peso_conteudo_g": 400})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_SALDO_INSUFICIENTE", r.codigo())
	assert.Equal(t, "IMPRIMINDO", l.statusDoPedido(p.ID))
	assert.Equal(t, "NO_CARRINHO", dado[dadosDaEtiquetaRecebidos](t, admin.pedir(http.MethodGet, caminho, nil)).Etiqueta.Situacao)

	// Com saldo e outro peso: o envio antigo sai do carrinho, e a compra passa.
	l.etiquetador.semSaldo = false
	gerada := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodPost, caminho, gin.H{"embalagem_id": caixa, "peso_conteudo_g": 480}))
	assert.Equal(t, "AGUARDANDO_POSTAGEM", gerada.Status)
	assert.Equal(t, []string{"env-1"}, l.etiquetador.removidos)
	assert.Equal(t, 1, l.etiquetador.compras)
	assert.Equal(t, int32(600), l.etiquetador.ultimo.PesoG, "o conteúdo mais a caixa vazia")
	assert.Equal(t, 1, l.etiquetador.ultimo.ServicoID, "o serviço que o cliente escolheu: o PAC, primeira opção")
	assert.Equal(t, "52998224725", l.etiquetador.ultimo.Remetente.CPF)

	e := dado[dadosDaEtiquetaRecebidos](t, admin.pedir(http.MethodGet, caminho, nil)).Etiqueta
	require.NotNil(t, e)
	assert.Equal(t, "GERADA", e.Situacao)
	assert.Equal(t, "PYenv-2BR", *e.CodigoRastreio)
	assert.Equal(t, int64(1874), *e.CustoCentavos)
	assert.Equal(t, "Caixa P", e.EmbalagemNome)
	assert.Equal(t, int32(600), e.PesoTotalG)

	// De novo, nada é comprado: o pedido já saiu de IMPRIMINDO.
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", admin.pedir(http.MethodPost, caminho, gin.H{"embalagem_id": caixa, "peso_conteudo_g": 480}).codigo())
	assert.Equal(t, 1, l.etiquetador.compras)

	link := dado[struct {
		URL string `json:"url"`
	}](t, admin.pedir(http.MethodGet, caminho+"/impressao", nil))
	assert.Contains(t, link.URL, "env-2")
	assert.Equal(t, 1, l.auditorias("pedido", "STATUS", `alteracoes->'status'->>'para' = 'AGUARDANDO_POSTAGEM'`))
}

// RN-162: a etiqueta paga que o Melhor Envio ainda não gerou fica para o próximo clique ou para o
// worker, sem comprar outra.
func TestEtiquetaQueDemora(t *testing.T) {
	l, admin, p, _ := pedidoImprimindo(t)
	caixa := configurarEnvio(t, admin)
	l.etiquetador.geracaoAtrasada = true

	r := admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+p.ID+"/etiqueta", gin.H{"embalagem_id": caixa, "peso_conteudo_g": 400})
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_ETIQUETA_EM_GERACAO", r.codigo())
	assert.Equal(t, "IMPRIMINDO", l.statusDoPedido(p.ID))

	l.etiquetador.terminarGeracao()
	mudaram, err := l.envio.TerminarEtiquetas(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 1, mudaram)
	assert.Equal(t, "AGUARDANDO_POSTAGEM", l.statusDoPedido(p.ID))
	assert.Equal(t, 1, l.etiquetador.compras)
}

// RN-163, RN-094: o rastreio grava os eventos, leva o pedido a ENVIADO com o e-mail do código e a
// ENTREGUE; a consulta repetida não duplica nada.
func TestRastreio(t *testing.T) {
	l, admin, p, link := pedidoImprimindo(t)
	caixa := configurarEnvio(t, admin)
	require.True(t, admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+p.ID+"/etiqueta", gin.H{"embalagem_id": caixa, "peso_conteudo_g": 400}).Success)
	assert.Zero(t, l.emails("ana@exemplo.com", "PEDIDO_ENVIADO"), "o código só vai na postagem")

	l.etiquetador.postar(time.Date(2026, 11, 24, 14, 0, 0, 0, time.UTC))
	mudaram, err := l.envio.ConsultarEnvios(context.Background())
	require.NoError(t, err)
	assert.Equal(t, 1, mudaram)
	assert.Equal(t, "ENVIADO", l.statusDoPedido(p.ID))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PEDIDO_ENVIADO"))
	assert.Contains(t, l.ultimoEmail("ana@exemplo.com"), "PYenv-1BR")

	cliente := dado[pedidoComRastreio](t, l.navegador().pedir(http.MethodGet, "/api/v1/pedidos/"+p.ID+link, nil))
	require.NotNil(t, cliente.Rastreio)
	assert.Equal(t, "PYenv-1BR", cliente.Rastreio.Codigo)
	assert.Contains(t, cliente.Rastreio.Link, "PYenv-1BR")
	require.Len(t, cliente.Rastreio.Eventos, 2)
	assert.Equal(t, "POSTADA", cliente.Rastreio.Eventos[1].Evento)

	mudaram, err = l.envio.ConsultarEnvios(context.Background())
	require.NoError(t, err)
	assert.Zero(t, mudaram, "nada novo")
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PEDIDO_ENVIADO"))

	l.etiquetador.entregar(time.Date(2026, 11, 27, 10, 0, 0, 0, time.UTC))
	_, err = l.envio.ConsultarEnvios(context.Background())
	require.NoError(t, err)
	assert.Equal(t, "ENTREGUE", l.statusDoPedido(p.ID))
}

// RN-164: o pedido de retirada não tem etiqueta; pronto, o cliente recebe o e-mail para combinar.
func TestProntoParaRetirada(t *testing.T) {
	l, admin := novoAdmin(t)
	l.executar(`UPDATE pedido_contador SET ultimo = 0`)
	n := l.navegador()
	c := novoCheckout(n, "38400000", l.itemDaPorta(n, 1, ""))
	c.corpo["frete_opcao_id"] = domain.IDRetirada
	delete(c.corpo, "entrega")
	r := c.finalizar("019a0000-0000-7000-8000-0000000000a1")
	require.Equal(t, http.StatusCreated, r.status, "%s %s", r.codigo(), r.Message)
	p := dado[pedidoRecebido](t, r)
	pagarEConfirmar(t, l, n, p, "?token="+p.TokenAcompanhamento)
	require.True(t, admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "IMPRIMINDO"}).Success)

	d := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/pedidos/"+p.ID, nil))
	assert.Equal(t, []string{"AGUARDANDO_RETIRADA"}, d.Acoes)
	caixa := configurarEnvio(t, admin)
	assert.Equal(t, "ERR_TRANSICAO_INVALIDA", admin.pedir(http.MethodPost, "/api/v1/admin/pedidos/"+p.ID+"/etiqueta", gin.H{"embalagem_id": caixa, "peso_conteudo_g": 400}).codigo())

	pronto := dado[pedidoDoAdminRecebido](t, admin.pedir(http.MethodPatch, "/api/v1/admin/pedidos/"+p.ID+"/status", gin.H{"status": "AGUARDANDO_RETIRADA"}))
	assert.Equal(t, "AGUARDANDO_RETIRADA", pronto.Status)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "PRONTO_PARA_RETIRADA"))
	assert.Contains(t, l.ultimoEmail("ana@exemplo.com"), "WhatsApp")
}

// ultimoEmail é o texto do último e-mail para o destinatário.
func (l *loja) ultimoEmail(destinatario string) string {
	l.t.Helper()
	var corpo string
	require.NoError(l.t, l.consultar(`SELECT corpo_texto FROM email_saida WHERE destinatario = $1 ORDER BY criado_em DESC, id DESC LIMIT 1`, destinatario).Scan(&corpo))
	return corpo
}

// auditorias conta os eventos de auditoria da entidade e da ação que passam no filtro.
func (l *loja) auditorias(entidade, acao, filtro string) int {
	l.t.Helper()
	var quantos int
	require.NoError(l.t, l.consultar(`SELECT count(*) FROM evento_auditoria WHERE entidade = $1 AND acao = $2 AND `+filtro, entidade, acao).Scan(&quantos))
	return quantos
}
