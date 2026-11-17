package middleware

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// CachePublico deixa o navegador e a borda guardarem a resposta de sucesso por maxAge, e
// responde 304 sem corpo quando o cliente já tem a mesma versão (If-None-Match). Serve para
// leituras públicas que mudam pouco, como a vitrine: a resposta é a mesma para todo
// visitante, e por isso pode ser "public".
//
// O ETag é o hash do corpo, calculado depois que o handler responde. Assim ele muda sozinho
// quando o catálogo muda, sem ninguém lembrar de invalidar nada. Só a resposta 200 ganha
// cache: erro não deve ficar guardado.
func CachePublico(maxAge time.Duration) gin.HandlerFunc {
	controle := fmt.Sprintf("public, max-age=%d, stale-while-revalidate=%d", int(maxAge.Seconds()), int((5 * maxAge).Seconds()))
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			c.Next()
			return
		}
		original := c.Writer
		guardado := &escritorGuardado{ResponseWriter: original}
		c.Writer = guardado
		c.Next()
		c.Writer = original

		if guardado.Status() != http.StatusOK {
			_, _ = original.Write(guardado.corpo.Bytes())
			return
		}
		soma := sha256.Sum256(guardado.corpo.Bytes())
		etag := `"` + hex.EncodeToString(soma[:16]) + `"`
		original.Header().Set("ETag", etag)
		original.Header().Set("Cache-Control", controle)
		if correspondeAoETag(c.GetHeader("If-None-Match"), etag) {
			// 304 não leva corpo nem tipo de conteúdo: o cliente usa o que já tem.
			original.Header().Del("Content-Type")
			original.WriteHeader(http.StatusNotModified)
			original.WriteHeaderNow()
			return
		}
		_, _ = original.Write(guardado.corpo.Bytes())
	}
}

// correspondeAoETag confere o If-None-Match, que pode trazer vários ETags separados por
// vírgula, com ou sem o prefixo fraco W/ (RFC 9110 §13.1.2).
func correspondeAoETag(cabecalho, etag string) bool {
	if cabecalho == "" {
		return false
	}
	for _, candidato := range strings.Split(cabecalho, ",") {
		candidato = strings.TrimPrefix(strings.TrimSpace(candidato), "W/")
		if candidato == etag || candidato == "*" {
			return true
		}
	}
	return false
}

// escritorGuardado segura o corpo até o handler terminar, para o ETag ser calculado antes de
// qualquer byte sair. O status continua registrado no escritor original, que só o envia na
// primeira escrita de verdade.
type escritorGuardado struct {
	gin.ResponseWriter
	corpo bytes.Buffer
}

func (e *escritorGuardado) Write(dados []byte) (int, error) { return e.corpo.Write(dados) }

func (e *escritorGuardado) WriteString(dados string) (int, error) { return e.corpo.WriteString(dados) }
