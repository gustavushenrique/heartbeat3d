package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
)

// Limite do corpo em rotas de JSON. As rotas com arquivo terão o limite próprio delas.
const LimiteCorpoJSON int64 = 1 << 20

// LimiteDeCorpo recusa corpo acima do máximo. O tamanho declarado é conferido antes de ler
// qualquer byte; o leitor limitado cobre quem não declara o tamanho ou declara um menor que
// o real, e nesse caso o erro aparece no binding.
func LimiteDeCorpo(maximo int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.ContentLength > maximo {
			handler.Falha(c, http.StatusRequestEntityTooLarge, handler.CodigoCorpoGrandeDemais, handler.MensagemCorpoGrandeDemais)
			return
		}
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maximo)
		}
		c.Next()
	}
}
