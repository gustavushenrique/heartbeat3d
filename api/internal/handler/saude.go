package handler

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// Prazo de cada dependência no /ready. Quem chama é monitor e orquestrador: resposta lenta
// vale como "não pronto".
const prazoDaVerificacao = 3 * time.Second

// Verificador é uma dependência que sabe dizer se está respondendo.
type Verificador interface {
	Verificar(ctx context.Context) error
}

// Dependencia dá nome a um verificador, para o log dizer qual falhou.
type Dependencia struct {
	Nome        string
	Verificador Verificador
}

// SaudeHandler atende as rotas de infraestrutura, que ficam fora de /api/v1.
type SaudeHandler struct {
	dependencias []Dependencia
}

// NewSaudeHandler recebe as dependências que o /ready confere.
func NewSaudeHandler(dependencias ...Dependencia) *SaudeHandler {
	return &SaudeHandler{dependencias: dependencias}
}

// Health diz que o processo está vivo. Não toca em banco nem em armazenamento: se tocasse, o
// banco fora do ar faria o orquestrador reiniciar uma API que está sã.
func (h *SaudeHandler) Health(c *gin.Context) {
	Sucesso(c, http.StatusOK, "Serviço no ar", nil)
}

// Ready diz que a API pode atender: banco e armazenamento respondendo. O nome da dependência
// que falhou vai para o log, e não para a resposta, que é pública.
func (h *SaudeHandler) Ready(c *gin.Context) {
	for _, dependencia := range h.dependencias {
		ctx, cancelar := context.WithTimeout(c.Request.Context(), prazoDaVerificacao)
		err := dependencia.Verificador.Verificar(ctx)
		cancelar()
		if err != nil {
			slog.ErrorContext(c.Request.Context(), "dependência não respondeu", "dependencia", dependencia.Nome, "erro", err)
			Falha(c, http.StatusServiceUnavailable, CodigoServicoIndisponivel, mensagemServicoIndisponivel)
			return
		}
	}
	Sucesso(c, http.StatusOK, "Serviço pronto", nil)
}
