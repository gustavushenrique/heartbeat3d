package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMain(m *testing.M) {
	gin.SetMode(gin.TestMode)
	m.Run()
}

type envelope struct {
	Success bool    `json:"success"`
	Message string  `json:"message"`
	Error   *string `json:"error"`
}

func lerEnvelope(t *testing.T, gravador *httptest.ResponseRecorder) envelope {
	t.Helper()
	var e envelope
	require.NoError(t, json.Unmarshal(gravador.Body.Bytes(), &e), "corpo: %s", gravador.Body.String())
	return e
}

func ok(c *gin.Context) { c.String(http.StatusOK, "ok") }

func TestRequestIDVaiParaORespostaEParaOLog(t *testing.T) {
	var saida bytes.Buffer
	registro := slog.New(ComRequestID(slog.NewJSONHandler(&saida, nil)))

	roteador := gin.New()
	roteador.Use(RequestID())
	roteador.GET("/", func(c *gin.Context) {
		registro.InfoContext(c.Request.Context(), "dentro do handler")
		ok(c)
	})

	requisicao := httptest.NewRequest(http.MethodGet, "/", nil)
	// O id informado pelo cliente não é aproveitado.
	requisicao.Header.Set(CabecalhoRequestID, "forjado")
	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, requisicao)

	id := gravador.Header().Get(CabecalhoRequestID)
	_, err := uuid.Parse(id)
	require.NoError(t, err, "o request id é um UUID gerado pelo servidor")

	var linha map[string]any
	require.NoError(t, json.Unmarshal(saida.Bytes(), &linha))
	assert.Equal(t, id, linha["request_id"])
}

func TestLogRegistraSoMetadados(t *testing.T) {
	var saida bytes.Buffer
	anterior := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&saida, nil)))
	t.Cleanup(func() { slog.SetDefault(anterior) })

	roteador := gin.New()
	roteador.Use(Log())
	roteador.POST("/pedidos/:id", ok)

	requisicao := httptest.NewRequest(http.MethodPost, "/pedidos/0014?token=segredo-do-link", strings.NewReader(`{"senha":"Abc123!@"}`))
	requisicao.Header.Set("Authorization", "Bearer token-de-acesso")
	roteador.ServeHTTP(httptest.NewRecorder(), requisicao)

	var linha map[string]any
	require.NoError(t, json.Unmarshal(saida.Bytes(), &linha))
	assert.Equal(t, "requisição atendida", linha["msg"])
	assert.Equal(t, "POST", linha["metodo"])
	assert.Equal(t, "/pedidos/:id", linha["rota"])
	assert.EqualValues(t, http.StatusOK, linha["status"])
	assert.Contains(t, linha, "duracao_ms")
	assert.Contains(t, linha, "ip")

	// Nada do que identifica a pessoa ou dá acesso aparece na linha.
	for _, proibido := range []string{"0014", "segredo-do-link", "Abc123", "token-de-acesso"} {
		assert.NotContains(t, saida.String(), proibido)
	}
}

func TestRecuperacaoTransformaPanicoEm500(t *testing.T) {
	var saida bytes.Buffer
	anterior := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&saida, nil)))
	t.Cleanup(func() { slog.SetDefault(anterior) })

	roteador := gin.New()
	roteador.Use(Recuperacao())
	roteador.GET("/", func(*gin.Context) { panic("índice fora do intervalo") })

	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, httptest.NewRequest(http.MethodGet, "/", nil))

	assert.Equal(t, http.StatusInternalServerError, gravador.Code)
	e := lerEnvelope(t, gravador)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_INTERNO", *e.Error)
	assert.NotContains(t, e.Message, "índice", "o motivo do pânico não vai para o cliente")
	assert.Contains(t, saida.String(), "índice fora do intervalo", "o motivo vai para o log")
}

func TestCORSAceitaSoAOrigemDoFrontEExpoeORetryAfter(t *testing.T) {
	roteador := gin.New()
	roteador.Use(CORS("http://localhost:5173"))
	roteador.GET("/", ok)

	doFront := httptest.NewRequest(http.MethodGet, "/", nil)
	doFront.Header.Set("Origin", "http://localhost:5173")
	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, doFront)

	assert.Equal(t, "http://localhost:5173", gravador.Header().Get("Access-Control-Allow-Origin"))
	assert.Equal(t, "true", gravador.Header().Get("Access-Control-Allow-Credentials"))
	assert.Contains(t, gravador.Header().Get("Access-Control-Expose-Headers"), "Retry-After")

	deFora := httptest.NewRequest(http.MethodGet, "/", nil)
	deFora.Header.Set("Origin", "https://outro-site.example")
	gravador = httptest.NewRecorder()
	roteador.ServeHTTP(gravador, deFora)

	assert.Equal(t, http.StatusForbidden, gravador.Code)
	assert.Empty(t, gravador.Header().Get("Access-Control-Allow-Origin"))
}

// limitadorDeTeste usa um relógio controlado, para o teste não depender do tempo real.
func limitadorDeTeste(t *testing.T, porMinuto int) (*LimitadorPorIP, *time.Time) {
	t.Helper()
	ctx, cancelar := context.WithCancel(context.Background())
	t.Cleanup(cancelar)

	agora := time.Date(2026, 11, 15, 12, 0, 0, 0, time.UTC)
	l := NewLimitadorPorIP(ctx, porMinuto)
	l.agora = func() time.Time { return agora }
	return l, &agora
}

func pedir(roteador http.Handler, ip string) *httptest.ResponseRecorder {
	requisicao := httptest.NewRequest(http.MethodGet, "/", nil)
	requisicao.RemoteAddr = ip + ":40000"
	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, requisicao)
	return gravador
}

func TestLimitePorIPBloqueiaSoQuemPassouDoTeto(t *testing.T) {
	limitador, agora := limitadorDeTeste(t, 60)
	roteador := gin.New()
	require.NoError(t, roteador.SetTrustedProxies(nil))
	roteador.Use(limitador.Middleware())
	roteador.GET("/", ok)

	for i := 0; i < 60; i++ {
		require.Equal(t, http.StatusOK, pedir(roteador, "203.0.113.10").Code, "requisição %d", i+1)
	}

	bloqueada := pedir(roteador, "203.0.113.10")
	assert.Equal(t, http.StatusTooManyRequests, bloqueada.Code)
	assert.Equal(t, "1", bloqueada.Header().Get("Retry-After"), "a 60 por minuto, a próxima ficha chega em 1 segundo")
	e := lerEnvelope(t, bloqueada)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_LIMITE_DE_REQUISICOES", *e.Error)

	// Outro IP não é afetado.
	assert.Equal(t, http.StatusOK, pedir(roteador, "203.0.113.11").Code)

	// Insistir não empurra a liberação para mais longe.
	for i := 0; i < 5; i++ {
		assert.Equal(t, "1", pedir(roteador, "203.0.113.10").Header().Get("Retry-After"))
	}

	// O balde se repõe sozinho: um segundo depois, passa uma requisição.
	*agora = agora.Add(time.Second)
	assert.Equal(t, http.StatusOK, pedir(roteador, "203.0.113.10").Code)
	assert.Equal(t, http.StatusTooManyRequests, pedir(roteador, "203.0.113.10").Code)
}

func TestLimitePorIPUsaOIPRealAtrasDeProxyConfiavel(t *testing.T) {
	limitador, _ := limitadorDeTeste(t, 1)
	roteador := gin.New()
	roteador.RemoteIPHeaders = []string{"CF-Connecting-IP", "X-Forwarded-For"}
	require.NoError(t, roteador.SetTrustedProxies([]string{"172.16.0.0/12"}))
	roteador.Use(limitador.Middleware())
	roteador.GET("/", ok)

	pedirPeloProxy := func(conexao, ipInformado string) int {
		requisicao := httptest.NewRequest(http.MethodGet, "/", nil)
		requisicao.RemoteAddr = conexao + ":40000"
		requisicao.Header.Set("CF-Connecting-IP", ipInformado)
		gravador := httptest.NewRecorder()
		roteador.ServeHTTP(gravador, requisicao)
		return gravador.Code
	}

	// Dois visitantes pelo mesmo proxy confiável: cada um tem o próprio balde.
	assert.Equal(t, http.StatusOK, pedirPeloProxy("172.18.0.5", "198.51.100.1"))
	assert.Equal(t, http.StatusOK, pedirPeloProxy("172.18.0.5", "198.51.100.2"))
	assert.Equal(t, http.StatusTooManyRequests, pedirPeloProxy("172.18.0.5", "198.51.100.1"))

	// Conexão de fora das redes confiáveis: o cabeçalho é ignorado, e trocar o IP informado
	// não dá um balde novo a cada requisição.
	assert.Equal(t, http.StatusOK, pedirPeloProxy("203.0.113.50", "198.51.100.3"))
	assert.Equal(t, http.StatusTooManyRequests, pedirPeloProxy("203.0.113.50", "198.51.100.4"))
}

func TestLimitePorIPEsqueceQuemSumiu(t *testing.T) {
	limitador, agora := limitadorDeTeste(t, 10)
	limitador.reservar("203.0.113.10")
	*agora = agora.Add(9 * time.Minute)
	limitador.reservar("203.0.113.11")

	*agora = agora.Add(2 * time.Minute)
	limitador.limpar()

	assert.NotContains(t, limitador.visitantes, "203.0.113.10")
	assert.Contains(t, limitador.visitantes, "203.0.113.11")
}

func TestLimiteDeCorpo(t *testing.T) {
	roteador := gin.New()
	roteador.Use(LimiteDeCorpo(10, map[string]int64{"/arquivo": 20}))
	ler := func(c *gin.Context) {
		var destino bytes.Buffer
		if _, err := destino.ReadFrom(c.Request.Body); err != nil {
			c.String(http.StatusRequestEntityTooLarge, "leitura interrompida")
			return
		}
		ok(c)
	}
	roteador.POST("/", ler)
	roteador.POST("/arquivo", ler)

	enviarPara := func(rota, corpo string, declararTamanho bool) *httptest.ResponseRecorder {
		requisicao := httptest.NewRequest(http.MethodPost, rota, strings.NewReader(corpo))
		if !declararTamanho {
			requisicao.ContentLength = -1
		}
		gravador := httptest.NewRecorder()
		roteador.ServeHTTP(gravador, requisicao)
		return gravador
	}
	enviar := func(corpo string, declararTamanho bool) *httptest.ResponseRecorder {
		return enviarPara("/", corpo, declararTamanho)
	}

	assert.Equal(t, http.StatusOK, enviar("0123456789", true).Code, "no limite, passa")

	// A rota com arquivo tem o limite próprio, maior que o padrão, e só ela.
	assert.Equal(t, http.StatusOK, enviarPara("/arquivo", "0123456789ABCDEFGHIJ", true).Code)
	assert.Equal(t, http.StatusRequestEntityTooLarge, enviarPara("/arquivo", "0123456789ABCDEFGHIJK", true).Code)

	declarado := enviar("0123456789A", true)
	assert.Equal(t, http.StatusRequestEntityTooLarge, declarado.Code)
	e := lerEnvelope(t, declarado)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_CORPO_GRANDE_DEMAIS", *e.Error)

	// Sem tamanho declarado, quem barra é o leitor limitado.
	assert.Equal(t, "leitura interrompida", enviar("0123456789A", false).Body.String())
}
