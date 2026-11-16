// Package verificacaohumana confere, no Cloudflare, o token do Turnstile que os formulários
// públicos mandam (RN-158). Widget no front sem esta conferência não protege nada: o robô
// chama a API direto (docs/infra/cloudflare.md §8).
package verificacaohumana

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// EnderecoDoCloudflare é a API de conferência do Turnstile.
const EnderecoDoCloudflare = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

const (
	// O Cloudflare limita o token a 2048 caracteres. Acima disso nem vale a ida à rede.
	tamanhoMaximoDoToken    = 2048
	prazoDaConferencia      = 5 * time.Second
	tamanhoMaximoDaResposta = 64 * 1024
)

// Turnstile é o cliente da conferência.
type Turnstile struct {
	segredo  string
	endereco string
	// hostnames são os domínios onde o widget pode ter sido resolvido. Vazio desliga a
	// conferência de domínio e de ação: as chaves de teste do Cloudflare, usadas no
	// desenvolvimento, respondem com domínio e ação fictícios.
	hostnames []string
	cliente   *http.Client
}

// NewTurnstile recebe a chave secreta, o endereço da API e os domínios aceitos.
func NewTurnstile(segredo, endereco string, hostnames []string) *Turnstile {
	return &Turnstile{
		segredo:   segredo,
		endereco:  endereco,
		hostnames: hostnames,
		cliente:   &http.Client{Timeout: prazoDaConferencia},
	}
}

type respostaDoCloudflare struct {
	Sucesso  bool     `json:"success"`
	Hostname string   `json:"hostname"`
	Acao     string   `json:"action"`
	Erros    []string `json:"error-codes"`
}

// Verificar confere o token. `acao` é o nome do formulário, que o front informa ao widget: um
// token resolvido na newsletter não serve no login. Devolve ErrVerificacaoHumana quando o
// token é recusado, e ErrServicoIndisponivel quando o Cloudflare não responde: na dúvida, a
// requisição não passa.
func (t *Turnstile) Verificar(ctx context.Context, token, acao, ip string) error {
	token = strings.TrimSpace(token)
	if token == "" || len(token) > tamanhoMaximoDoToken {
		return domain.ErrVerificacaoHumana
	}

	campos := url.Values{"secret": {t.segredo}, "response": {token}}
	if ip != "" {
		campos.Set("remoteip", ip)
	}
	requisicao, err := http.NewRequestWithContext(ctx, http.MethodPost, t.endereco, strings.NewReader(campos.Encode()))
	if err != nil {
		return fmt.Errorf("montar a conferência do turnstile: %w", err)
	}
	requisicao.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resposta, err := t.cliente.Do(requisicao)
	if err != nil {
		return fmt.Errorf("%w: turnstile: %w", domain.ErrServicoIndisponivel, err)
	}
	defer resposta.Body.Close()

	if resposta.StatusCode >= http.StatusInternalServerError {
		return fmt.Errorf("%w: turnstile respondeu %d", domain.ErrServicoIndisponivel, resposta.StatusCode)
	}
	var lida respostaDoCloudflare
	if err := json.NewDecoder(io.LimitReader(resposta.Body, tamanhoMaximoDaResposta)).Decode(&lida); err != nil {
		return fmt.Errorf("%w: resposta do turnstile ilegível: %w", domain.ErrServicoIndisponivel, err)
	}

	if !lida.Sucesso {
		// Chave secreta errada é defeito de configuração, e não robô: precisa aparecer no log.
		if slices.Contains(lida.Erros, "invalid-input-secret") || slices.Contains(lida.Erros, "missing-input-secret") {
			slog.ErrorContext(ctx, "o cloudflare recusou a chave secreta do turnstile", "erros", lida.Erros)
		}
		return domain.ErrVerificacaoHumana
	}
	if len(t.hostnames) > 0 {
		if !slices.Contains(t.hostnames, lida.Hostname) || lida.Acao != acao {
			slog.WarnContext(ctx, "token do turnstile de outro domínio ou formulário", "hostname", lida.Hostname, "acao_recebida", lida.Acao, "acao_esperada", acao)
			return domain.ErrVerificacaoHumana
		}
	}
	return nil
}
