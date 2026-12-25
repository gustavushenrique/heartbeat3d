package frete

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func pacote() domain.Pacote {
	return domain.Pacote{
		Ref:        "opcao-1",
		Embalagem:  domain.Embalagem{LarguraMm: 261, AlturaMm: 140, ProfundidadeMm: 30, PesoG: 250},
		Quantidade: 2, ValorDeclaradoCentavos: 9990,
	}
}

func novoCliente(t *testing.T, responder func(w http.ResponseWriter, r *http.Request)) *MelhorEnvio {
	t.Helper()
	servidor := httptest.NewServer(http.HandlerFunc(responder))
	t.Cleanup(servidor.Close)
	return NewMelhorEnvio(ConfigMelhorEnvio{
		Endereco: servidor.URL + "/", Token: "token-de-teste", UserAgent: "Heartbeat 3D (contato@exemplo.com.br)",
		Servicos: []int{1, 2, 3},
	})
}

// O pedido sai no formato da documentação do Melhor Envio: centímetros inteiros arredondados
// para cima, peso em quilos e valor em reais, sem float.
func TestCotarMontaOPedidoDoMelhorEnvio(t *testing.T) {
	var recebido map[string]any
	var cabecalho http.Header
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/api/v2/me/shipment/calculate", r.URL.Path)
		cabecalho = r.Header
		bruto, _ := io.ReadAll(r.Body)
		require.NoError(t, json.Unmarshal(bruto, &recebido))
		assert.Contains(t, string(bruto), `"weight":0.250`)
		assert.Contains(t, string(bruto), `"insurance_value":99.90`)
		_, _ = w.Write([]byte(`[]`))
	})
	_, err := cliente.Cotar(context.Background(), "38400000", "01310100", []domain.Pacote{pacote()})
	require.NoError(t, err)

	assert.Equal(t, "Bearer token-de-teste", cabecalho.Get("Authorization"))
	assert.Equal(t, "Heartbeat 3D (contato@exemplo.com.br)", cabecalho.Get("User-Agent"))
	assert.Equal(t, map[string]any{"postal_code": "38400000"}, recebido["from"])
	assert.Equal(t, map[string]any{"postal_code": "01310100"}, recebido["to"])
	assert.Equal(t, "1,2,3", recebido["services"])
	produto := recebido["products"].([]any)[0].(map[string]any)
	assert.EqualValues(t, 27, produto["width"], "261 mm vira 27 cm: a caixa não encolhe")
	assert.EqualValues(t, 14, produto["height"])
	assert.EqualValues(t, 3, produto["length"])
	assert.EqualValues(t, 2, produto["quantity"])
}

// Serviço com erro para o trecho fica de fora; o preço é o custom_price, lido sem float.
func TestCotarLeAsOpcoes(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`[
			{"id": 1, "name": "PAC", "price": "25.00", "custom_price": "22.90", "custom_delivery_time": 8, "company": {"name": "Correios"}},
			{"id": 2, "name": "SEDEX", "custom_price": "38.9", "custom_delivery_time": 3, "company": {"name": "Correios"}},
			{"id": 3, "name": ".Package", "error": "Transportadora não atende este trecho.", "company": {"name": "Jadlog"}}
		]`))
	})
	opcoes, err := cliente.Cotar(context.Background(), "38400000", "01310100", []domain.Pacote{pacote()})
	require.NoError(t, err)
	require.Len(t, opcoes, 2)
	assert.Equal(t, "me-1", opcoes[0].ID)
	assert.Equal(t, "Correios", opcoes[0].Transportadora)
	assert.Equal(t, int64(2290), opcoes[0].ValorCentavos)
	assert.Equal(t, int32(8), *opcoes[0].PrazoDias)
	assert.Equal(t, int64(3890), opcoes[1].ValorCentavos, "uma casa decimal só")
}

func TestCotarTraduzAsFalhas(t *testing.T) {
	casos := []struct {
		nome   string
		status int
		corpo  string
		erro   error
	}{
		{"cep de destino recusado", http.StatusUnprocessableEntity, `{"message":"The given data was invalid.","errors":{"to.postal_code":["inválido"]}}`, domain.ErrCEPInvalido},
		{"token recusado", http.StatusUnauthorized, `{"message":"Unauthenticated."}`, domain.ErrServicoIndisponivel},
		{"fora do ar", http.StatusBadGateway, `<html>`, domain.ErrServicoIndisponivel},
		{"resposta ilegível", http.StatusOK, `{"nao":"lista"}`, domain.ErrServicoIndisponivel},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			cliente := novoCliente(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(c.status)
				_, _ = w.Write([]byte(c.corpo))
			})
			_, err := cliente.Cotar(context.Background(), "38400000", "01310100", []domain.Pacote{pacote()})
			assert.True(t, errors.Is(err, c.erro), "%v", err)
		})
	}
}

// Sem token a API sobe, e a cotação responde indisponível sem sair para a rede.
func TestCotarSemToken(t *testing.T) {
	cliente := NewMelhorEnvio(ConfigMelhorEnvio{Endereco: "http://127.0.0.1:1"})
	_, err := cliente.Cotar(context.Background(), "38400000", "01310100", []domain.Pacote{pacote()})
	assert.ErrorIs(t, err, domain.ErrServicoIndisponivel)
}

func TestCentavos(t *testing.T) {
	for texto, esperado := range map[string]int64{
		`"22.90"`: 2290, `"38.9"`: 3890, `"40"`: 4000, `12.34`: 1234, `"0.05"`: 5,
		// Terceira casa diferente de zero arredonda para cima: a loja não cobra menos que a etiqueta.
		`"10.001"`: 1001, `"10.000"`: 1000,
	} {
		valor, ok := centavos(json.RawMessage(texto))
		assert.True(t, ok, texto)
		assert.Equal(t, esperado, valor, texto)
	}
	for _, texto := range []string{`null`, `""`, `"abc"`, `"-1.00"`} {
		_, ok := centavos(json.RawMessage(texto))
		assert.False(t, ok, texto)
	}
}
