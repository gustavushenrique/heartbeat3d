package verificacaohumana

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// cloudflareFalso responde o JSON indicado e guarda o que recebeu.
func cloudflareFalso(t *testing.T, status int, corpo string) (*httptest.Server, *http.Request) {
	t.Helper()
	recebida := &http.Request{}
	servidor := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.NoError(t, r.ParseForm())
		*recebida = *r
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(corpo))
	}))
	t.Cleanup(servidor.Close)
	return servidor, recebida
}

func TestTokenAceito(t *testing.T) {
	servidor, recebida := cloudflareFalso(t, http.StatusOK, `{"success":true,"hostname":"hb3d.com.br","action":"login"}`)
	turnstile := NewTurnstile("chave-secreta", servidor.URL, []string{"hb3d.com.br"})

	require.NoError(t, turnstile.Verificar(context.Background(), "token-do-widget", "login", "203.0.113.7"))
	assert.Equal(t, "chave-secreta", recebida.PostForm.Get("secret"))
	assert.Equal(t, "token-do-widget", recebida.PostForm.Get("response"))
	assert.Equal(t, "203.0.113.7", recebida.PostForm.Get("remoteip"))
}

func TestTokenAusenteNaoVaiARede(t *testing.T) {
	turnstile := NewTurnstile("chave-secreta", "http://127.0.0.1:1", nil)

	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "  ", "login", ""), domain.ErrVerificacaoHumana)
}

// RN-158: token inválido, vencido ou já usado é recusado.
func TestTokenRecusadoPeloCloudflare(t *testing.T) {
	servidor, _ := cloudflareFalso(t, http.StatusOK, `{"success":false,"error-codes":["timeout-or-duplicate"]}`)
	turnstile := NewTurnstile("chave-secreta", servidor.URL, nil)

	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "token-repetido", "login", ""), domain.ErrVerificacaoHumana)
}

// RN-158: domínio e ação conferidos.
func TestTokenDeOutroDominioOuFormulario(t *testing.T) {
	servidor, _ := cloudflareFalso(t, http.StatusOK, `{"success":true,"hostname":"outro.exemplo.com","action":"login"}`)
	turnstile := NewTurnstile("chave-secreta", servidor.URL, []string{"hb3d.com.br"})
	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "token", "login", ""), domain.ErrVerificacaoHumana)

	servidor, _ = cloudflareFalso(t, http.StatusOK, `{"success":true,"hostname":"hb3d.com.br","action":"newsletter"}`)
	turnstile = NewTurnstile("chave-secreta", servidor.URL, []string{"hb3d.com.br"})
	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "token", "login", ""), domain.ErrVerificacaoHumana)
}

// As chaves de teste do Cloudflare respondem com domínio e ação fictícios: sem domínios
// configurados, só o sucesso é conferido.
func TestSemDominiosConfiguradosSoOSucessoConta(t *testing.T) {
	servidor, _ := cloudflareFalso(t, http.StatusOK, `{"success":true,"hostname":"example.com","action":""}`)
	turnstile := NewTurnstile("chave-de-teste", servidor.URL, nil)

	assert.NoError(t, turnstile.Verificar(context.Background(), "token", "login", ""))
}

func TestCloudflareForaDoArNaoDeixaPassar(t *testing.T) {
	servidor, _ := cloudflareFalso(t, http.StatusBadGateway, `erro`)
	turnstile := NewTurnstile("chave-secreta", servidor.URL, nil)
	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "token", "login", ""), domain.ErrServicoIndisponivel)

	servidor.Close()
	assert.ErrorIs(t, turnstile.Verificar(context.Background(), "token", "login", ""), domain.ErrServicoIndisponivel)
}
