package frete

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func envioDeTeste() EnvioParaEtiqueta {
	return EnvioParaEtiqueta{
		ServicoID: 2,
		Remetente: domain.RemetenteDaLoja{
			Nome: "Rafael Lima", CPF: "52998224725", Telefone: "34991234567", Email: "rafael@exemplo.com", CEP: "38400100",
			Logradouro: "Avenida Afonso Pena", Numero: "100", Bairro: "Centro", Cidade: "Uberlândia", UF: "MG",
		},
		Destinatario: Destinatario{
			Nome: "Ana Souza", CPF: "12345678909", Telefone: "11991234567", Email: "ana@exemplo.com", CEP: "01310100",
			Logradouro: "Avenida Paulista", Numero: "1000", Complemento: "Apto 1", Bairro: "Bela Vista", Cidade: "São Paulo", UF: "SP",
		},
		Itens:     []ItemDeclarado{{Nome: "HTTP/1.1 200 OK", Quantidade: 2, ValorUnitarioCentavos: 10990}},
		LarguraMm: 251, AlturaMm: 50, ProfundidadeMm: 160, PesoG: 620, ValorDeclaradoCentavos: 21980, Etiqueta: "#0014",
	}
}

// RN-176, RN-177: o carrinho leva o remetente, a declaração de conteúdo da pessoa física e a caixa
// em centímetros arredondados para cima, sem float.
func TestColocarNoCarrinho(t *testing.T) {
	var corpo string
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, http.MethodPost, r.Method)
		assert.Equal(t, "/api/v2/me/cart", r.URL.Path)
		bruto, _ := io.ReadAll(r.Body)
		corpo = string(bruto)
		_, _ = w.Write([]byte(`{"id": "env-1", "protocol": "ORD-1", "price": 18.74, "status": "pending"}`))
	})
	envio, err := cliente.ColocarNoCarrinho(context.Background(), envioDeTeste())
	require.NoError(t, err)
	assert.Equal(t, "env-1", envio.ID)
	assert.Equal(t, "ORD-1", envio.Protocolo)
	assert.Equal(t, int64(1874), *envio.CustoCentavos)

	var recebido map[string]any
	require.NoError(t, json.Unmarshal([]byte(corpo), &recebido))
	assert.EqualValues(t, 2, recebido["service"])
	assert.Equal(t, "52998224725", recebido["from"].(map[string]any)["document"])
	assert.Equal(t, "01310100", recebido["to"].(map[string]any)["postal_code"])
	assert.Contains(t, corpo, `"weight":0.620`)
	assert.Contains(t, corpo, `"width":26`, "251 mm vira 26 cm")
	assert.Contains(t, corpo, `"unitary_value":109.90`)
	assert.Contains(t, corpo, `"insurance_value":219.80`)
	assert.Contains(t, corpo, `"non_commercial":true`)
	assert.Contains(t, corpo, `"tag":"#0014"`)
}

// RN-178: a compra sem saldo vira o erro próprio, pela mensagem ou pela compra que não sai paga.
func TestComprarSemSaldo(t *testing.T) {
	for nome, resposta := range map[string]struct {
		status int
		corpo  string
	}{
		"recusada":  {http.StatusUnprocessableEntity, `{"error": "Saldo insuficiente para realizar a compra."}`},
		"pendente":  {http.StatusOK, `{"purchase": {"status": "pending"}, "redirect": "https://pagar"}`},
		"em inglês": {http.StatusBadRequest, `{"message": "Insufficient balance"}`},
	} {
		t.Run(nome, func(t *testing.T) {
			cliente := novoCliente(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(resposta.status)
				_, _ = w.Write([]byte(resposta.corpo))
			})
			assert.ErrorIs(t, cliente.Comprar(context.Background(), "env-1"), domain.ErrSaldoInsuficiente)
		})
	}

	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		bruto, _ := io.ReadAll(r.Body)
		assert.JSONEq(t, `{"orders": ["env-1"]}`, string(bruto))
		_, _ = w.Write([]byte(`{"purchase": {"status": "paid"}}`))
	})
	assert.NoError(t, cliente.Comprar(context.Background(), "env-1"))
}

// RN-163: a consulta devolve o rastreio, o custo e as datas em UTC; data nula não vira evento.
func TestConsultar(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/api/v2/me/orders/env-1", r.URL.Path)
		_, _ = w.Write([]byte(`{"id": "env-1", "price": 18.74, "tracking": "PY65024198BR",
			"generated_at": "2026-11-23 01:03:37", "posted_at": "2026-11-24 14:00:00", "delivered_at": null}`))
	})
	s, err := cliente.Consultar(context.Background(), "env-1")
	require.NoError(t, err)
	assert.Equal(t, "PY65024198BR", s.CodigoRastreio)
	assert.Equal(t, int64(1874), *s.CustoCentavos)
	require.NotNil(t, s.PostadaEm)
	assert.Equal(t, "2026-11-24T14:00:00Z", s.PostadaEm.Format("2006-01-02T15:04:05Z07:00"))
	assert.Nil(t, s.EntregueEm)
	assert.Len(t, s.Eventos(), 2)
}

func TestServicoDaOpcao(t *testing.T) {
	id, ok := ServicoDaOpcao("me-2")
	assert.True(t, ok)
	assert.Equal(t, 2, id)
	_, ok = ServicoDaOpcao(domain.IDRetirada)
	assert.False(t, ok)
	_, ok = ServicoDaOpcao("me-x")
	assert.False(t, ok)
}
