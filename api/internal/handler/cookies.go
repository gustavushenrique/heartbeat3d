package handler

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const (
	nomeDoCookieDeRefresh     = "hb3d_refresh"
	nomeDoCookieDeFingerprint = "hb3d_fgp"
	// O refresh só viaja para as rotas de /auth; o fingerprint, para a API inteira, porque
	// toda requisição autenticada o confere (RN-011).
	caminhoDoRefresh     = "/api/v1/auth"
	caminhoDoFingerprint = "/api/v1"
	// Com o prefixo, o navegador só aceita o cookie se ele vier com Secure, por HTTPS.
	prefixoSeguro = "__Secure-"
)

// Cookies grava e lê os dois cookies da sessão (docs/features/acesso.md). Os dois são
// HttpOnly, para o JavaScript não alcançar, e SameSite=Strict, para outro site não conseguir
// fazer o navegador mandá-los.
type Cookies struct {
	seguro bool
}

// NewCookies recebe se o ambiente é de produção: fora do desenvolvimento os cookies levam
// Secure e o prefixo __Secure-. No desenvolvimento a loja roda em http://localhost.
func NewCookies(producao bool) Cookies {
	return Cookies{seguro: producao}
}

func (k Cookies) nome(base string) string {
	if k.seguro {
		return prefixoSeguro + base
	}
	return base
}

// Refresh devolve o refresh token da requisição, ou vazio.
func (k Cookies) Refresh(c *gin.Context) string {
	return k.ler(c, nomeDoCookieDeRefresh)
}

// Fingerprint devolve o fingerprint da requisição, ou vazio.
func (k Cookies) Fingerprint(c *gin.Context) string {
	return k.ler(c, nomeDoCookieDeFingerprint)
}

func (k Cookies) ler(c *gin.Context, base string) string {
	cookie, err := c.Request.Cookie(k.nome(base))
	if err != nil {
		return ""
	}
	return cookie.Value
}

// Gravar manda os dois cookies com a validade da sessão (RN-012: 30 dias do último uso).
func (k Cookies) Gravar(c *gin.Context, refresh, fingerprint string) {
	k.definir(c, nomeDoCookieDeRefresh, caminhoDoRefresh, refresh, domain.ValidadeDaSessao)
	k.definir(c, nomeDoCookieDeFingerprint, caminhoDoFingerprint, fingerprint, domain.ValidadeDaSessao)
}

// Apagar manda os dois cookies vazios e vencidos.
func (k Cookies) Apagar(c *gin.Context) {
	k.definir(c, nomeDoCookieDeRefresh, caminhoDoRefresh, "", -time.Second)
	k.definir(c, nomeDoCookieDeFingerprint, caminhoDoFingerprint, "", -time.Second)
}

func (k Cookies) definir(c *gin.Context, base, caminho, valor string, validade time.Duration) {
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     k.nome(base),
		Value:    valor,
		Path:     caminho,
		MaxAge:   int(validade.Seconds()),
		HttpOnly: true,
		Secure:   k.seguro,
		SameSite: http.SameSiteStrictMode,
	})
}
