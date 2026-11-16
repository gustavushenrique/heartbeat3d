package middleware

import (
	"errors"
	"log/slog"
	"net/http"
	"runtime/debug"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
)

// Recuperacao impede que um pânico num handler derrube o processo: registra a pilha e
// responde 500 no envelope, sem detalhe técnico para o cliente.
func Recuperacao() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			recuperado := recover()
			if recuperado == nil {
				return
			}
			// O net/http usa este pânico para abortar a resposta de propósito: segue adiante.
			if err, ok := recuperado.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(recuperado)
			}
			slog.ErrorContext(c.Request.Context(), "pânico no handler",
				"rota", c.FullPath(),
				"panico", recuperado,
				"pilha", string(debug.Stack()),
			)
			handler.Falha(c, http.StatusInternalServerError, handler.CodigoInterno, handler.MensagemErroInterno)
		}()
		c.Next()
	}
}
