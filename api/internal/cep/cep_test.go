package cep

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func viaCEPFalso(t *testing.T, status int, corpo string) (*ViaCEP, *string) {
	t.Helper()
	caminho := new(string)
	servidor := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*caminho = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(corpo))
	}))
	t.Cleanup(servidor.Close)
	return NewViaCEP(servidor.URL + "/ws/"), caminho
}

func TestViaCEPAchaOEndereco(t *testing.T) {
	viaCEP, caminho := viaCEPFalso(t, http.StatusOK, `{"cep":"38400-000","logradouro":"Rua dos Testes","bairro":"Centro","localidade":"Uberlândia","uf":"mg"}`)

	endereco, err := viaCEP.Buscar(context.Background(), "38400000")
	require.NoError(t, err)
	assert.Equal(t, "/ws/38400000/json/", *caminho)
	assert.Equal(t, Endereco{CEP: "38400000", Logradouro: "Rua dos Testes", Bairro: "Centro", Cidade: "Uberlândia", UF: "MG"}, endereco)
}

// CEP único de cidade pequena vem sem rua nem bairro, e isso não é erro.
func TestViaCEPComCEPGeralDaCidade(t *testing.T) {
	viaCEP, _ := viaCEPFalso(t, http.StatusOK, `{"cep":"38990-000","logradouro":"","bairro":"","localidade":"Douradoquara","uf":"MG"}`)

	endereco, err := viaCEP.Buscar(context.Background(), "38990000")
	require.NoError(t, err)
	assert.Empty(t, endereco.Logradouro)
	assert.Equal(t, "Douradoquara", endereco.Cidade)
}

func TestViaCEPNaoConheceOCEP(t *testing.T) {
	for _, corpo := range []string{`{"erro": true}`, `{"erro": "true"}`} {
		viaCEP, _ := viaCEPFalso(t, http.StatusOK, corpo)
		_, err := viaCEP.Buscar(context.Background(), "99999999")
		assert.ErrorIs(t, err, domain.ErrCEPNaoEncontrado, corpo)
	}
}

func TestCEPForaDoFormatoNaoVaiARede(t *testing.T) {
	viaCEP := NewViaCEP("http://127.0.0.1:1")
	_, err := viaCEP.Buscar(context.Background(), "38400-000")
	assert.ErrorIs(t, err, domain.ErrCEPNaoEncontrado)
}

func TestViaCEPForaDoAr(t *testing.T) {
	viaCEP, _ := viaCEPFalso(t, http.StatusServiceUnavailable, `fora do ar`)
	_, err := viaCEP.Buscar(context.Background(), "38400000")
	assert.ErrorIs(t, err, domain.ErrServicoIndisponivel)

	viaCEP, _ = viaCEPFalso(t, http.StatusOK, `<html>isto não é json</html>`)
	_, err = viaCEP.Buscar(context.Background(), "38400000")
	assert.ErrorIs(t, err, domain.ErrServicoIndisponivel)
}

// consultaContada devolve o que o teste mandar e conta as idas ao serviço.
type consultaContada struct {
	chamadas int
	endereco Endereco
	erro     error
}

func (c *consultaContada) Buscar(context.Context, string) (Endereco, error) {
	c.chamadas++
	return c.endereco, c.erro
}

// RN-025: a resposta fica guardada por 24 horas.
func TestCacheGuardaPor24Horas(t *testing.T) {
	origem := &consultaContada{endereco: Endereco{CEP: "38400000", Cidade: "Uberlândia", UF: "MG"}}
	cache := NewComCache(origem)
	agora := time.Date(2026, 11, 17, 12, 0, 0, 0, time.UTC)
	cache.agora = func() time.Time { return agora }

	for i := 0; i < 3; i++ {
		endereco, err := cache.Buscar(context.Background(), "38400000")
		require.NoError(t, err)
		assert.Equal(t, "Uberlândia", endereco.Cidade)
	}
	assert.Equal(t, 1, origem.chamadas)

	agora = agora.Add(24*time.Hour + time.Second)
	_, err := cache.Buscar(context.Background(), "38400000")
	require.NoError(t, err)
	assert.Equal(t, 2, origem.chamadas, "vencido, consulta de novo")
}

func TestCacheLembraDoNaoEncontradoPorUmaHora(t *testing.T) {
	origem := &consultaContada{erro: domain.ErrCEPNaoEncontrado}
	cache := NewComCache(origem)
	agora := time.Date(2026, 11, 17, 12, 0, 0, 0, time.UTC)
	cache.agora = func() time.Time { return agora }

	for i := 0; i < 2; i++ {
		_, err := cache.Buscar(context.Background(), "99999999")
		assert.ErrorIs(t, err, domain.ErrCEPNaoEncontrado)
	}
	assert.Equal(t, 1, origem.chamadas)

	agora = agora.Add(time.Hour + time.Second)
	_, _ = cache.Buscar(context.Background(), "99999999")
	assert.Equal(t, 2, origem.chamadas, "CEP novo pode ter aparecido")
}

// A falha do serviço não é guardada: a consulta seguinte tenta de novo.
func TestCacheNaoGuardaFalhaDoServico(t *testing.T) {
	origem := &consultaContada{erro: domain.ErrServicoIndisponivel}
	cache := NewComCache(origem)

	for i := 0; i < 2; i++ {
		_, err := cache.Buscar(context.Background(), "38400000")
		assert.ErrorIs(t, err, domain.ErrServicoIndisponivel)
	}
	assert.Equal(t, 2, origem.chamadas)
}
