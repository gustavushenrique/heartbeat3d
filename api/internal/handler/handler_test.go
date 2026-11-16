package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func TestMain(m *testing.M) {
	gin.SetMode(gin.TestMode)
	ConfigurarValidacao()
	m.Run()
}

// resposta é o envelope como o cliente o recebe, com o JSON cru guardado para conferir que
// nenhuma chave foi omitida.
type resposta struct {
	Status int
	Cru    map[string]json.RawMessage
	Envelope
}

func chamar(t *testing.T, roteador http.Handler, metodo, caminho, corpo string) resposta {
	t.Helper()
	requisicao := httptest.NewRequest(metodo, caminho, strings.NewReader(corpo))
	if corpo != "" {
		requisicao.Header.Set("Content-Type", "application/json")
	}
	gravador := httptest.NewRecorder()
	roteador.ServeHTTP(gravador, requisicao)

	r := resposta{Status: gravador.Code}
	require.NoError(t, json.Unmarshal(gravador.Body.Bytes(), &r.Cru), "corpo: %s", gravador.Body.String())
	require.NoError(t, json.Unmarshal(gravador.Body.Bytes(), &r.Envelope))
	return r
}

func campos(t *testing.T, r resposta) map[string]string {
	t.Helper()
	var dados struct {
		Campos map[string]string `json:"campos"`
	}
	require.NoError(t, json.Unmarshal(r.Cru["data"], &dados))
	return dados.Campos
}

type itemTeste struct {
	ProdutoID  string `json:"produto_id" binding:"required,uuid"`
	Quantidade int    `json:"quantidade" binding:"required,min=1,max=20"`
}

type pedidoTeste struct {
	Email    string      `json:"email" binding:"required,email"`
	Nome     string      `json:"nome" binding:"required,min=3,max=10"`
	Forma    string      `json:"forma_pagamento" binding:"required,oneof=PIX CARTAO"`
	Itens    []itemTeste `json:"itens" binding:"required,min=1,dive"`
	Endereco struct {
		CEP string `json:"cep" binding:"required,len=8"`
	} `json:"endereco"`
}

func roteadorDeTeste() *gin.Engine {
	roteador := gin.New()
	roteador.POST("/pedidos", func(c *gin.Context) {
		var corpo pedidoTeste
		if !LerJSON(c, &corpo) {
			return
		}
		Sucesso(c, http.StatusCreated, "Pedido criado", gin.H{"itens": len(corpo.Itens)})
	})
	roteador.GET("/erro", func(c *gin.Context) {
		switch c.Query("tipo") {
		case "nao_encontrado":
			Erro(c, fmt.Errorf("buscar cor: %w", domain.ErrRegistroNaoEncontrado))
		case "indisponivel":
			Erro(c, fmt.Errorf("cotar frete: %w", domain.ErrServicoIndisponivel))
		default:
			Erro(c, errors.New("pq: relation \"produto\" does not exist"))
		}
	})
	roteador.NoRoute(RotaNaoEncontrada)
	return roteador
}

func TestSucessoTrazAsQuatroChavesDoEnvelope(t *testing.T) {
	corpo := `{"email":"ana@exemplo.com.br","nome":"Ana","forma_pagamento":"PIX",
		"itens":[{"produto_id":"019a2f6e-7b1c-7c3a-9d2e-3f4a5b6c7d8e","quantidade":2}],
		"endereco":{"cep":"38400000"},"total_centavos":1}`
	r := chamar(t, roteadorDeTeste(), http.MethodPost, "/pedidos", corpo)

	assert.Equal(t, http.StatusCreated, r.Status)
	assert.True(t, r.Success)
	assert.Equal(t, "Pedido criado", r.Message)
	assert.JSONEq(t, `{"itens":1}`, string(r.Cru["data"]))
	// A chave error vem sempre, com null: nunca é omitida.
	assert.JSONEq(t, `null`, string(r.Cru["error"]))
	assert.Len(t, r.Cru, 4)
}

func TestValidacaoRespondeCamposComNomePublicoECaminhoCompleto(t *testing.T) {
	corpo := `{"email":"sem-arroba","nome":"Al","forma_pagamento":"DINHEIRO",
		"itens":[{"produto_id":"019a2f6e-7b1c-7c3a-9d2e-3f4a5b6c7d8e","quantidade":1},{"produto_id":"abc","quantidade":99}],
		"endereco":{"cep":"123"}}`
	r := chamar(t, roteadorDeTeste(), http.MethodPost, "/pedidos", corpo)

	assert.Equal(t, http.StatusUnprocessableEntity, r.Status)
	assert.False(t, r.Success)
	assert.Equal(t, "Dados inválidos", r.Message)
	require.NotNil(t, r.Error)
	assert.Equal(t, "ERR_VALIDACAO", *r.Error)
	assert.Equal(t, map[string]string{
		"email":               "E-mail inválido",
		"nome":                "Mínimo 3 caracteres",
		"forma_pagamento":     "Valor inválido",
		"itens[1].produto_id": "Identificador inválido",
		"itens[1].quantidade": "Máximo 20",
		"endereco.cep":        "Exatamente 8 caracteres",
	}, campos(t, r))
}

func TestValidacaoDeCampoObrigatorioEDeListaVazia(t *testing.T) {
	r := chamar(t, roteadorDeTeste(), http.MethodPost, "/pedidos", `{"itens":[]}`)

	assert.Equal(t, http.StatusUnprocessableEntity, r.Status)
	c := campos(t, r)
	assert.Equal(t, "Campo obrigatório", c["email"])
	assert.Equal(t, "Mínimo 1 itens", c["itens"])
	for chave := range c {
		assert.Equal(t, strings.ToLower(chave), chave, "a chave é o nome público, e não o nome do campo em Go")
	}
}

func TestValidacaoDeTipoErradoApontaOCampo(t *testing.T) {
	r := chamar(t, roteadorDeTeste(), http.MethodPost, "/pedidos", `{"email":"ana@exemplo.com.br","nome":42}`)

	assert.Equal(t, http.StatusUnprocessableEntity, r.Status)
	assert.Equal(t, map[string]string{"nome": "Valor inválido"}, campos(t, r))
}

func TestJSONMalformadoECorpoVazioRespondemSemCampos(t *testing.T) {
	for nome, corpo := range map[string]string{"malformado": `{"email":`, "vazio": ""} {
		t.Run(nome, func(t *testing.T) {
			r := chamar(t, roteadorDeTeste(), http.MethodPost, "/pedidos", corpo)

			assert.Equal(t, http.StatusUnprocessableEntity, r.Status)
			require.NotNil(t, r.Error)
			assert.Equal(t, "ERR_VALIDACAO", *r.Error)
			assert.JSONEq(t, `null`, string(r.Cru["data"]))
		})
	}
}

func TestCorpoAcimaDoLimiteResponde413(t *testing.T) {
	roteador := gin.New()
	roteador.POST("/pedidos", func(c *gin.Context) {
		// O leitor limitado é o que o middleware de corpo instala.
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16)
		var corpo pedidoTeste
		if !LerJSON(c, &corpo) {
			return
		}
		Sucesso(c, http.StatusCreated, "Pedido criado", nil)
	})
	r := chamar(t, roteador, http.MethodPost, "/pedidos", `{"email":"ana@exemplo.com.br","nome":"Ana"}`)

	assert.Equal(t, http.StatusRequestEntityTooLarge, r.Status)
	require.NotNil(t, r.Error)
	assert.Equal(t, "ERR_CORPO_GRANDE_DEMAIS", *r.Error)
}

func TestErroDeDominioViraRespostaHTTP(t *testing.T) {
	casos := map[string]struct {
		status int
		codigo string
	}{
		"nao_encontrado": {http.StatusNotFound, "ERR_REGISTRO_NAO_ENCONTRADO"},
		"indisponivel":   {http.StatusServiceUnavailable, "ERR_SERVICO_INDISPONIVEL"},
		"desconhecido":   {http.StatusInternalServerError, "ERR_INTERNO"},
	}
	for tipo, esperado := range casos {
		t.Run(tipo, func(t *testing.T) {
			r := chamar(t, roteadorDeTeste(), http.MethodGet, "/erro?tipo="+tipo, "")

			assert.Equal(t, esperado.status, r.Status)
			assert.False(t, r.Success)
			require.NotNil(t, r.Error)
			assert.Equal(t, esperado.codigo, *r.Error)
			assert.JSONEq(t, `null`, string(r.Cru["data"]))
			// O texto técnico do erro fica no log: a mensagem é para a pessoa.
			assert.NotContains(t, r.Message, "relation")
			assert.NotContains(t, r.Message, "not found")
		})
	}
}

func TestRotaInexistenteRespondeNoEnvelope(t *testing.T) {
	r := chamar(t, roteadorDeTeste(), http.MethodGet, "/nao-existe", "")

	assert.Equal(t, http.StatusNotFound, r.Status)
	require.NotNil(t, r.Error)
	assert.Equal(t, "ERR_ROTA_NAO_ENCONTRADA", *r.Error)
}

type verificadorFalso struct {
	erro     error
	chamadas int
}

func (v *verificadorFalso) Verificar(context.Context) error {
	v.chamadas++
	return v.erro
}

func roteadorDeSaude(dependencias ...Dependencia) *gin.Engine {
	saude := NewSaudeHandler(dependencias...)
	roteador := gin.New()
	roteador.GET("/health", saude.Health)
	roteador.GET("/ready", saude.Ready)
	return roteador
}

func TestHealthNaoConsultaDependencia(t *testing.T) {
	banco := &verificadorFalso{erro: errors.New("banco fora do ar")}
	r := chamar(t, roteadorDeSaude(Dependencia{Nome: "banco", Verificador: banco}), http.MethodGet, "/health", "")

	assert.Equal(t, http.StatusOK, r.Status)
	assert.True(t, r.Success)
	assert.Zero(t, banco.chamadas)
}

func TestReadyConfereTodasAsDependencias(t *testing.T) {
	banco, arquivos := &verificadorFalso{}, &verificadorFalso{}
	r := chamar(t, roteadorDeSaude(
		Dependencia{Nome: "banco", Verificador: banco},
		Dependencia{Nome: "armazenamento", Verificador: arquivos},
	), http.MethodGet, "/ready", "")

	assert.Equal(t, http.StatusOK, r.Status)
	assert.Equal(t, 1, banco.chamadas)
	assert.Equal(t, 1, arquivos.chamadas)
}

func TestReadyResponde503SemDizerQualDependenciaFalhou(t *testing.T) {
	arquivos := &verificadorFalso{erro: errors.New("dial tcp 10.0.0.7:9000: connection refused")}
	r := chamar(t, roteadorDeSaude(
		Dependencia{Nome: "banco", Verificador: &verificadorFalso{}},
		Dependencia{Nome: "armazenamento", Verificador: arquivos},
	), http.MethodGet, "/ready", "")

	assert.Equal(t, http.StatusServiceUnavailable, r.Status)
	require.NotNil(t, r.Error)
	assert.Equal(t, "ERR_SERVICO_INDISPONIVEL", *r.Error)
	assert.NotContains(t, r.Message, "10.0.0.7")
	assert.NotContains(t, r.Message, "armazenamento")
}
