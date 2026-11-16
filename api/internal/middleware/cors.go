package middleware

import (
	"net/http"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
)

// CORS libera o front quando ele roda em outra origem, como no desenvolvimento sem o proxy do
// Vite. Na produção front e API ficam no mesmo domínio, e nenhuma requisição passa por aqui.
// A única origem aceita é a do front, com credenciais, porque a sessão usa cookie.
func CORS(origemDoFront string) gin.HandlerFunc {
	return cors.New(cors.Config{
		AllowOrigins:     []string{origemDoFront},
		AllowMethods:     []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete},
		AllowHeaders:     []string{"Authorization", "Content-Type", "Idempotency-Key"},
		AllowCredentials: true,
		// Sem expor o Retry-After o navegador o esconde do JavaScript, e a tela não sabe quanto
		// esperar depois de um 429. O defeito só aparece no navegador, nunca no curl.
		ExposeHeaders: []string{"Retry-After", CabecalhoRequestID},
		MaxAge:        12 * time.Hour,
	})
}
