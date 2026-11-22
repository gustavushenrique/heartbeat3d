// Package config lê a configuração do ambiente uma vez, na subida, e recusa o que estiver
// faltando ou errado. Variável obrigatória ausente derruba o processo no boot, e não no meio
// de um pedido.
package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	AmbienteDesenvolvimento = "development"
	AmbienteProducao        = "production"

	// Tamanho mínimo dos segredos. Um segredo curto pode ser adivinhado por força bruta.
	tamanhoMinimoSegredo = 32
)

// Config é a configuração inteira da API e do worker.
type Config struct {
	Ambiente string
	Porta    int
	NivelLog string

	DatabaseURL string

	// JWTSecret assina o token de acesso. PasswordPepper entra no hash da senha: trocá-lo
	// invalida todas as senhas.
	JWTSecret      string
	PasswordPepper string
	// ValidadeDoToken é quanto vale o token de acesso (RN-011: 15 minutos). Só é encurtada
	// para conferir a renovação automática no navegador.
	ValidadeDoToken time.Duration

	Turnstile Turnstile

	SMTP SMTP
	S3   S3

	// AppURL é a origem do front (https://hb3d.com.br). Monta os links dos e-mails e é a única
	// origem aceita pelo CORS.
	AppURL string

	// TrustedProxies são as redes de onde a API aceita o cabeçalho com o IP real do visitante.
	// Fora delas, vale o IP da conexão.
	TrustedProxies []string

	// LimitePorMinuto é o teto global de requisições por IP (RN-154).
	LimitePorMinuto int
	// LimiteAuthPorMinuto é o teto, mais baixo, das rotas de /auth (RN-154).
	LimiteAuthPorMinuto int
	// LimiteCEPPorMinuto é o teto da consulta de CEP, que é pública e sai para um serviço
	// externo (RN-025, RN-154).
	LimiteCEPPorMinuto int

	// LimiteCarrinhoPorMinuto é o teto de POST /carrinho/calcular, que o front chama a cada
	// mudança do carrinho (RN-154).
	LimiteCarrinhoPorMinuto int
	// LimiteFretePorMinuto é o teto da cotação de frete, que sai para o Melhor Envio (RN-154).
	LimiteFretePorMinuto int

	// ViaCEPURL é a base do serviço de consulta de CEP.
	ViaCEPURL string

	Frete     Frete
	Pagamento Pagamento
}

// Pagamento é o Mercado Pago, pela API de Orders (RN-080, PN-060).
type Pagamento struct {
	// URL é a base da API. Teste e produção usam a mesma; quem decide é o token.
	URL string
	// Token é o Access Token da aplicação. Vazio no desenvolvimento, a API sobe e a cobrança
	// responde serviço indisponível; em produção é obrigatório.
	Token string
	// SegredoDoAviso é a assinatura secreta da tela de Webhooks (RN-081). Sem ela, nenhum aviso
	// é aceito; em produção é obrigatória.
	SegredoDoAviso string
}

// Frete é a cotação no Melhor Envio (RN-160, PN-062).
type Frete struct {
	// URL é a base da API: o sandbox no desenvolvimento, a de produção perto do lançamento.
	URL string
	// Token é o token do painel, com permissão de cotação. Vazio no desenvolvimento, a API sobe
	// e a cotação responde serviço indisponível; em produção é obrigatório.
	Token string
	// UserAgent leva o nome da aplicação e o e-mail de contato técnico, como o Melhor Envio exige.
	UserAgent string
	// CEPOrigem é de onde os pacotes saem. Provisório: um CEP de rua do Centro de Uberlândia,
	// porque o CEP geral da cidade (38400-000) é recusado pelas transportadoras.
	CEPOrigem string
	// Servicos são os ids dos serviços oferecidos.
	Servicos []int
}

// Turnstile é a verificação humana dos formulários públicos (RN-158).
type Turnstile struct {
	// Segredo é a chave secreta do widget. No desenvolvimento é a chave de teste do
	// Cloudflare, que aceita qualquer token.
	Segredo string
	// Hostnames são os domínios onde o widget roda. Com a lista preenchida, o domínio e a ação
	// do token são conferidos. É obrigatória na produção; as chaves de teste respondem com
	// domínio fictício, e por isso ela fica vazia no desenvolvimento.
	Hostnames []string
}

// SMTP é o servidor de saída de e-mail. Usuário e senha são opcionais: o Mailpit do
// desenvolvimento não tem autenticação.
type SMTP struct {
	Endereco  string
	Usuario   string
	Senha     string
	Remetente string
}

// S3 é o armazenamento de arquivos, compatível com S3.
type S3 struct {
	Endpoint  string
	Regiao    string
	Bucket    string
	AccessKey string
	SecretKey string
}

// EmProducao diz se o processo roda em produção.
func (c Config) EmProducao() bool { return c.Ambiente == AmbienteProducao }

// Carregar lê as variáveis de ambiente do processo.
func Carregar() (Config, error) {
	return carregar(os.Getenv)
}

// carregar recebe a função de leitura para o teste não depender do ambiente do processo.
// Todos os problemas voltam juntos: quem sobe a aplicação corrige de uma vez.
func carregar(ler func(string) string) (Config, error) {
	var problemas []string
	obrigatoria := func(nome string) string {
		valor := strings.TrimSpace(ler(nome))
		if valor == "" {
			problemas = append(problemas, nome+" é obrigatória")
		}
		return valor
	}
	opcional := func(nome, padrao string) string {
		if valor := strings.TrimSpace(ler(nome)); valor != "" {
			return valor
		}
		return padrao
	}
	inteiro := func(nome string, padrao, minimo, maximo int) int {
		texto := strings.TrimSpace(ler(nome))
		if texto == "" {
			return padrao
		}
		valor, err := strconv.Atoi(texto)
		if err != nil || valor < minimo || valor > maximo {
			problemas = append(problemas, fmt.Sprintf("%s precisa ser um número entre %d e %d", nome, minimo, maximo))
			return padrao
		}
		return valor
	}
	duracao := func(nome string, padrao, minimo, maximo time.Duration) time.Duration {
		texto := strings.TrimSpace(ler(nome))
		if texto == "" {
			return padrao
		}
		valor, err := time.ParseDuration(texto)
		if err != nil || valor < minimo || valor > maximo {
			problemas = append(problemas, fmt.Sprintf("%s precisa ser uma duração entre %s e %s, como 15m", nome, minimo, maximo))
			return padrao
		}
		return valor
	}
	segredo := func(nome string) string {
		valor := obrigatoria(nome)
		if valor != "" && len(valor) < tamanhoMinimoSegredo {
			problemas = append(problemas, fmt.Sprintf("%s precisa ter pelo menos %d caracteres", nome, tamanhoMinimoSegredo))
		}
		return valor
	}

	cfg := Config{
		Ambiente:        opcional("APP_ENV", AmbienteDesenvolvimento),
		Porta:           inteiro("PORT", 8080, 1, 65535),
		NivelLog:        strings.ToLower(opcional("LOG_LEVEL", "info")),
		DatabaseURL:     obrigatoria("DATABASE_URL"),
		JWTSecret:       segredo("JWT_SECRET"),
		PasswordPepper:  segredo("PASSWORD_PEPPER"),
		ValidadeDoToken: duracao("JWT_TTL", 15*time.Minute, 10*time.Second, time.Hour),
		Turnstile: Turnstile{
			Segredo: obrigatoria("TURNSTILE_SECRET"),
		},
		AppURL:                  strings.TrimRight(obrigatoria("APP_URL"), "/"),
		LimitePorMinuto:         inteiro("RATE_LIMIT_PER_MINUTE", 120, 1, 100000),
		LimiteAuthPorMinuto:     inteiro("RATE_LIMIT_AUTH_PER_MINUTE", 20, 1, 100000),
		LimiteCEPPorMinuto:      inteiro("RATE_LIMIT_CEP_PER_MINUTE", 30, 1, 100000),
		LimiteCarrinhoPorMinuto: inteiro("RATE_LIMIT_CARRINHO_PER_MINUTE", 60, 1, 100000),
		LimiteFretePorMinuto:    inteiro("RATE_LIMIT_FRETE_PER_MINUTE", 20, 1, 100000),
		ViaCEPURL:               strings.TrimRight(opcional("VIACEP_URL", "https://viacep.com.br/ws"), "/"),
		Frete: Frete{
			URL:       strings.TrimRight(opcional("MELHORENVIO_URL", "https://sandbox.melhorenvio.com.br"), "/"),
			Token:     strings.TrimSpace(ler("MELHORENVIO_TOKEN")),
			UserAgent: strings.TrimSpace(ler("MELHORENVIO_USER_AGENT")),
			CEPOrigem: strings.ReplaceAll(opcional("FRETE_CEP_ORIGEM", "38400100"), "-", ""),
		},
		Pagamento: Pagamento{
			URL:            strings.TrimRight(opcional("MERCADOPAGO_URL", "https://api.mercadopago.com"), "/"),
			Token:          strings.TrimSpace(ler("MERCADOPAGO_ACCESS_TOKEN")),
			SegredoDoAviso: strings.TrimSpace(ler("MERCADOPAGO_WEBHOOK_SECRET")),
		},
		SMTP: SMTP{
			Endereco:  obrigatoria("SMTP_ADDR"),
			Usuario:   opcional("SMTP_USER", ""),
			Senha:     ler("SMTP_PASSWORD"),
			Remetente: obrigatoria("SMTP_FROM"),
		},
		S3: S3{
			Endpoint:  strings.TrimRight(obrigatoria("S3_ENDPOINT"), "/"),
			Regiao:    opcional("S3_REGION", "us-east-1"),
			Bucket:    obrigatoria("S3_BUCKET"),
			AccessKey: obrigatoria("S3_ACCESS_KEY"),
			SecretKey: obrigatoria("S3_SECRET_KEY"),
		},
	}

	if cfg.Ambiente != AmbienteDesenvolvimento && cfg.Ambiente != AmbienteProducao {
		problemas = append(problemas, "APP_ENV precisa ser development ou production")
	}
	switch cfg.NivelLog {
	case "debug", "info", "warn", "error":
	default:
		problemas = append(problemas, "LOG_LEVEL precisa ser debug, info, warn ou error")
	}
	if cfg.AppURL != "" && !urlHTTP(cfg.AppURL) {
		problemas = append(problemas, "APP_URL precisa ser uma URL http ou https, sem caminho")
	}
	if u, err := url.Parse(cfg.ViaCEPURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		problemas = append(problemas, "VIACEP_URL precisa ser uma URL http ou https")
	}
	if u, err := url.Parse(cfg.Frete.URL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		problemas = append(problemas, "MELHORENVIO_URL precisa ser uma URL http ou https")
	}
	if cfg.Frete.Token != "" && cfg.Frete.UserAgent == "" {
		problemas = append(problemas, "MELHORENVIO_USER_AGENT é obrigatória com o token: nome da aplicação e e-mail de contato técnico")
	}
	if cfg.EmProducao() && cfg.Frete.Token == "" {
		problemas = append(problemas, "MELHORENVIO_TOKEN é obrigatória em produção")
	}
	if !urlHTTP(cfg.Pagamento.URL) {
		problemas = append(problemas, "MERCADOPAGO_URL precisa ser uma URL http ou https, sem caminho")
	}
	if cfg.EmProducao() && (cfg.Pagamento.Token == "" || cfg.Pagamento.SegredoDoAviso == "") {
		problemas = append(problemas, "MERCADOPAGO_ACCESS_TOKEN e MERCADOPAGO_WEBHOOK_SECRET são obrigatórias em produção")
	}
	if !cepValido(cfg.Frete.CEPOrigem) {
		problemas = append(problemas, "FRETE_CEP_ORIGEM precisa ter 8 dígitos")
	}
	// PAC (1), SEDEX (2) e Jadlog .Package (3), os serviços decididos (PN-062).
	for _, parte := range strings.Split(opcional("MELHORENVIO_SERVICOS", "1,2,3"), ",") {
		parte = strings.TrimSpace(parte)
		if parte == "" {
			continue
		}
		id, err := strconv.Atoi(parte)
		if err != nil || id <= 0 {
			problemas = append(problemas, "MELHORENVIO_SERVICOS precisa ser uma lista de ids separados por vírgula, como 1,2,3")
			break
		}
		cfg.Frete.Servicos = append(cfg.Frete.Servicos, id)
	}
	if len(cfg.Frete.Servicos) == 0 {
		problemas = append(problemas, "MELHORENVIO_SERVICOS precisa ter pelo menos um serviço")
	}
	if cfg.S3.Endpoint != "" && !urlHTTP(cfg.S3.Endpoint) {
		problemas = append(problemas, "S3_ENDPOINT precisa ser uma URL http ou https, sem caminho")
	}
	if cfg.SMTP.Endereco != "" {
		if _, _, err := net.SplitHostPort(cfg.SMTP.Endereco); err != nil {
			problemas = append(problemas, "SMTP_ADDR precisa ter o formato host:porta")
		}
	}
	if (cfg.SMTP.Usuario == "") != (cfg.SMTP.Senha == "") {
		problemas = append(problemas, "SMTP_USER e SMTP_PASSWORD vêm juntas ou não vêm")
	}

	for _, parte := range strings.Split(ler("TURNSTILE_HOSTNAMES"), ",") {
		if parte = strings.TrimSpace(parte); parte != "" {
			cfg.Turnstile.Hostnames = append(cfg.Turnstile.Hostnames, parte)
		}
	}
	if cfg.EmProducao() && len(cfg.Turnstile.Hostnames) == 0 {
		problemas = append(problemas, "TURNSTILE_HOSTNAMES é obrigatória em produção")
	}

	proxies := obrigatoria("TRUSTED_PROXIES")
	for _, parte := range strings.Split(proxies, ",") {
		parte = strings.TrimSpace(parte)
		if parte == "" {
			continue
		}
		if _, _, err := net.ParseCIDR(parte); err != nil && net.ParseIP(parte) == nil {
			problemas = append(problemas, "TRUSTED_PROXIES tem um valor que não é IP nem rede: "+parte)
			continue
		}
		cfg.TrustedProxies = append(cfg.TrustedProxies, parte)
	}

	if len(problemas) > 0 {
		return Config{}, errors.New("configuração inválida: " + strings.Join(problemas, "; "))
	}
	return cfg, nil
}

// urlHTTP confere que o valor é uma origem: esquema http ou https, host e nenhum caminho.
func urlHTTP(valor string) bool {
	u, err := url.Parse(valor)
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != "" && u.Path == "" && u.RawQuery == ""
}

// cepValido confere os 8 dígitos. A configuração não importa o domínio, e a regra é pequena.
func cepValido(cep string) bool {
	if len(cep) != 8 {
		return false
	}
	for _, c := range cep {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}
