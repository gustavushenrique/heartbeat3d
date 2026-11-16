// Package middleware reúne o que roda antes de todo handler: identificação da requisição,
// log, recuperação de pânico, CORS e os limites de requisições e de corpo.
package middleware

import (
	"context"
	"log/slog"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// CabecalhoRequestID é o cabeçalho de resposta com o identificador da requisição.
const CabecalhoRequestID = "X-Request-Id"

type chaveDeContexto struct{}

// RequestID dá um identificador a cada requisição. Ele volta no cabeçalho da resposta e entra
// em todo log feito com o contexto da requisição: com o id que o cliente informa, acha-se o
// que aconteceu. O id é sempre gerado aqui: aceitar o que vem de fora deixaria qualquer um
// escrever no log.
func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := domain.NovoID().String()
		c.Header(CabecalhoRequestID, id)
		c.Request = c.Request.WithContext(context.WithValue(c.Request.Context(), chaveDeContexto{}, id))
		c.Next()
	}
}

// RequestIDDoContexto devolve o identificador da requisição, ou vazio fora de uma.
func RequestIDDoContexto(ctx context.Context) string {
	id, _ := ctx.Value(chaveDeContexto{}).(string)
	return id
}

// manipuladorComRequestID acrescenta o request_id a todo registro de log que carrega o
// contexto de uma requisição.
type manipuladorComRequestID struct {
	slog.Handler
}

// ComRequestID embrulha o manipulador de log da aplicação.
func ComRequestID(manipulador slog.Handler) slog.Handler {
	return manipuladorComRequestID{Handler: manipulador}
}

func (m manipuladorComRequestID) Handle(ctx context.Context, registro slog.Record) error {
	if id := RequestIDDoContexto(ctx); id != "" {
		registro.AddAttrs(slog.String("request_id", id))
	}
	return m.Handler.Handle(ctx, registro)
}

func (m manipuladorComRequestID) WithAttrs(atributos []slog.Attr) slog.Handler {
	return manipuladorComRequestID{Handler: m.Handler.WithAttrs(atributos)}
}

func (m manipuladorComRequestID) WithGroup(nome string) slog.Handler {
	return manipuladorComRequestID{Handler: m.Handler.WithGroup(nome)}
}
