package email

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestDescreverNavegador(t *testing.T) {
	casos := map[string]string{
		"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36":                   "Chrome no macOS",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0":           "Edge no Windows",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1": "Safari no iPhone",
		"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0 Mobile/15E148 Safari/604.1":  "Chrome no iPhone",
		"Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36":  "Samsung Internet no Android",
		"Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0":                                                          "Firefox no Linux",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64)": "navegador no Windows",
		"curl/8.7.1": "",
		"":           "",
	}
	for ua, esperado := range casos {
		assert.Equal(t, esperado, DescreverNavegador(ua), ua)
	}
}

// RN-012: o aviso diz quando e de onde o acesso foi aberto, em termos que a pessoa reconhece.
func TestSessaoSuspeitaMostraOAcessoDeFormaLegivel(t *testing.T) {
	aviso, err := SessaoSuspeita("Ana Souza", "ana@exemplo.com", "https://loja.exemplo", DadosDaSessaoSuspeita{
		IP:        "203.0.113.7",
		UserAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36",
		AbertaEm:  time.Date(2026, 11, 24, 21, 12, 0, 0, time.UTC),
	})
	require.NoError(t, err)

	assert.Contains(t, aviso.CorpoTexto, "O acesso encerrado foi aberto em 24/11/2026 às 18h12, pelo Chrome no macOS, no endereço 203.0.113.7.", "a hora sai no fuso da loja")
	assert.NotContains(t, aviso.CorpoTexto, "Mozilla", "o texto bruto do navegador não aparece")
	assert.Contains(t, aviso.CorpoTexto, "https://loja.exemplo/conta/entrar")
}

func TestSessaoSuspeitaSemDadosDoAcesso(t *testing.T) {
	aviso, err := SessaoSuspeita("Ana Souza", "ana@exemplo.com", "https://loja.exemplo", DadosDaSessaoSuspeita{})
	require.NoError(t, err)
	assert.NotContains(t, aviso.CorpoTexto, "O acesso encerrado foi")
}
