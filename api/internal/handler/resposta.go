// Package handler é a borda HTTP: DTOs, binding, envelope de resposta e tradução de erro.
// Nenhuma regra de negócio mora aqui.
package handler

import (
	"github.com/gin-gonic/gin"
)

// Envelope é o formato de toda resposta, de sucesso ou de erro (docs/api/conventions.md §1).
// Os nomes do envelope são em inglês, vocabulário de protocolo; o que vai dentro de data
// segue o modelo, em português.
type Envelope struct {
	Success bool    `json:"success"`
	Message string  `json:"message"`
	Data    any     `json:"data"`
	Error   *string `json:"error"`
}

// Sucesso responde 2xx. Operação sem retorno passa data nil e responde 200: não existe 204,
// para o cliente tratar toda resposta do mesmo jeito.
func Sucesso(c *gin.Context, status int, mensagem string, data any) {
	c.JSON(status, Envelope{Success: true, Message: mensagem, Data: data})
}

// Falha responde 4xx ou 5xx com o código técnico e a mensagem para a pessoa, e encerra a
// cadeia de handlers. O cliente decide o comportamento pelo código; a mensagem é para exibir.
func Falha(c *gin.Context, status int, codigo, mensagem string) {
	falhaComDados(c, status, codigo, mensagem, nil)
}

// falhaComDados existe para a única falha que leva data: a de validação, com os campos.
func falhaComDados(c *gin.Context, status int, codigo, mensagem string, data any) {
	c.AbortWithStatusJSON(status, Envelope{Success: false, Message: mensagem, Data: data, Error: &codigo})
}
