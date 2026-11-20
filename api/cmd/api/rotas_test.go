package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
)

type verificadorFixo struct{ erro error }

func (v verificadorFixo) Verificar(context.Context) error { return v.erro }

func configDeTeste() config.Config {
	return config.Config{
		Ambiente:        config.AmbienteDesenvolvimento,
		AppURL:          "http://localhost:5173",
		TrustedProxies:  []string{"127.0.0.1"},
		LimitePorMinuto: 3,
		// Alto de propósito: o teto de /auth tem um teste só dele.
		LimiteAuthPorMinuto:     1000,
		LimiteCEPPorMinuto:      1000,
		LimiteCarrinhoPorMinuto: 1000,
		LimiteFretePorMinuto:    1000,
	}
}

func roteadorDeTeste(t *testing.T, cfg config.Config, armazenamento error) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	ctx, cancelar := context.WithCancel(context.Background())
	t.Cleanup(cancelar)

	roteador, err := novoRoteador(ctx, cfg, dependencias{
		saude: handler.NewSaudeHandler(
			handler.Dependencia{Nome: "banco", Verificador: verificadorFixo{}},
			handler.Dependencia{Nome: "armazenamento", Verificador: verificadorFixo{erro: armazenamento}},
		),
	})
	require.NoError(t, err)
	return roteador
}

type envelope struct {
	Success bool            `json:"success"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
	Error   *string         `json:"error"`
}

func pedir(t *testing.T, roteador http.Handler, requisicao *http.Request) (*httptest.ResponseRecorder, envelope) {
	t.Helper()
	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, requisicao)
	var e envelope
	require.NoError(t, json.Unmarshal(gravador.Body.Bytes(), &e), "toda resposta tem envelope; corpo: %s", gravador.Body.String())
	return gravador, e
}

// O contrato legível por máquina não pode ficar para trás: toda rota registrada está no
// openapi.yaml, e toda rota do arquivo existe (docs/base/stack.md).
func TestRotasEOpenAPIDizemAMesmaCoisa(t *testing.T) {
	carregador := openapi3.NewLoader()
	documento, err := carregador.LoadFromFile(filepath.Join("..", "..", "openapi.yaml"))
	require.NoError(t, err)
	require.NoError(t, documento.Validate(carregador.Context), "o openapi.yaml precisa ser um documento válido")

	parametroDoGin := regexp.MustCompile(`:([A-Za-z_]+)`)
	registradas := map[string]bool{}
	for _, rota := range roteadorDeTeste(t, configDeTeste(), nil).Routes() {
		caminho := parametroDoGin.ReplaceAllString(rota.Path, "{$1}")
		registradas[rota.Method+" "+caminho] = true
	}

	documentadas := map[string]bool{}
	for caminho, item := range documento.Paths.Map() {
		for metodo := range item.Operations() {
			documentadas[strings.ToUpper(metodo)+" "+caminho] = true
		}
	}

	for rota := range registradas {
		assert.Truef(t, documentadas[rota], "rota registrada e ausente do openapi.yaml: %s", rota)
	}
	for rota := range documentadas {
		assert.Truef(t, registradas[rota], "rota do openapi.yaml que a API não registra: %s", rota)
	}
}

func TestHealthEReadyPelaCadeiaCompleta(t *testing.T) {
	roteador := roteadorDeTeste(t, configDeTeste(), nil)

	for _, caminho := range []string{"/health", "/ready"} {
		gravador, e := pedir(t, roteador, httptest.NewRequest(http.MethodGet, caminho, nil))
		assert.Equal(t, http.StatusOK, gravador.Code, caminho)
		assert.True(t, e.Success)
		assert.NotEmpty(t, gravador.Header().Get("X-Request-Id"))
	}
}

func TestReadyComDependenciaForaDoAr(t *testing.T) {
	roteador := roteadorDeTeste(t, configDeTeste(), errors.New("armazenamento fora do ar"))

	gravador, e := pedir(t, roteador, httptest.NewRequest(http.MethodGet, "/ready", nil))
	assert.Equal(t, http.StatusServiceUnavailable, gravador.Code)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_SERVICO_INDISPONIVEL", *e.Error)

	// O processo continua vivo.
	gravador, _ = pedir(t, roteador, httptest.NewRequest(http.MethodGet, "/health", nil))
	assert.Equal(t, http.StatusOK, gravador.Code)
}

func TestRotaDesconhecidaEMetodoErradoRespondemNoEnvelope(t *testing.T) {
	roteador := roteadorDeTeste(t, configDeTeste(), nil)

	for _, requisicao := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/api/v1/nao-existe", nil),
		httptest.NewRequest(http.MethodPost, "/health", nil),
	} {
		gravador, e := pedir(t, roteador, requisicao)
		assert.Equal(t, http.StatusNotFound, gravador.Code)
		require.NotNil(t, e.Error)
		assert.Equal(t, "ERR_ROTA_NAO_ENCONTRADA", *e.Error)
	}
}

// RN-154: o teto vale para todas as rotas, e o navegador precisa conseguir ler o Retry-After.
func TestLimitePorIPNaCadeiaCompleta(t *testing.T) {
	roteador := roteadorDeTeste(t, configDeTeste(), nil)

	doNavegador := func() *http.Request {
		requisicao := httptest.NewRequest(http.MethodGet, "/health", nil)
		requisicao.RemoteAddr = "203.0.113.10:40000"
		requisicao.Header.Set("Origin", "http://localhost:5173")
		return requisicao
	}
	for i := 0; i < 3; i++ {
		gravador, _ := pedir(t, roteador, doNavegador())
		require.Equal(t, http.StatusOK, gravador.Code)
	}

	gravador, e := pedir(t, roteador, doNavegador())
	assert.Equal(t, http.StatusTooManyRequests, gravador.Code)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_LIMITE_DE_REQUISICOES", *e.Error)
	assert.NotEmpty(t, gravador.Header().Get("Retry-After"))
	assert.Contains(t, gravador.Header().Get("Access-Control-Expose-Headers"), "Retry-After",
		"sem expor o cabeçalho, o navegador o esconde do JavaScript")
	assert.Equal(t, "http://localhost:5173", gravador.Header().Get("Access-Control-Allow-Origin"))
}

func TestCorpoGrandeDemaisNaCadeiaCompleta(t *testing.T) {
	roteador := roteadorDeTeste(t, configDeTeste(), nil)

	requisicao := httptest.NewRequest(http.MethodPost, "/api/v1/qualquer", strings.NewReader(strings.Repeat("a", 1<<20+1)))
	gravador, e := pedir(t, roteador, requisicao)

	assert.Equal(t, http.StatusRequestEntityTooLarge, gravador.Code)
	require.NotNil(t, e.Error)
	assert.Equal(t, "ERR_CORPO_GRANDE_DEMAIS", *e.Error)
}

func TestProxiesInvalidosImpedemASubida(t *testing.T) {
	cfg := configDeTeste()
	cfg.TrustedProxies = []string{"não é rede"}
	gin.SetMode(gin.TestMode)

	_, err := novoRoteador(context.Background(), cfg, dependencias{saude: handler.NewSaudeHandler()})
	assert.Error(t, err)
}
