package main

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/acesso"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/banners"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/carrinho"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/catalogo"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/clientes"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/cupons"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/envio"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pagamentos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidosadmin"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/personalizacao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/producao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/produtos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/token"
)

const (
	senhaBoa      = "Senha@Forte1"
	outraSenhaBoa = "Outra#Senha2"
	tokenHumano   = "token-do-widget"
)

// humanoFalso faz o papel do Turnstile: aceita o token combinado e recusa o resto. O cliente
// de verdade tem os testes dele em internal/verificacaohumana.
type humanoFalso struct{}

func (humanoFalso) Verificar(_ context.Context, token, _, _ string) error {
	if token != tokenHumano {
		return domain.ErrVerificacaoHumana
	}
	return nil
}

// relogio é o relógio do serviço nos testes: começa na hora real e só anda para a frente
// quando o teste manda.
type relogio struct {
	mu      sync.Mutex
	adianto time.Duration
}

func (r *relogio) Agora() time.Time {
	r.mu.Lock()
	defer r.mu.Unlock()
	return time.Now().Add(r.adianto)
}

func (r *relogio) Adiantar(d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.adianto += d
}

// loja é a API inteira de pé, sobre o banco de teste.
type loja struct {
	t        *testing.T
	roteador *gin.Engine
	servico  *acesso.Servico
	relogio  *relogio
	cep      *cepFalso
	cotador  *cotadorFalso
	arquivos *arquivosEmMemoria
	// gateway é o Mercado Pago falso; pagamentos é o serviço, para chamar as rotinas do worker.
	gateway    *gatewayFalso
	pagamentos *pagamentos.Servico
	// etiquetador é o Melhor Envio falso da etiqueta; envio é o serviço, para chamar o rastreio do
	// worker.
	etiquetador *etiquetadorFalso
	envio       *envio.Servico
	// producao é o serviço da produção, para os testes conferirem a fila pública guardada.
	producao *producao.Servico
}

func novaLoja(t *testing.T) *loja {
	return novaLojaComLimite(t, 1000)
}

func novaLojaComLimite(t *testing.T, limiteAuth int) *loja {
	t.Helper()
	cfg := configDeTeste()
	cfg.LimitePorMinuto = 100000
	cfg.LimiteAuthPorMinuto = limiteAuth
	return novaLojaComConfig(t, cfg)
}

func novaLojaComConfig(t *testing.T, cfg config.Config) *loja {
	t.Helper()
	gin.SetMode(gin.TestMode)
	banco.Limpar(t, "usuario", "email_saida", "evento_auditoria", "cupom", "evento_pagamento", "embalagem")
	// A configuração é uma linha só: volta ao estado de antes da primeira configuração.
	if _, err := banco.Dono.Exec(context.Background(), `UPDATE configuracao_loja SET remetente_nome = NULL, remetente_cpf = NULL,
		remetente_telefone = NULL, remetente_email = NULL, remetente_cep = NULL, remetente_logradouro = NULL, remetente_numero = NULL,
		remetente_complemento = NULL, remetente_bairro = NULL, remetente_cidade = NULL, remetente_uf = NULL,
		pecas_por_dia = 6, prazo_base_dias = 3`); err != nil {
		t.Fatalf("limpar a configuração da loja: %v", err)
	}
	ctx, cancelar := context.WithCancel(context.Background())
	t.Cleanup(cancelar)

	relogio := &relogio{}
	// Argon2id leve: o custo real é conferido no teste do pacote credencial.
	cofre := credencial.NewCofre("pepper-de-teste-com-32-caracteres-ou-mais").
		ComParametros(credencial.Parametros{MemoriaKiB: 64, Iteracoes: 1, Paralelismo: 1, TamanhoSalt: 16, TamanhoHash: 32})

	servico, err := acesso.New(acesso.Dependencias{
		Transacao: func(ctx context.Context, operacao func(acesso.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewAcessoRepo(tx))
			})
		},
		Leitura:    postgres.NewAcessoRepo(banco.App),
		Cofre:      cofre,
		Emissor:    token.NewEmissor("segredo-de-teste-com-32-caracteres-ou-mais", 15*time.Minute),
		Humano:     humanoFalso{},
		AppURL:     "http://localhost:5173",
		Agora:      relogio.Agora,
		PisoNeutro: time.Millisecond,
	})
	require.NoError(t, err)

	cookies := handler.NewCookies(false)
	servicoDeClientes := clientes.New(
		func(ctx context.Context, operacao func(clientes.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewClientesRepo(tx))
			})
		},
		postgres.NewClientesRepo(banco.App),
	)
	consultaDeCEP := &cepFalso{}
	servicoDeCatalogo := catalogo.New(postgres.NewCatalogoRepo(banco.App), postgres.NewCuponsRepo(banco.App))
	cotador := &cotadorFalso{}
	arquivos := &arquivosEmMemoria{arquivos: map[string][]byte{}}
	servicoDeCarrinho := carrinho.New(servicoDeCatalogo, postgres.NewCarrinhoRepo(banco.App), cotador, consultaDeCEP, postgres.NewCuponsRepo(banco.App)).ComRelogio(relogio.Agora)
	servicoDePedidos, err := pedidos.New(pedidos.Dependencias{
		Transacao: func(ctx context.Context, operacao func(pedidos.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewPedidosRepo(tx))
			})
		},
		Leitura:                 postgres.NewPedidosRepo(banco.App),
		Carrinho:                servicoDeCarrinho,
		SegredoDoAcompanhamento: []byte("segredo-de-teste-com-32-caracteres-ou-mais"),
		AppURL:                  "http://localhost:5173",
		Agora:                   relogio.Agora,
	})
	require.NoError(t, err)
	gateway := novoGatewayFalso()
	servicoDePagamentos := pagamentos.New(pagamentos.Dependencias{
		Transacao: func(ctx context.Context, operacao func(pagamentos.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewPagamentosRepo(tx))
			})
		},
		Leitura: postgres.NewPagamentosRepo(banco.App),
		Gateway: gateway,
		Pedidos: servicoDePedidos,
	})
	servicoDePedidosDoAdmin := pedidosadmin.New(pedidosadmin.Dependencias{
		Transacao: func(ctx context.Context, operacao func(pedidosadmin.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewPedidosAdminRepo(tx))
			})
		},
		Leitura:      postgres.NewPedidosAdminRepo(banco.App),
		Cancelamento: servicoDePagamentos,
		Links:        servicoDePedidos,
		Agora:        relogio.Agora,
	})
	etiquetador := novoEtiquetadorFalso()
	servicoDeEnvio := envio.New(envio.Dependencias{
		Transacao: func(ctx context.Context, operacao func(envio.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewEnvioRepo(tx))
			})
		},
		Leitura:     postgres.NewEnvioRepo(banco.App),
		Consultas:   postgres.NewEnvioRepo(banco.App),
		Etiquetador: etiquetador,
		Links:       servicoDePedidos,
	})
	servicoDeProducao := producao.New(producao.Dependencias{
		Transacao: func(ctx context.Context, operacao func(producao.Repositorio) error) error {
			return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
				return operacao(postgres.NewProducaoRepo(tx))
			})
		},
		Leitura: postgres.NewProducaoRepo(banco.App),
		Agora:   relogio.Agora,
	})
	roteador, err := novoRoteador(ctx, cfg, dependencias{
		saude:        handler.NewSaudeHandler(),
		acesso:       handler.NewAcessoHandler(servico, cookies),
		clientes:     handler.NewClientesHandler(servicoDeClientes),
		cep:          handler.NewCEPHandler(consultaDeCEP),
		catalogo:     handler.NewCatalogoHandler(servicoDeCatalogo),
		carrinho:     handler.NewCarrinhoHandler(servicoDeCarrinho),
		pedidos:      handler.NewPedidosHandler(servicoDePedidos),
		pagamentos:   handler.NewPagamentosHandler(servicoDePagamentos),
		pedidosAdmin: handler.NewPedidosDoAdminHandler(servicoDePedidosDoAdmin),
		envio:        handler.NewEnvioHandler(servicoDeEnvio),
		producao:     handler.NewProducaoHandler(servicoDeProducao),
		cupons: handler.NewCuponsHandler(cupons.New(
			func(ctx context.Context, operacao func(cupons.Repositorio) error) error {
				return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
					return operacao(postgres.NewCuponsRepo(tx))
				})
			},
			postgres.NewCuponsRepo(banco.App),
		)),
		banners: handler.NewBannersHandler(banners.New(
			func(ctx context.Context, operacao func(banners.Repositorio) error) error {
				return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
					return operacao(postgres.NewBannersRepo(tx))
				})
			},
			postgres.NewBannersRepo(banco.App),
			servicoDeCatalogo,
			arquivos,
		)),
		personaliza: handler.NewPersonalizacaoHandler(personalizacao.New(
			func(ctx context.Context, operacao func(personalizacao.Repositorio) error) error {
				return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
					return operacao(postgres.NewPersonalizacaoRepo(tx))
				})
			},
			postgres.NewPersonalizacaoRepo(banco.App),
		)),
		produtos: handler.NewProdutosHandler(produtos.New(
			func(ctx context.Context, operacao func(produtos.Repositorio) error) error {
				return postgres.EmTransacao(ctx, banco.App, func(tx pgx.Tx) error {
					return operacao(postgres.NewProdutosRepo(tx))
				})
			},
			postgres.NewProdutosRepo(banco.App),
		)),
		autenticador: servico,
		cookies:      cookies,
	})
	require.NoError(t, err)
	return &loja{
		t: t, roteador: roteador, servico: servico, relogio: relogio, cep: consultaDeCEP, cotador: cotador, arquivos: arquivos,
		gateway: gateway, pagamentos: servicoDePagamentos, etiquetador: etiquetador, envio: servicoDeEnvio,
		producao: servicoDeProducao,
	}
}

// navegador guarda os cookies e o token de acesso, como o front faz.
type navegador struct {
	loja    *loja
	cookies map[string]*http.Cookie
	token   string
	// extras vão em toda requisição, como o Idempotency-Key do checkout.
	extras map[string]string
}

func (l *loja) navegador() *navegador {
	return &navegador{loja: l, cookies: map[string]*http.Cookie{}}
}

type resposta struct {
	status    int
	cabecalho http.Header
	envelope
}

func (r resposta) codigo() string {
	if r.Error == nil {
		return ""
	}
	return *r.Error
}

func (r resposta) campos(t *testing.T) map[string]string {
	t.Helper()
	var data struct {
		Campos map[string]string `json:"campos"`
	}
	require.NoError(t, json.Unmarshal(r.Data, &data))
	return data.Campos
}

type sessaoRecebida struct {
	AccessToken      string `json:"access_token"`
	ExpiraEmSegundos int    `json:"expira_em_segundos"`
	Usuario          struct {
		ID       string `json:"id"`
		Nome     string `json:"nome"`
		Email    string `json:"email"`
		Papel    string `json:"papel"`
		TemSenha bool   `json:"tem_senha"`
	} `json:"usuario"`
}

// requisicao monta o pedido como o navegador manda: IP, User-Agent, token, cabeçalhos extras e os
// cookies do caminho. Vale para JSON e para arquivo (multipart).
func (n *navegador) requisicao(metodo, caminho string, corpo io.Reader, tipo string) *http.Request {
	requisicao := httptest.NewRequest(metodo, caminho, corpo)
	requisicao.RemoteAddr = "203.0.113.20:40000"
	requisicao.Header.Set("User-Agent", "Navegador de Teste")
	if tipo != "" {
		requisicao.Header.Set("Content-Type", tipo)
	}
	if n.token != "" {
		requisicao.Header.Set("Authorization", "Bearer "+n.token)
	}
	for nome, valor := range n.extras {
		requisicao.Header.Set(nome, valor)
	}
	// O navegador só manda o cookie para o caminho dele: o refresh não sai de /auth.
	for _, cookie := range n.cookies {
		if strings.HasPrefix(caminho, cookie.Path) {
			requisicao.AddCookie(&http.Cookie{Name: cookie.Name, Value: cookie.Value})
		}
	}
	return requisicao
}

func (n *navegador) pedir(metodo, caminho string, corpo any) resposta {
	n.loja.t.Helper()
	var leitor *bytes.Reader
	if corpo != nil {
		bruto, err := json.Marshal(corpo)
		require.NoError(n.loja.t, err)
		leitor = bytes.NewReader(bruto)
	} else {
		leitor = bytes.NewReader(nil)
	}
	tipo := ""
	if corpo != nil {
		tipo = "application/json"
	}
	requisicao := n.requisicao(metodo, caminho, leitor, tipo)

	gravador, e := pedir(n.loja.t, n.loja.roteador, requisicao)
	for _, cookie := range gravador.Result().Cookies() {
		if cookie.MaxAge < 0 {
			delete(n.cookies, cookie.Name)
			continue
		}
		n.cookies[cookie.Name] = cookie
	}
	r := resposta{status: gravador.Code, cabecalho: gravador.Header(), envelope: e}
	if r.Success && strings.Contains(string(r.Data), "access_token") {
		var s sessaoRecebida
		require.NoError(n.loja.t, json.Unmarshal(r.Data, &s))
		n.token = s.AccessToken
	}
	return r
}

func (r resposta) sessao(t *testing.T) sessaoRecebida {
	t.Helper()
	var s sessaoRecebida
	require.NoError(t, json.Unmarshal(r.Data, &s))
	return s
}

var seisDigitos = regexp.MustCompile(`\b[0-9]{6}\b`)

// codigoNoEmail lê o código do último e-mail da fila para o destinatário, como a pessoa faria
// na caixa de entrada.
func (l *loja) codigoNoEmail(destinatario string) string {
	l.t.Helper()
	var corpo string
	err := banco.Dono.QueryRow(context.Background(), `
		SELECT corpo_texto FROM email_saida
		WHERE destinatario = $1 AND tipo IN ('CODIGO_CADASTRO', 'CODIGO_ACESSO')
		ORDER BY criado_em DESC, id DESC LIMIT 1`, destinatario).Scan(&corpo)
	require.NoError(l.t, err, "nenhum e-mail de código para %s", destinatario)
	codigo := seisDigitos.FindString(corpo)
	require.NotEmpty(l.t, codigo, "o e-mail não traz o código: %s", corpo)
	return codigo
}

func (l *loja) emails(destinatario, tipo string) int {
	l.t.Helper()
	var quantos int
	require.NoError(l.t, banco.Dono.QueryRow(context.Background(),
		`SELECT count(*) FROM email_saida WHERE destinatario = $1 AND tipo = $2`, destinatario, tipo).Scan(&quantos))
	return quantos
}

func (l *loja) consultar(sql string, argumentos ...any) pgx.Row {
	return banco.Dono.QueryRow(context.Background(), sql, argumentos...)
}

func (l *loja) executar(sql string, argumentos ...any) {
	l.t.Helper()
	_, err := banco.Dono.Exec(context.Background(), sql, argumentos...)
	require.NoError(l.t, err)
}

// outroCodigo devolve um código de 6 dígitos diferente do certo.
func outroCodigo(certo string) string {
	if certo == "000000" {
		return "000001"
	}
	return "000000"
}

// cadastrar faz as duas etapas e devolve o navegador já logado.
func (l *loja) cadastrar(nome, endereco, senha string) *navegador {
	l.t.Helper()
	n := l.navegador()
	r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": nome, "email": endereco, "senha": senha, "turnstile_token": tokenHumano})
	require.Equal(l.t, http.StatusAccepted, r.status, r.Message)
	r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": endereco, "codigo": l.codigoNoEmail(endereco)})
	require.Equal(l.t, http.StatusOK, r.status, r.Message)
	return n
}

func (n *navegador) entrar(endereco, senha string) resposta {
	return n.pedir(http.MethodPost, "/api/v1/auth/login", gin.H{"email": endereco, "senha": senha, "turnstile_token": tokenHumano})
}

// ---------- cadastro ----------

// RN-004: duas etapas. Na primeira nasce pendente e recebe o código; na segunda, entra.
func TestCadastroEmDuasEtapas(t *testing.T) {
	l := novaLoja(t)
	n := l.navegador()

	r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "  Ana   Souza ", "email": "Ana@Exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano})
	require.Equal(t, http.StatusAccepted, r.status, r.Message)
	assert.JSONEq(t, `{"reenvio_em_segundos":60,"validade_em_minutos":15}`, string(r.Data))

	var nome, endereco, status, senhaHash string
	require.NoError(t, l.consultar(`SELECT nome, email, status, senha_hash FROM usuario`).Scan(&nome, &endereco, &status, &senhaHash))
	assert.Equal(t, "Ana Souza", nome)
	assert.Equal(t, "Ana@Exemplo.com", endereco)
	assert.Equal(t, "PENDENTE_VERIFICACAO", status)
	assert.True(t, strings.HasPrefix(senhaHash, "$argon2id$"), "RN-003: a senha nunca fica em claro")

	codigo := l.codigoNoEmail("ana@exemplo.com")
	var codigoHash string
	require.NoError(t, l.consultar(`SELECT codigo_hash FROM codigo_verificacao`).Scan(&codigoHash))
	assert.NotContains(t, codigoHash, codigo, "RN-005: o código é guardado como HMAC")

	// Pendente não faz login por senha (RN-004).
	r = n.entrar("ana@exemplo.com", senhaBoa)
	assert.Equal(t, http.StatusForbidden, r.status)
	assert.Equal(t, "ERR_EMAIL_NAO_VERIFICADO", r.codigo())

	r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": codigo})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	s := r.sessao(t)
	assert.NotEmpty(t, s.AccessToken)
	assert.Equal(t, 900, s.ExpiraEmSegundos, "RN-011: 15 minutos")
	assert.Equal(t, "Ana Souza", s.Usuario.Nome)
	assert.Equal(t, "CLIENTE", s.Usuario.Papel)
	assert.True(t, s.Usuario.TemSenha)
	assert.Equal(t, "no-store", r.cabecalho.Get("Cache-Control"))

	var verificado bool
	require.NoError(t, l.consultar(`SELECT status, email_verificado_em IS NOT NULL FROM usuario`).Scan(&status, &verificado))
	assert.Equal(t, "ATIVO", status)
	assert.True(t, verificado)

	// O código é de uso único (RN-005).
	r = l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": codigo})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
}

// docs/features/acesso.md: os dois cookies são HttpOnly e SameSite=Strict, cada um no caminho
// dele, e o corpo da resposta não leva o refresh.
func TestCookiesDaSessao(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	refresh, fingerprint := n.cookies["hb3d_refresh"], n.cookies["hb3d_fgp"]
	require.NotNil(t, refresh)
	require.NotNil(t, fingerprint)
	assert.Equal(t, "/api/v1/auth", refresh.Path)
	assert.Equal(t, "/api/v1", fingerprint.Path)
	for _, cookie := range []*http.Cookie{refresh, fingerprint} {
		assert.True(t, cookie.HttpOnly, cookie.Name)
		assert.Equal(t, http.SameSiteStrictMode, cookie.SameSite, cookie.Name)
		assert.Equal(t, 30*24*60*60, cookie.MaxAge, cookie.Name)
	}

	// Nenhuma credencial em claro no banco.
	var refreshHash, fingerprintHash string
	require.NoError(t, l.consultar(`SELECT refresh_hash, fingerprint_hash FROM sessao`).Scan(&refreshHash, &fingerprintHash))
	assert.NotEqual(t, refresh.Value, refreshHash)
	assert.NotEqual(t, fingerprint.Value, fingerprintHash)
}

// RN-002: a resposta lista tudo o que falta, no campo da senha.
func TestCadastroComSenhaFraca(t *testing.T) {
	l := novaLoja(t)

	r := l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana Souza", "email": "ana@exemplo.com", "senha": "fraca", "turnstile_token": tokenHumano})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_SENHA_FRACA", r.codigo())
	assert.Equal(t, "Falta: pelo menos 8 caracteres, letra maiúscula, número, caractere especial", r.campos(t)["senha"])

	var usuarios int
	require.NoError(t, l.consultar(`SELECT count(*) FROM usuario`).Scan(&usuarios))
	assert.Zero(t, usuarios)
}

func TestCadastroValidaOsCampos(t *testing.T) {
	l := novaLoja(t)

	r := l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana", "email": "ana@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Equal(t, "Informe nome e sobrenome", r.campos(t)["nome"], "RN-020")

	r = l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana Souza", "email": "nao-e-email", "senha": senhaBoa, "turnstile_token": tokenHumano})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.Equal(t, "E-mail inválido", r.campos(t)["email"])
}

// RN-006: o cadastro responde igual quando o e-mail já tem conta. Só o dono fica sabendo, por
// e-mail, e nada muda na conta dele.
func TestCadastroComEmailQueJaTemContaRespondeIgual(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	// Passados os 60 segundos do reenvio, que valem para qualquer e-mail (RN-005).
	l.relogio.Adiantar(61 * time.Second)

	novo := l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Lucas Lima", "email": "lucas@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano})
	repetido := l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Outra Pessoa", "email": "ANA@exemplo.com", "senha": outraSenhaBoa, "turnstile_token": tokenHumano})

	assert.Equal(t, novo.status, repetido.status)
	assert.Equal(t, novo.Message, repetido.Message)
	assert.JSONEq(t, string(novo.Data), string(repetido.Data))

	assert.Equal(t, 1, l.emails("ana@exemplo.com", "CONTA_EXISTENTE"))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "CODIGO_CADASTRO"), "só o código do cadastro original")

	// A senha de quem já tinha conta continua valendo, e a nova não entra.
	assert.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", senhaBoa).status)
	assert.Equal(t, http.StatusUnauthorized, l.navegador().entrar("ana@exemplo.com", outraSenhaBoa).status)

	// A segunda etapa também não conta nada: responde como código errado.
	r := l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": "123456"})
	assert.Equal(t, "ERR_CODIGO_INVALIDO", r.codigo())
	r = l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ninguem@exemplo.com", "codigo": "123456"})
	assert.Equal(t, "ERR_CODIGO_INVALIDO", r.codigo())
}

// Quem repete o cadastro antes de verificar recomeça com o último nome e a última senha.
func TestCadastroPendenteRefeito(t *testing.T) {
	l := novaLoja(t)
	n := l.navegador()
	corpo := func(nome, senha string) gin.H {
		return gin.H{"nome": nome, "email": "ana@exemplo.com", "senha": senha, "turnstile_token": tokenHumano}
	}

	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/cadastro", corpo("Ana Souza", senhaBoa)).status)
	primeiro := l.codigoNoEmail("ana@exemplo.com")

	// RN-005: reenvio só depois de 60 segundos.
	r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro", corpo("Ana Souza", senhaBoa))
	assert.Equal(t, http.StatusTooManyRequests, r.status)
	assert.Equal(t, "ERR_REENVIO_CEDO_DEMAIS", r.codigo())

	l.relogio.Adiantar(61 * time.Second)
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/cadastro", corpo("Ana Souza Lima", outraSenhaBoa)).status)
	segundo := l.codigoNoEmail("ana@exemplo.com")

	var usuarios int
	require.NoError(t, l.consultar(`SELECT count(*) FROM usuario`).Scan(&usuarios))
	assert.Equal(t, 1, usuarios)

	if primeiro != segundo {
		// RN-005: pedir um código novo invalida o anterior.
		r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": primeiro})
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	}
	r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": segundo})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, "Ana Souza Lima", r.sessao(t).Usuario.Nome)
	assert.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", outraSenhaBoa).status)
}

// ---------- verificação humana ----------

// RN-158: sem token válido do Turnstile, a requisição é recusada antes de qualquer outra regra.
func TestFormulariosPublicosExigemVerificacaoHumana(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	casos := map[string]gin.H{
		"/api/v1/auth/cadastro":                 {"nome": "Lucas Lima", "email": "lucas@exemplo.com", "senha": "fraca"},
		"/api/v1/auth/cadastro/reenviar-codigo": {"email": "lucas@exemplo.com"},
		"/api/v1/auth/login":                    {"email": "ana@exemplo.com", "senha": senhaBoa},
		"/api/v1/auth/codigo":                   {"email": "ana@exemplo.com"},
	}
	for caminho, corpo := range casos {
		r := l.navegador().pedir(http.MethodPost, caminho, corpo)
		assert.Equal(t, http.StatusUnprocessableEntity, r.status, caminho)
		assert.Equal(t, "ERR_VERIFICACAO_HUMANA", r.codigo(), caminho)

		corpo["turnstile_token"] = "token-inventado"
		r = l.navegador().pedir(http.MethodPost, caminho, corpo)
		assert.Equal(t, "ERR_VERIFICACAO_HUMANA", r.codigo(), caminho)
	}
	assert.Zero(t, l.emails("ana@exemplo.com", "CODIGO_ACESSO"))
}

// ---------- código ----------

// RN-005: a tentativa errada é gravada antes de o erro sair, e a quinta mata o código.
func TestCodigoMorreDepoisDeCincoErros(t *testing.T) {
	l := novaLoja(t)
	n := l.navegador()
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana Souza", "email": "ana@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano}).status)
	certo := l.codigoNoEmail("ana@exemplo.com")
	errado := gin.H{"email": "ana@exemplo.com", "codigo": outroCodigo(certo)}

	for tentativa := 1; tentativa <= 4; tentativa++ {
		r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", errado)
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
		assert.Equal(t, "ERR_CODIGO_INVALIDO", r.codigo())
		assert.NotEmpty(t, r.campos(t)["codigo"])

		var gravadas int
		require.NoError(t, l.consultar(`SELECT tentativas FROM codigo_verificacao`).Scan(&gravadas))
		assert.Equal(t, tentativa, gravadas, "a contagem sobrevive ao erro")
	}

	r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", errado)
	assert.Equal(t, "ERR_CODIGO_EXPIRADO", r.codigo(), "na quinta o código morre")

	r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": certo})
	assert.Equal(t, "ERR_CODIGO_EXPIRADO", r.codigo(), "nem o código certo ressuscita")

	// A tela oferece outro: o reenvio manda um código novo, que funciona.
	l.relogio.Adiantar(61 * time.Second)
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/cadastro/reenviar-codigo", gin.H{"email": "ana@exemplo.com", "turnstile_token": tokenHumano}).status)
	r = n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": l.codigoNoEmail("ana@exemplo.com")})
	assert.Equal(t, http.StatusOK, r.status, r.Message)
}

// RN-005: o código vale 15 minutos.
func TestCodigoVencido(t *testing.T) {
	l := novaLoja(t)
	n := l.navegador()
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana Souza", "email": "ana@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano}).status)
	codigo := l.codigoNoEmail("ana@exemplo.com")

	l.relogio.Adiantar(15*time.Minute + time.Second)
	r := n.pedir(http.MethodPost, "/api/v1/auth/cadastro/verificar", gin.H{"email": "ana@exemplo.com", "codigo": codigo})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_CODIGO_EXPIRADO", r.codigo())
}

func TestCodigoComFormatoErradoEhValidacao(t *testing.T) {
	l := novaLoja(t)

	r := l.navegador().pedir(http.MethodPost, "/api/v1/auth/codigo/verificar", gin.H{"email": "ana@exemplo.com", "codigo": "12ab"})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["codigo"])
}

// RN-006: pedir código responde igual exista ou não o e-mail, inclusive no limite de reenvio.
func TestPedirCodigoNaoRevelaSeOEmailExiste(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	pedirCodigo := func(endereco string) resposta {
		return l.navegador().pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": endereco, "turnstile_token": tokenHumano})
	}

	existe, naoExiste := pedirCodigo("ana@exemplo.com"), pedirCodigo("ninguem@exemplo.com")
	assert.Equal(t, http.StatusAccepted, existe.status)
	assert.Equal(t, existe.status, naoExiste.status)
	assert.Equal(t, existe.Message, naoExiste.Message)
	assert.JSONEq(t, string(existe.Data), string(naoExiste.Data))
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "CODIGO_ACESSO"))
	assert.Zero(t, l.emails("ninguem@exemplo.com", "CODIGO_ACESSO"), "nada chega para quem não tem conta")

	// Os 60 segundos valem para os dois, sem diferenciar maiúscula.
	existe, naoExiste = pedirCodigo("ANA@exemplo.com"), pedirCodigo("Ninguem@exemplo.com")
	for _, r := range []resposta{existe, naoExiste} {
		assert.Equal(t, http.StatusTooManyRequests, r.status)
		assert.Equal(t, "ERR_REENVIO_CEDO_DEMAIS", r.codigo())
		assert.NotEmpty(t, r.cabecalho.Get("Retry-After"))
	}
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "CODIGO_ACESSO"))
}

// ---------- login ----------

// RN-007: e-mail inexistente e senha errada devolvem a mesma resposta.
func TestLoginNaoDizOQueEstaErrado(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	senhaErrada := l.navegador().entrar("ana@exemplo.com", outraSenhaBoa)
	semConta := l.navegador().entrar("ninguem@exemplo.com", senhaBoa)

	assert.Equal(t, http.StatusUnauthorized, senhaErrada.status)
	assert.Equal(t, "ERR_CREDENCIAIS_INVALIDAS", senhaErrada.codigo())
	assert.Equal(t, senhaErrada.status, semConta.status)
	assert.Equal(t, senhaErrada.codigo(), semConta.codigo())
	assert.Equal(t, senhaErrada.Message, semConta.Message)

	// Usuário bloqueado pelo admin também (RN-007).
	l.executar(`UPDATE usuario SET status = 'BLOQUEADO'`)
	bloqueado := l.navegador().entrar("ana@exemplo.com", senhaBoa)
	assert.Equal(t, senhaErrada.codigo(), bloqueado.codigo())
	assert.Equal(t, senhaErrada.Message, bloqueado.Message)
}

// RN-008: cinco senhas erradas bloqueiam por 15 minutos, e entrar com código desfaz o bloqueio.
func TestBloqueioDoLoginPorSenha(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	for i := 0; i < 5; i++ {
		assert.Equal(t, "ERR_CREDENCIAIS_INVALIDAS", l.navegador().entrar("ana@exemplo.com", outraSenhaBoa).codigo())
	}
	var bloqueada bool
	require.NoError(t, l.consultar(`SELECT senha_bloqueada_ate IS NOT NULL FROM usuario`).Scan(&bloqueada))
	require.True(t, bloqueada)

	sexta := l.navegador().entrar("ana@exemplo.com", senhaBoa)
	assert.Equal(t, http.StatusUnauthorized, sexta.status, "a sexta, mesmo certa, é recusada")
	assert.Equal(t, "ERR_CREDENCIAIS_INVALIDAS", sexta.codigo(), "com a mesma mensagem")

	// Entrar com código funciona e desfaz o bloqueio.
	n := l.navegador()
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": "ana@exemplo.com", "turnstile_token": tokenHumano}).status)
	r := n.pedir(http.MethodPost, "/api/v1/auth/codigo/verificar", gin.H{"email": "ana@exemplo.com", "codigo": l.codigoNoEmail("ana@exemplo.com")})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", senhaBoa).status)
}

func TestBloqueioDaSenhaTerminaSozinho(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	for i := 0; i < 5; i++ {
		l.navegador().entrar("ana@exemplo.com", outraSenhaBoa)
	}

	l.relogio.Adiantar(15*time.Minute + time.Second)
	assert.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", senhaBoa).status)
}

// O acerto zera a contagem (RN-008): quatro erros, um acerto e mais quatro erros não bloqueiam.
func TestAcertoZeraAContagemDeSenhasErradas(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	for rodada := 0; rodada < 2; rodada++ {
		for i := 0; i < 4; i++ {
			l.navegador().entrar("ana@exemplo.com", outraSenhaBoa)
		}
		assert.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", senhaBoa).status)
	}
}

// RN-004 e RN-007: só quem acerta a senha fica sabendo que falta verificar o e-mail.
func TestLoginDeCadastroPendente(t *testing.T) {
	l := novaLoja(t)
	require.Equal(t, http.StatusAccepted, l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Ana Souza", "email": "ana@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano}).status)

	assert.Equal(t, "ERR_CREDENCIAIS_INVALIDAS", l.navegador().entrar("ana@exemplo.com", outraSenhaBoa).codigo())
	assert.Equal(t, "ERR_EMAIL_NAO_VERIFICADO", l.navegador().entrar("ana@exemplo.com", senhaBoa).codigo())

	// Pendente não entra com código de acesso: o caminho dele é concluir o cadastro.
	require.Equal(t, http.StatusAccepted, l.navegador().pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": "ana@exemplo.com", "turnstile_token": tokenHumano}).status)
	assert.Zero(t, l.emails("ana@exemplo.com", "CODIGO_ACESSO"))
}

// RN-009 e RN-010: a conta criada numa compra não tem senha. O login avisa, a pessoa entra com
// código, o e-mail fica verificado e ela define a senha sem informar a atual.
func TestContaSemSenhaEntraComCodigoEDefineASenha(t *testing.T) {
	l := novaLoja(t)
	l.executar(`INSERT INTO usuario (id, nome, email, status, origem) VALUES ($1, 'Marina Costa', 'marina@exemplo.com', 'ATIVO', 'CHECKOUT')`, domain.NovoID())

	r := l.navegador().entrar("marina@exemplo.com", senhaBoa)
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_CONTA_SEM_SENHA", r.codigo())

	n := l.navegador()
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": "marina@exemplo.com", "turnstile_token": tokenHumano}).status)
	r = n.pedir(http.MethodPost, "/api/v1/auth/codigo/verificar", gin.H{"email": "marina@exemplo.com", "codigo": l.codigoNoEmail("marina@exemplo.com")})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.False(t, r.sessao(t).Usuario.TemSenha)

	var verificado bool
	require.NoError(t, l.consultar(`SELECT email_verificado_em IS NOT NULL FROM usuario`).Scan(&verificado))
	assert.True(t, verificado, "RN-010: entrar com código verifica o e-mail")

	r = n.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"nova_senha": "fraca"})
	assert.Equal(t, "ERR_SENHA_FRACA", r.codigo())
	assert.Contains(t, r.campos(t)["nova_senha"], "Falta:", "a lista aparece no campo que a tela tem")

	r = n.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"nova_senha": senhaBoa})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Contains(t, string(r.Data), `"tem_senha":true`)
	assert.Equal(t, http.StatusOK, l.navegador().entrar("marina@exemplo.com", senhaBoa).status)
}

// ---------- troca de senha ----------

// RN-009: depois de entrar com código, a senha nova dispensa a atual por 15 minutos, uma vez.
func TestTrocaDeSenhaSemAAtualSoNaJanelaDoCodigo(t *testing.T) {
	l := novaLoja(t)
	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	entrarComCodigo := func() *navegador {
		n := l.navegador()
		l.relogio.Adiantar(61 * time.Second)
		require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": "ana@exemplo.com", "turnstile_token": tokenHumano}).status)
		r := n.pedir(http.MethodPost, "/api/v1/auth/codigo/verificar", gin.H{"email": "ana@exemplo.com", "codigo": l.codigoNoEmail("ana@exemplo.com")})
		require.Equal(t, http.StatusOK, r.status, r.Message)
		return n
	}

	n := entrarComCodigo()
	r := n.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"nova_senha": outraSenhaBoa})
	require.Equal(t, http.StatusOK, r.status, r.Message)

	// A janela vale para uma troca: a segunda já pede a atual.
	r = n.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"nova_senha": senhaBoa})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_SENHA_ATUAL_INCORRETA", r.codigo())
	assert.NotEmpty(t, r.campos(t)["senha_atual"])

	// Passados os 15 minutos, quem entrou com código também precisa da atual.
	n = entrarComCodigo()
	l.relogio.Adiantar(14*time.Minute + 50*time.Second)
	n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	l.relogio.Adiantar(20 * time.Second)
	r = n.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"nova_senha": senhaBoa})
	assert.Equal(t, "ERR_SENHA_ATUAL_INCORRETA", r.codigo())
}

// RN-013: trocar a senha encerra todas as outras sessões, e só elas.
func TestTrocaDeSenhaEncerraAsOutrasSessoes(t *testing.T) {
	l := novaLoja(t)
	computador := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	celular := l.navegador()
	require.Equal(t, http.StatusOK, celular.entrar("ana@exemplo.com", senhaBoa).status)

	r := computador.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": "Errada@123", "nova_senha": outraSenhaBoa})
	assert.Equal(t, "ERR_SENHA_ATUAL_INCORRETA", r.codigo())

	r = computador.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": senhaBoa, "nova_senha": outraSenhaBoa})
	require.Equal(t, http.StatusOK, r.status, r.Message)

	// A sessão que trocou continua; a outra cai no próximo clique.
	assert.Equal(t, http.StatusOK, computador.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": outraSenhaBoa, "nova_senha": senhaBoa}).status)
	r = celular.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": senhaBoa, "nova_senha": outraSenhaBoa})
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_SESSAO_REVOGADA", r.codigo())
	assert.Equal(t, "ERR_SESSAO_REVOGADA", celular.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).codigo())

	var motivo string
	require.NoError(t, l.consultar(`SELECT motivo_revogacao FROM sessao WHERE revogada_em IS NOT NULL LIMIT 1`).Scan(&motivo))
	assert.Equal(t, "SENHA_ALTERADA", motivo)
}

// ---------- sessão ----------

// RN-013: várias sessões ao mesmo tempo, e sair encerra só a atual.
func TestVariasSessoesESairDeUma(t *testing.T) {
	l := novaLoja(t)
	computador := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	celular := l.navegador()
	require.Equal(t, http.StatusOK, celular.entrar("ana@exemplo.com", senhaBoa).status)
	tokenDoCelular := celular.token

	r := celular.pedir(http.MethodPost, "/api/v1/auth/logout", nil)
	assert.Equal(t, http.StatusOK, r.status)
	assert.Empty(t, celular.cookies, "o logout apaga os cookies")

	// O token de acesso da sessão encerrada não autoriza mais nada (RN-011).
	celular.token = tokenDoCelular
	assert.Equal(t, http.StatusUnauthorized, celular.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": senhaBoa, "nova_senha": outraSenhaBoa}).status)

	// A outra sessão segue viva.
	assert.Equal(t, http.StatusOK, computador.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)

	// Sair é idempotente, com ou sem cookie.
	assert.Equal(t, http.StatusOK, celular.pedir(http.MethodPost, "/api/v1/auth/logout", nil).status)
	assert.Equal(t, http.StatusOK, l.navegador().pedir(http.MethodPost, "/api/v1/auth/logout", nil).status)
}

// RN-012: cada renovação troca o refresh, e o anterior que reaparece encerra a sessão e avisa
// a pessoa por e-mail.
func TestRefreshRotativoEDeteccaoDeReuso(t *testing.T) {
	l := novaLoja(t)
	vitima := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	// O ladrão copia os cookies antes da renovação.
	ladrao := l.navegador()
	for nome, cookie := range vitima.cookies {
		copia := *cookie
		ladrao.cookies[nome] = &copia
	}
	refreshAntigo := vitima.cookies["hb3d_refresh"].Value

	r := vitima.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.NotEqual(t, refreshAntigo, vitima.cookies["hb3d_refresh"].Value, "o refresh é trocado a cada renovação")
	assert.Equal(t, "Ana Souza", r.sessao(t).Usuario.Nome)

	// Passada a tolerância de RN-012, o refresh anterior só pode ser cópia.
	l.relogio.Adiantar(domain.ToleranciaDoRefreshAnterior)
	r = ladrao.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_SESSAO_REVOGADA", r.codigo())
	assert.Empty(t, ladrao.cookies, "o cookie que não serve mais sai do navegador")

	var motivo string
	require.NoError(t, l.consultar(`SELECT motivo_revogacao FROM sessao`).Scan(&motivo))
	assert.Equal(t, "REUSO_DE_REFRESH", motivo)
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "SESSAO_SUSPEITA"))

	// A sessão caiu para os dois: nem o refresh novo nem o token de acesso valem.
	assert.Equal(t, "ERR_SESSAO_REVOGADA", vitima.pedir(http.MethodPut, "/api/v1/sessao/senha", gin.H{"senha_atual": senhaBoa, "nova_senha": outraSenhaBoa}).codigo())
	assert.Equal(t, "ERR_SESSAO_REVOGADA", vitima.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).codigo())
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "SESSAO_SUSPEITA"), "um aviso só")
}

// RN-012: a troca pode acontecer sem a resposta chegar ao navegador (recarga, aba fechada).
// Ele manda o refresh anterior logo depois: a sessão fica de pé e ninguém é avisado de roubo.
func TestRefreshAnteriorLogoDepoisDaTrocaETolerado(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	// A resposta da renovação se perde: o navegador fica com os cookies antigos.
	antigos := map[string]http.Cookie{}
	for nome, cookie := range n.cookies {
		antigos[nome] = *cookie
	}
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)
	novo := n.cookies["hb3d_refresh"].Value
	for nome, cookie := range antigos {
		copia := cookie
		n.cookies[nome] = &copia
	}

	l.relogio.Adiantar(domain.ToleranciaDoRefreshAnterior - time.Second)
	r := n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_NAO_AUTENTICADO", r.codigo(), "o cookie antigo não vale, mas não é tratado como roubo")

	var revogadas int
	require.NoError(t, l.consultar(`SELECT count(*) FROM sessao WHERE revogada_em IS NOT NULL`).Scan(&revogadas))
	assert.Zero(t, revogadas, "a sessão continua de pé")
	assert.Zero(t, l.emails("ana@exemplo.com", "SESSAO_SUSPEITA"))

	// Quem tem o refresh atual segue renovando.
	outro := l.navegador()
	outro.cookies["hb3d_refresh"] = &http.Cookie{Name: "hb3d_refresh", Value: novo, Path: "/api/v1/auth"}
	fgp := antigos["hb3d_fgp"]
	outro.cookies["hb3d_fgp"] = &fgp
	assert.Equal(t, http.StatusOK, outro.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)
}

// RN-012: a tolerância vale só para o mesmo navegador. O refresh anterior com outro
// fingerprint é roubo mesmo logo depois da troca.
func TestRefreshAnteriorDeOutroNavegadorNaoETolerado(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	refreshAntigo := n.cookies["hb3d_refresh"].Value
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)

	ladrao := l.navegador()
	ladrao.cookies["hb3d_refresh"] = &http.Cookie{Name: "hb3d_refresh", Value: refreshAntigo, Path: "/api/v1/auth"}
	ladrao.cookies["hb3d_fgp"] = &http.Cookie{Name: "hb3d_fgp", Value: "de-outro-navegador", Path: "/api/v1"}
	assert.Equal(t, "ERR_SESSAO_REVOGADA", ladrao.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).codigo())
	assert.Equal(t, 1, l.emails("ana@exemplo.com", "SESSAO_SUSPEITA"))
}

func TestRefreshSemCookieOuComCookieInventado(t *testing.T) {
	l := novaLoja(t)

	r := l.navegador().pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_NAO_AUTENTICADO", r.codigo())

	n := l.navegador()
	n.cookies["hb3d_refresh"] = &http.Cookie{Name: "hb3d_refresh", Value: "inventado", Path: "/api/v1/auth"}
	n.cookies["hb3d_fgp"] = &http.Cookie{Name: "hb3d_fgp", Value: "inventado", Path: "/api/v1"}
	assert.Equal(t, "ERR_NAO_AUTENTICADO", n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).codigo())
}

// RN-011: o refresh sem o fingerprint do mesmo navegador não renova nada.
func TestRefreshExigeOFingerprintDoMesmoNavegador(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	n.cookies["hb3d_fgp"].Value = "de-outro-navegador"
	assert.Equal(t, "ERR_NAO_AUTENTICADO", n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).codigo())
}

// RN-012: a sessão vale 30 dias a partir do último uso.
func TestSessaoVenceEm30DiasSemUso(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	l.relogio.Adiantar(29 * 24 * time.Hour)
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status, "o uso renova os 30 dias")
	l.relogio.Adiantar(29 * 24 * time.Hour)
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)

	l.relogio.Adiantar(30*24*time.Hour + time.Second)
	r := n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_SESSAO_EXPIRADA", r.codigo())
}

// RN-011: token copiado sem o cookie de fingerprint não serve, e token vencido pede renovação.
func TestTokenDeAcessoExigeFingerprintEValidade(t *testing.T) {
	l := novaLoja(t)
	n := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	trocar := gin.H{"senha_atual": senhaBoa, "nova_senha": outraSenhaBoa}

	copiado := l.navegador()
	copiado.token = n.token
	r := copiado.pedir(http.MethodPut, "/api/v1/sessao/senha", trocar)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_NAO_AUTENTICADO", r.codigo())

	semToken := l.navegador()
	assert.Equal(t, "ERR_NAO_AUTENTICADO", semToken.pedir(http.MethodPut, "/api/v1/sessao/senha", trocar).codigo())
	semToken.token = "isto.nao.eh-um-token"
	assert.Equal(t, "ERR_NAO_AUTENTICADO", semToken.pedir(http.MethodPut, "/api/v1/sessao/senha", trocar).codigo())

	l.relogio.Adiantar(15*time.Minute + time.Second)
	r = n.pedir(http.MethodPut, "/api/v1/sessao/senha", trocar)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_SESSAO_EXPIRADA", r.codigo(), "o cliente renova e repete")

	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)
	assert.Equal(t, http.StatusOK, n.pedir(http.MethodPut, "/api/v1/sessao/senha", trocar).status)
}

// ---------- admin ----------

// RN-014 e RN-015: /admin exige o papel, que é lido do banco a cada requisição.
func TestRotasDeAdmin(t *testing.T) {
	l := novaLoja(t)
	cliente := l.cadastrar("Lucas Lima", "lucas@exemplo.com", senhaBoa)
	admin := l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)

	resultado, err := l.servico.CriarAdmin(context.Background(), "", "ana@exemplo.com")
	require.NoError(t, err)
	assert.Equal(t, acesso.AdminPromovido, resultado)

	r := l.navegador().pedir(http.MethodGet, "/api/v1/admin/sessao", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
	assert.Equal(t, "ERR_NAO_AUTENTICADO", r.codigo())

	r = cliente.pedir(http.MethodGet, "/api/v1/admin/sessao", nil)
	assert.Equal(t, http.StatusForbidden, r.status)
	assert.Equal(t, "ERR_SEM_PERMISSAO", r.codigo())

	// A promoção vale sem novo login: o papel não está no token.
	r = admin.pedir(http.MethodGet, "/api/v1/admin/sessao", nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Contains(t, string(r.Data), `"papel":"ADMIN"`)

	// E o rebaixamento vale na próxima requisição, com o mesmo token.
	l.executar(`UPDATE usuario SET papel = 'CLIENTE' WHERE email = 'ana@exemplo.com'`)
	r = admin.pedir(http.MethodGet, "/api/v1/admin/sessao", nil)
	assert.Equal(t, http.StatusForbidden, r.status)
	assert.Equal(t, "ERR_SEM_PERMISSAO", r.codigo())
}

// RN-015: o comando cria a conta sem senha, e a pessoa entra com código. Toda mudança de papel
// vai para a trilha de auditoria (RN-140).
func TestCriarAdmin(t *testing.T) {
	l := novaLoja(t)
	ctx := context.Background()

	_, err := l.servico.CriarAdmin(ctx, "Ana", "ana@exemplo.com")
	var deValidacao *domain.ErroDeValidacao
	require.ErrorAs(t, err, &deValidacao, "conta nova exige nome e sobrenome")

	resultado, err := l.servico.CriarAdmin(ctx, "Ana Souza", "ana@exemplo.com")
	require.NoError(t, err)
	assert.Equal(t, acesso.AdminCriado, resultado)

	resultado, err = l.servico.CriarAdmin(ctx, "", "ANA@exemplo.com")
	require.NoError(t, err)
	assert.Equal(t, acesso.AdminJaExistia, resultado)

	var papel, status string
	var semSenha bool
	require.NoError(t, l.consultar(`SELECT papel, status, senha_hash IS NULL FROM usuario`).Scan(&papel, &status, &semSenha))
	assert.Equal(t, "ADMIN", papel)
	assert.Equal(t, "ATIVO", status)
	assert.True(t, semSenha)

	var acao, origem, alteracoes string
	require.NoError(t, l.consultar(`SELECT acao, origem, alteracoes::text FROM evento_auditoria`).Scan(&acao, &origem, &alteracoes))
	assert.Equal(t, "CRIAR", acao)
	assert.Equal(t, "SISTEMA", origem)
	assert.JSONEq(t, `{"papel":{"de":null,"para":"ADMIN"}}`, alteracoes)

	// O primeiro acesso é pelo código.
	n := l.navegador()
	require.Equal(t, http.StatusAccepted, n.pedir(http.MethodPost, "/api/v1/auth/codigo", gin.H{"email": "ana@exemplo.com", "turnstile_token": tokenHumano}).status)
	require.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/auth/codigo/verificar", gin.H{"email": "ana@exemplo.com", "codigo": l.codigoNoEmail("ana@exemplo.com")}).status)
	assert.Equal(t, http.StatusOK, n.pedir(http.MethodGet, "/api/v1/admin/sessao", nil).status)
}

// ---------- limite e faxina ----------

// RN-154: as rotas de /auth têm um teto mais baixo que o global.
func TestLimiteProprioDasRotasDeAuth(t *testing.T) {
	l := novaLojaComLimite(t, 2)
	n := l.navegador()

	for i := 0; i < 2; i++ {
		assert.Equal(t, http.StatusUnauthorized, n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil).status)
	}
	r := n.pedir(http.MethodPost, "/api/v1/auth/refresh", nil)
	assert.Equal(t, http.StatusTooManyRequests, r.status)
	assert.Equal(t, "ERR_LIMITE_DE_REQUISICOES", r.codigo())

	// Fora de /auth vale o teto global.
	assert.Equal(t, http.StatusOK, n.pedir(http.MethodGet, "/health", nil).status)
}

// docs/base/stack.md: o worker apaga códigos e sessões que já não servem e os cadastros que
// não foram verificados em 7 dias.
func TestFaxinaDoWorker(t *testing.T) {
	l := novaLoja(t)
	ctx := context.Background()
	faxina := acesso.NewFaxina(postgres.NewAcessoRepo(banco.App))

	l.cadastrar("Ana Souza", "ana@exemplo.com", senhaBoa)
	require.Equal(t, http.StatusOK, l.navegador().entrar("ana@exemplo.com", senhaBoa).status)
	require.Equal(t, http.StatusAccepted, l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Lucas Lima", "email": "lucas@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano}).status)
	require.Equal(t, http.StatusAccepted, l.navegador().pedir(http.MethodPost, "/api/v1/auth/cadastro", gin.H{"nome": "Bruno Reis", "email": "bruno@exemplo.com", "senha": senhaBoa, "turnstile_token": tokenHumano}).status)

	contar := func(tabela string) int {
		var quantos int
		require.NoError(t, l.consultar(`SELECT count(*) FROM `+tabela).Scan(&quantos))
		return quantos
	}

	// Nada venceu ainda: a faxina não toca em nada.
	require.NoError(t, faxina.LimparCodigos(ctx))
	require.NoError(t, faxina.LimparSessoes(ctx))
	require.NoError(t, faxina.ApagarCadastrosPendentes(ctx))
	assert.Equal(t, 3, contar("usuario"))
	assert.Equal(t, 3, contar("codigo_verificacao"))
	assert.Equal(t, 2, contar("sessao"))

	// O código usado da Ana, há dois dias; uma sessão vencida há 31 dias; o cadastro do Lucas,
	// pendente há 8 dias.
	l.executar(`UPDATE codigo_verificacao SET usado_em = now() - interval '2 days' WHERE usado_em IS NOT NULL`)
	l.executar(`UPDATE sessao SET expira_em = now() - interval '31 days' WHERE id = (SELECT id FROM sessao ORDER BY criado_em LIMIT 1)`)
	l.executar(`UPDATE usuario SET criado_em = now() - interval '8 days' WHERE email = 'lucas@exemplo.com'`)

	require.NoError(t, faxina.LimparCodigos(ctx))
	require.NoError(t, faxina.LimparSessoes(ctx))
	require.NoError(t, faxina.ApagarCadastrosPendentes(ctx))

	assert.Equal(t, 1, contar("sessao"))
	assert.Equal(t, 2, contar("usuario"), "o cadastro pendente há 8 dias sai; o de hoje e o ativo ficam")
	assert.Equal(t, 1, contar("codigo_verificacao"), "sobra o código vivo do Bruno: o da Ana venceu e o do Lucas saiu com ele")

	var restantes []string
	linhas, err := banco.Dono.Query(ctx, `SELECT email::text FROM usuario ORDER BY email`)
	require.NoError(t, err)
	restantes, err = pgx.CollectRows(linhas, pgx.RowTo[string])
	require.NoError(t, err)
	assert.Equal(t, []string{"ana@exemplo.com", "bruno@exemplo.com"}, restantes)
}
