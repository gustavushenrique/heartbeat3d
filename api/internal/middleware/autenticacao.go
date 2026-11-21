package middleware

import (
	"context"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// Autenticador confere o token de acesso e o fingerprint contra a sessão do banco (RN-011).
// Quem implementa é service/acesso.Servico.
type Autenticador interface {
	Autenticar(ctx context.Context, accessToken, fingerprint string) (sessao.Atual, error)
}

const prefixoBearer = "Bearer "

// Autenticado exige sessão válida e põe quem está autenticado no contexto da requisição. A
// conferência vai ao banco toda vez: token válido de sessão encerrada não autoriza nada.
func Autenticado(autenticador Autenticador, cookies handler.Cookies) gin.HandlerFunc {
	return func(c *gin.Context) {
		cabecalho := c.GetHeader("Authorization")
		if !strings.HasPrefix(cabecalho, prefixoBearer) {
			handler.Erro(c, domain.ErrNaoAutenticado)
			return
		}
		atual, err := autenticador.Autenticar(c.Request.Context(), strings.TrimPrefix(cabecalho, prefixoBearer), cookies.Fingerprint(c))
		if err != nil {
			handler.Erro(c, err)
			return
		}
		c.Request = c.Request.WithContext(sessao.NoContexto(c.Request.Context(), atual))
		c.Next()
	}
}

// AutenticacaoOpcional é para a rota que visitante também usa (checkout, acompanhamento do
// pedido): sem o cabeçalho, segue sem sessão; com ele, a sessão é conferida como em
// Autenticado. Token vencido responde 401, e não "visitante": o front renova e repete, e o
// pedido de quem está logado não cai numa conta automática por engano.
func AutenticacaoOpcional(autenticador Autenticador, cookies handler.Cookies) gin.HandlerFunc {
	exigente := Autenticado(autenticador, cookies)
	return func(c *gin.Context) {
		if c.GetHeader("Authorization") == "" {
			c.Next()
			return
		}
		exigente(c)
	}
}

// ExigeAdmin é declarado no registro do grupo /admin, e não dentro de cada handler, que é a
// camada que alguém esquece (docs/api/conventions.md §6). Vem sempre depois de Autenticado: o
// papel no contexto foi lido do banco nesta requisição (RN-014).
func ExigeAdmin() gin.HandlerFunc {
	return func(c *gin.Context) {
		atual, ok := sessao.DoContexto(c.Request.Context())
		if !ok {
			handler.Erro(c, domain.ErrNaoAutenticado)
			return
		}
		if !atual.EhAdmin() {
			handler.Erro(c, domain.ErrSemPermissao)
			return
		}
		c.Next()
	}
}
