package config

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func ambienteValido() map[string]string {
	return map[string]string{
		"DATABASE_URL":     "postgres://hb3d_app:senha@localhost:5432/hb3d",
		"JWT_SECRET":       "segredo-de-teste-com-mais-de-32-caracteres",
		"PASSWORD_PEPPER":  "pepper-de-teste-com-mais-de-32-caracteres",
		"SMTP_ADDR":        "localhost:1025",
		"SMTP_FROM":        "Loja <loja@exemplo.com.br>",
		"S3_ENDPOINT":      "http://localhost:9000/",
		"S3_BUCKET":        "arquivos",
		"S3_ACCESS_KEY":    "chave",
		"S3_SECRET_KEY":    "segredo",
		"APP_URL":          "http://localhost:5173/",
		"TRUSTED_PROXIES":  "127.0.0.1, 172.16.0.0/12",
		"TURNSTILE_SECRET": "1x0000000000000000000000000000000AA",
	}
}

func leitor(valores map[string]string) func(string) string {
	return func(nome string) string { return valores[nome] }
}

func TestCarregarComAmbienteValido(t *testing.T) {
	cfg, err := carregar(leitor(ambienteValido()))
	require.NoError(t, err)

	assert.Equal(t, AmbienteDesenvolvimento, cfg.Ambiente)
	assert.Equal(t, 8080, cfg.Porta)
	assert.Equal(t, 120, cfg.LimitePorMinuto)
	assert.Equal(t, "http://localhost:5173", cfg.AppURL, "a barra final sai")
	assert.Equal(t, "http://localhost:9000", cfg.S3.Endpoint)
	assert.Equal(t, []string{"127.0.0.1", "172.16.0.0/12"}, cfg.TrustedProxies)
	assert.False(t, cfg.EmProducao())
	assert.Equal(t, 15*time.Minute, cfg.ValidadeDoToken, "RN-011")
	assert.Equal(t, 20, cfg.LimiteAuthPorMinuto)
	assert.Equal(t, 30, cfg.LimiteCEPPorMinuto)
	assert.Equal(t, "https://viacep.com.br/ws", cfg.ViaCEPURL)
	assert.Empty(t, cfg.Turnstile.Hostnames)
	assert.Equal(t, 60, cfg.LimiteCarrinhoPorMinuto)
	assert.Equal(t, 20, cfg.LimiteFretePorMinuto)
	assert.Equal(t, "https://sandbox.melhorenvio.com.br", cfg.Frete.URL, "o desenvolvimento cota no sandbox")
	assert.Equal(t, "38400100", cfg.Frete.CEPOrigem, "CEP de rua: o geral da cidade é recusado")
	assert.Equal(t, []int{1, 2, 3}, cfg.Frete.Servicos, "PAC, SEDEX e Jadlog .Package")
	assert.Empty(t, cfg.Frete.Token, "sem token a API sobe, e a cotação responde indisponível")
}

// RN-160: a cotação só sai com o token, e o Melhor Envio exige o contato no User-Agent.
func TestFreteNaConfiguracao(t *testing.T) {
	ambiente := ambienteValido()
	ambiente["MELHORENVIO_TOKEN"] = "token"
	_, err := carregar(leitor(ambiente))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "MELHORENVIO_USER_AGENT é obrigatória com o token")

	ambiente["MELHORENVIO_USER_AGENT"] = "Heartbeat 3D (contato@exemplo.com.br)"
	ambiente["MELHORENVIO_SERVICOS"] = "1, 2,3,31"
	ambiente["FRETE_CEP_ORIGEM"] = "38400-100"
	cfg, err := carregar(leitor(ambiente))
	require.NoError(t, err)
	assert.Equal(t, []int{1, 2, 3, 31}, cfg.Frete.Servicos)
	assert.Equal(t, "38400100", cfg.Frete.CEPOrigem, "o hífen sai")

	ambiente["MELHORENVIO_SERVICOS"] = "pac"
	ambiente["FRETE_CEP_ORIGEM"] = "384"
	_, err = carregar(leitor(ambiente))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "MELHORENVIO_SERVICOS precisa ser uma lista")
	assert.Contains(t, err.Error(), "FRETE_CEP_ORIGEM precisa ter 8 dígitos")
}

// RN-158: na produção o domínio e a ação do token do Turnstile são conferidos.
func TestProducaoExigeOsDominiosDoTurnstile(t *testing.T) {
	ambiente := ambienteValido()
	ambiente["APP_ENV"] = AmbienteProducao
	_, err := carregar(leitor(ambiente))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "TURNSTILE_HOSTNAMES é obrigatória em produção")

	ambiente["TURNSTILE_HOSTNAMES"] = "hb3d.com.br, www.hb3d.com.br"
	ambiente["MELHORENVIO_TOKEN"] = "token-de-producao"
	ambiente["MELHORENVIO_USER_AGENT"] = "Heartbeat 3D (contato@exemplo.com.br)"
	ambiente["MERCADOPAGO_ACCESS_TOKEN"] = "token-de-producao"
	ambiente["MERCADOPAGO_WEBHOOK_SECRET"] = "assinatura-de-producao"
	cfg, err := carregar(leitor(ambiente))
	require.NoError(t, err)
	assert.Equal(t, []string{"hb3d.com.br", "www.hb3d.com.br"}, cfg.Turnstile.Hostnames)
}

// RN-080 e RN-081: em produção, sem o token e a assinatura secreta do Mercado Pago, a loja não
// cobra nem aceita aviso; a API não sobe assim. No desenvolvimento, sobe sem os dois.
func TestPagamentoEmProducao(t *testing.T) {
	ambiente := ambienteValido()
	cfg, err := carregar(leitor(ambiente))
	require.NoError(t, err)
	assert.Equal(t, "https://api.mercadopago.com", cfg.Pagamento.URL)

	ambiente["APP_ENV"] = AmbienteProducao
	ambiente["TURNSTILE_HOSTNAMES"] = "hb3d.com.br"
	ambiente["MELHORENVIO_TOKEN"] = "token-de-producao"
	ambiente["MELHORENVIO_USER_AGENT"] = "Heartbeat 3D (contato@exemplo.com.br)"
	_, err = carregar(leitor(ambiente))
	require.Error(t, err)
	assert.Contains(t, err.Error(), "MERCADOPAGO_ACCESS_TOKEN e MERCADOPAGO_WEBHOOK_SECRET são obrigatórias em produção")
}

func TestCarregarApontaTodasAsVariaveisQueFaltam(t *testing.T) {
	_, err := carregar(leitor(map[string]string{}))
	require.Error(t, err)

	for _, nome := range []string{
		"DATABASE_URL", "JWT_SECRET", "PASSWORD_PEPPER", "SMTP_ADDR", "SMTP_FROM",
		"S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY", "APP_URL", "TRUSTED_PROXIES",
		"TURNSTILE_SECRET",
	} {
		assert.Contains(t, err.Error(), nome+" é obrigatória")
	}
}

func TestCarregarRecusaValorInvalido(t *testing.T) {
	casos := map[string]struct {
		variavel string
		valor    string
		erro     string
	}{
		"segredo do JWT curto":       {"JWT_SECRET", "curto", "JWT_SECRET precisa ter pelo menos 32 caracteres"},
		"pepper curto":               {"PASSWORD_PEPPER", "curto", "PASSWORD_PEPPER precisa ter pelo menos 32 caracteres"},
		"ambiente desconhecido":      {"APP_ENV", "staging", "APP_ENV precisa ser"},
		"porta fora da faixa":        {"PORT", "70000", "PORT precisa ser um número"},
		"limite que não é número":    {"RATE_LIMIT_PER_MINUTE", "muitos", "RATE_LIMIT_PER_MINUTE precisa ser um número"},
		"URL do front com caminho":   {"APP_URL", "http://localhost:5173/loja", "APP_URL precisa ser uma URL"},
		"SMTP sem porta":             {"SMTP_ADDR", "localhost", "SMTP_ADDR precisa ter o formato host:porta"},
		"usuário do SMTP sem senha":  {"SMTP_USER", "loja", "SMTP_USER e SMTP_PASSWORD"},
		"proxy que não é rede":       {"TRUSTED_PROXIES", "qualquer", "TRUSTED_PROXIES tem um valor"},
		"nível de log desconhecido":  {"LOG_LEVEL", "verbose", "LOG_LEVEL precisa ser"},
		"validade do token longa":    {"JWT_TTL", "24h", "JWT_TTL precisa ser uma duração"},
		"serviço de CEP sem esquema": {"VIACEP_URL", "viacep.com.br/ws", "VIACEP_URL precisa ser uma URL"},
		"limite de auth inválido":    {"RATE_LIMIT_AUTH_PER_MINUTE", "0", "RATE_LIMIT_AUTH_PER_MINUTE precisa ser um número"},
	}
	for nome, c := range casos {
		t.Run(nome, func(t *testing.T) {
			ambiente := ambienteValido()
			ambiente[c.variavel] = c.valor
			_, err := carregar(leitor(ambiente))
			require.Error(t, err)
			assert.Contains(t, err.Error(), c.erro)
		})
	}
}
