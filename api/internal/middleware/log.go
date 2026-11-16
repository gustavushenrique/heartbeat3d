package middleware

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// Log registra uma linha por requisição atendida. Entram só metadados: corpo, cabeçalhos e
// parâmetros de consulta ficam de fora, porque carregam senha, token e dado pessoal
// (docs/api/conventions.md §10). A rota é o padrão registrado ("/pedidos/:id"), e não o
// caminho pedido, pelo mesmo motivo.
func Log() gin.HandlerFunc {
	return func(c *gin.Context) {
		inicio := time.Now()
		c.Next()

		rota := c.FullPath()
		if rota == "" {
			rota = "(sem rota)"
		}
		status := c.Writer.Status()
		nivel := slog.LevelInfo
		if status >= http.StatusInternalServerError {
			nivel = slog.LevelError
		}
		slog.Log(c.Request.Context(), nivel, "requisição atendida",
			"metodo", c.Request.Method,
			"rota", rota,
			"status", status,
			"duracao_ms", time.Since(inicio).Milliseconds(),
			"ip", c.ClientIP(),
		)
	}
}
