package handler

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/cep"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// CEPHandler atende a consulta de endereço pelo CEP (RN-025). Não há serviço no meio porque
// não há regra de negócio: a rota só repassa a consulta e traduz a resposta.
type CEPHandler struct {
	consulta cep.Consulta
}

// NewCEPHandler recebe a consulta, já com o cache.
func NewCEPHandler(consulta cep.Consulta) *CEPHandler {
	return &CEPHandler{consulta: consulta}
}

type cepResposta struct {
	CEP        string `json:"cep"`
	Logradouro string `json:"logradouro"`
	Bairro     string `json:"bairro"`
	Cidade     string `json:"cidade"`
	UF         string `json:"uf"`
}

// Buscar atende GET /ceps/:cep. É ajuda de preenchimento: 404 e 503 daqui não impedem salvar
// um endereço, só fazem a tela pedir que a pessoa digite.
func (h *CEPHandler) Buscar(c *gin.Context) {
	numero := c.Param("cep")
	if !domain.CEPValido(numero) {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"cep": "CEP inválido. Informe os 8 dígitos"}})
		return
	}
	endereco, err := h.consulta.Buscar(c.Request.Context(), numero)
	if err != nil {
		Erro(c, err)
		return
	}
	// CEP muda muito pouco: o navegador e a borda podem guardar a resposta por um dia.
	c.Header("Cache-Control", "public, max-age=86400")
	Sucesso(c, http.StatusOK, "Endereço do CEP", cepResposta{
		CEP: endereco.CEP, Logradouro: endereco.Logradouro, Bairro: endereco.Bairro, Cidade: endereco.Cidade, UF: endereco.UF,
	})
}
