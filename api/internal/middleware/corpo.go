package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
)

// Limite do corpo em rotas de JSON, o padrão de toda rota.
const LimiteCorpoJSON int64 = 1 << 20

// LimiteCorpoImagemDeBanner é o da rota de upload da imagem de fundo: os 2 MB da imagem (RN-172)
// mais a folga das fronteiras e dos cabeçalhos do multipart.
const LimiteCorpoImagemDeBanner int64 = domain.MaxBytesDaImagemDeBanner + 64<<10

// LimiteDeCorpo recusa corpo acima do máximo. As rotas com arquivo têm o limite próprio em
// `porRota`, pelo caminho cadastrado no roteador (`/api/v1/admin/banners/imagens`); as demais usam
// o padrão. O tamanho declarado é conferido antes de ler qualquer byte; o leitor limitado cobre
// quem não declara o tamanho ou declara um menor que o real, e nesse caso o erro aparece na leitura.
func LimiteDeCorpo(padrao int64, porRota map[string]int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		maximo := padrao
		if proprio, ok := porRota[c.FullPath()]; ok {
			maximo = proprio
		}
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
