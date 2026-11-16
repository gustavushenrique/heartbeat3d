package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"
)

const mensagemDadosInvalidos = "Dados inválidos"

var configurarUmaVez sync.Once

// ConfigurarValidacao registra, no validador do Gin, o nome público de cada campo. Sem isso
// a resposta sai com o nome do campo em Go ("Codigo" no lugar de "codigo") e o formulário
// deixa de destacar o campo, em silêncio (docs/api/conventions.md §5).
func ConfigurarValidacao() {
	configurarUmaVez.Do(func() {
		validador, ok := binding.Validator.Engine().(*validator.Validate)
		if !ok {
			panic("o validador do Gin não é o go-playground/validator")
		}
		validador.RegisterTagNameFunc(func(campo reflect.StructField) string {
			nome, _, _ := strings.Cut(campo.Tag.Get("json"), ",")
			if nome == "" || nome == "-" {
				return campo.Name
			}
			return nome
		})
	})
}

// LerJSON faz o binding do corpo no DTO. Quando o corpo não passa, responde o erro e devolve
// false: o handler só precisa parar. Campo desconhecido é ignorado, e campo que o cliente não
// pode mandar (preço, total, status) simplesmente não existe no DTO (RN-070).
func LerJSON(c *gin.Context, destino any) bool {
	err := c.ShouldBindJSON(destino)
	if err == nil {
		return true
	}

	var grandeDemais *http.MaxBytesError
	if errors.As(err, &grandeDemais) {
		Falha(c, http.StatusRequestEntityTooLarge, CodigoCorpoGrandeDemais, MensagemCorpoGrandeDemais)
		return false
	}

	var deCampos validator.ValidationErrors
	if errors.As(err, &deCampos) {
		campos := make(map[string]string, len(deCampos))
		for _, erroDeCampo := range deCampos {
			campos[caminhoDoCampo(erroDeCampo)] = mensagemDoCampo(erroDeCampo)
		}
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos, gin.H{"campos": campos})
		return false
	}

	// Tipo errado num campo (texto onde se espera número): o decodificador sabe qual foi.
	var deTipo *json.UnmarshalTypeError
	if errors.As(err, &deTipo) && deTipo.Field != "" {
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos,
			gin.H{"campos": map[string]string{deTipo.Field: "Valor inválido"}})
		return false
	}

	// JSON malformado ou corpo vazio: não há campo para apontar.
	Falha(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos)
	return false
}

// caminhoDoCampo devolve o caminho completo com os nomes públicos: ponto entre objetos e [i]
// em listas, como "itens[1].quantidade". O validador põe o nome da struct na frente, e ele sai.
func caminhoDoCampo(erro validator.FieldError) string {
	_, caminho, achou := strings.Cut(erro.Namespace(), ".")
	if !achou {
		return erro.Field()
	}
	return caminho
}

// mensagemDoCampo traduz a regra que falhou. Tag sem tradução vira "Valor inválido", nunca o
// texto em inglês do validador.
func mensagemDoCampo(erro validator.FieldError) string {
	switch erro.Tag() {
	case "required", "required_if", "required_unless", "required_with", "required_without":
		return "Campo obrigatório"
	case "email":
		return "E-mail inválido"
	case "uuid", "uuid4", "uuid7":
		return "Identificador inválido"
	case "min", "gte":
		return comLimite(erro, "Mínimo")
	case "max", "lte":
		return comLimite(erro, "Máximo")
	case "len":
		return comLimite(erro, "Exatamente")
	default:
		return "Valor inválido"
	}
}

// comLimite escreve o limite com a unidade do tipo do campo: caracteres em texto, itens em
// lista e nada em número.
func comLimite(erro validator.FieldError, prefixo string) string {
	switch erro.Kind() {
	case reflect.String:
		return fmt.Sprintf("%s %s caracteres", prefixo, erro.Param())
	case reflect.Slice, reflect.Array, reflect.Map:
		return fmt.Sprintf("%s %s itens", prefixo, erro.Param())
	default:
		return fmt.Sprintf("%s %s", prefixo, erro.Param())
	}
}
