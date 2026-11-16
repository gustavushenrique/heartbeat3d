package handler

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Códigos de erro de infraestrutura (docs/api/conventions.md §3.3). Os de domínio entram
// junto com o módulo de cada um.
const (
	CodigoValidacao             = "ERR_VALIDACAO"
	CodigoRegistroNaoEncontrado = "ERR_REGISTRO_NAO_ENCONTRADO"
	CodigoRotaNaoEncontrada     = "ERR_ROTA_NAO_ENCONTRADA"
	CodigoLimiteDeRequisicoes   = "ERR_LIMITE_DE_REQUISICOES"
	CodigoCorpoGrandeDemais     = "ERR_CORPO_GRANDE_DEMAIS"
	CodigoServicoIndisponivel   = "ERR_SERVICO_INDISPONIVEL"
	CodigoInterno               = "ERR_INTERNO"
)

// Mensagens que mais de um ponto da borda usa.
const (
	MensagemErroInterno         = "Algo deu errado do nosso lado. Tente de novo em instantes"
	MensagemCorpoGrandeDemais   = "O conteúdo enviado é grande demais"
	mensagemServicoIndisponivel = "Serviço indisponível no momento. Tente de novo em instantes"
)

type traducao struct {
	erro     error
	status   int
	codigo   string
	mensagem string
}

// traducoes liga cada erro de domínio à resposta HTTP. Código novo entra aqui e na tabela
// de docs/api/conventions.md §3, no mesmo commit.
var traducoes = []traducao{
	{domain.ErrRegistroNaoEncontrado, http.StatusNotFound, CodigoRegistroNaoEncontrado, "Registro não encontrado"},
	{domain.ErrServicoIndisponivel, http.StatusServiceUnavailable, CodigoServicoIndisponivel, mensagemServicoIndisponivel},
}

// Erro traduz um erro vindo do serviço para a resposta HTTP. O que não tem tradução vira 500
// e é logado com a rota: o texto do erro é técnico e nunca chega ao cliente.
func Erro(c *gin.Context, err error) {
	for _, t := range traducoes {
		if errors.Is(err, t.erro) {
			if t.status >= http.StatusInternalServerError {
				slog.ErrorContext(c.Request.Context(), "dependência indisponível", "rota", c.FullPath(), "erro", err)
			}
			Falha(c, t.status, t.codigo, t.mensagem)
			return
		}
	}
	slog.ErrorContext(c.Request.Context(), "erro sem tradução", "rota", c.FullPath(), "erro", err)
	Falha(c, http.StatusInternalServerError, CodigoInterno, MensagemErroInterno)
}

// RotaNaoEncontrada responde o caminho ou o método que a API não tem.
func RotaNaoEncontrada(c *gin.Context) {
	Falha(c, http.StatusNotFound, CodigoRotaNaoEncontrada, "Rota não encontrada")
}
