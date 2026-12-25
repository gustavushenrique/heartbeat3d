package frete

import (
	"context"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// TestEtiquetaNoSandbox compra, gera e cancela uma etiqueta de verdade no sandbox do Melhor Envio,
// para conferir o contrato da API deles (RN-162, RN-163). Só roda com MELHORENVIO_SANDBOX=1 e o
// token no ambiente: gasta saldo de teste do sandbox, que o cancelamento devolve.
func TestEtiquetaNoSandbox(t *testing.T) {
	if os.Getenv("MELHORENVIO_SANDBOX") != "1" {
		t.Skip("defina MELHORENVIO_SANDBOX=1, MELHORENVIO_TOKEN e MELHORENVIO_USER_AGENT para rodar no sandbox")
	}
	m := NewMelhorEnvio(ConfigMelhorEnvio{
		Endereco: "https://sandbox.melhorenvio.com.br", Token: os.Getenv("MELHORENVIO_TOKEN"), UserAgent: os.Getenv("MELHORENVIO_USER_AGENT"),
	})
	ctx := context.Background()
	envio := envioDeTeste()
	envio.ServicoID = 1
	envio.Remetente.CEP = "38400100"

	noCarrinho, err := m.ColocarNoCarrinho(ctx, envio)
	require.NoError(t, err)
	t.Cleanup(func() {
		// Devolve o saldo do sandbox: cancela a etiqueta comprada.
		corpo := map[string]any{"order": map[string]string{"id": noCarrinho.ID, "reason_id": "2", "description": "Teste de integração"}}
		_, _, _ = m.chamar(ctx, prazoDaEtiqueta, http.MethodPost, "/api/v2/me/shipment/cancel", corpo)
	})
	require.NotNil(t, noCarrinho.CustoCentavos)
	require.NoError(t, m.Comprar(ctx, noCarrinho.ID))
	require.NoError(t, m.Gerar(ctx, noCarrinho.ID))

	var codigo string
	// A geração é uma fila do Melhor Envio: no sandbox, levou de segundos a vários minutos.
	for range 60 {
		time.Sleep(5 * time.Second)
		s, err := m.Consultar(ctx, noCarrinho.ID)
		require.NoError(t, err)
		if codigo = s.CodigoRastreio; codigo != "" {
			require.NotNil(t, s.GeradaEm)
			break
		}
	}
	require.NotEmpty(t, codigo, "o sandbox não devolveu o código de rastreio em 5 minutos")
	link, err := m.LinkDeImpressao(ctx, noCarrinho.ID)
	require.NoError(t, err)
	require.NotEmpty(t, link)
	t.Logf("etiqueta %s, rastreio %s, custo %d centavos", noCarrinho.Protocolo, codigo, *noCarrinho.CustoCentavos)
}
