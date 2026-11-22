package pagamento

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const segredo = "segredo-do-aviso"

func novoCliente(t *testing.T, responder func(w http.ResponseWriter, r *http.Request)) *MercadoPago {
	t.Helper()
	servidor := httptest.NewServer(http.HandlerFunc(responder))
	t.Cleanup(servidor.Close)
	return NewMercadoPago(ConfigMercadoPago{Endereco: servidor.URL + "/", Token: "token-de-teste", SegredoDoAviso: segredo})
}

func cobranca() Cobranca {
	return Cobranca{
		Referencia: "pag-1", ValorCentavos: 9700, Chave: uuid.New(), ExpiraEm: time.Now().Add(15 * time.Minute),
		Pagador: Pagador{Nome: "Ana Souza Lima", Email: "ana@exemplo.com", CPF: "52998224725"},
	}
}

// Respostas reais do sandbox em 22/11/2026, cortadas ao que o cliente lê.
const (
	orderPix = `{"id":"ORD1","status":"action_required","status_detail":"waiting_transfer","external_reference":"pag-1",
		"transactions":{"payments":[{"id":"PAY1","amount":"97.00","status":"action_required","status_detail":"waiting_transfer",
		"date_of_expiration":"2026-11-22T18:08:21.917+00:00","payment_method":{"id":"pix","qr_code":"000201copia","qr_code_base64":"iVBOR"}}]}}`
	orderCartao4x = `{"id":"ORD2","status":"processed","status_detail":"accredited","external_reference":"pag-2",
		"transactions":{"payments":[{"id":"PAY2","amount":"120.00","paid_amount":"133.64","status":"processed","status_detail":"accredited"}]}}`
	orderRecusada = `{"errors":[{"code":"failed","message":"The following transactions failed"}],"data":{"id":"ORD3","status":"failed",
		"status_detail":"failed","transactions":{"payments":[{"id":"PAY3","status":"failed","status_detail":"insufficient_amount"}]}}}`
)

// O Pix vai com o valor em reais sem float, o prazo que resta, a chave de idempotência e o CPF;
// volta com o QR e o copia e cola (RN-080, RN-082).
func TestCobrarPix(t *testing.T) {
	c := cobranca()
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/orders", r.URL.Path)
		assert.Equal(t, "Bearer token-de-teste", r.Header.Get("Authorization"))
		assert.Equal(t, c.Chave.String(), r.Header.Get("X-Idempotency-Key"))
		bruto, _ := io.ReadAll(r.Body)
		for _, trecho := range []string{`"total_amount":"97.00"`, `"external_reference":"pag-1"`, `"id":"pix"`,
			`"expiration_time":"PT14M"`, `"number":"52998224725"`, `"first_name":"Ana"`, `"last_name":"Souza Lima"`} {
			assert.Contains(t, string(bruto), trecho)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(orderPix))
	})
	s, err := cliente.CobrarPix(context.Background(), c)
	require.NoError(t, err)
	assert.Equal(t, domain.PagamentoPendente, s.Situacao)
	assert.Equal(t, "ORD1", s.OrderID)
	assert.Equal(t, "PAY1", s.TransacaoID)
	require.NotNil(t, s.Pix)
	assert.Equal(t, "000201copia", s.Pix.CopiaECola)
	require.NotNil(t, s.ExpiraEm)
}

// RN-082: Pix com menos de um minuto de prazo não é gerado; o pedido já está vencendo.
func TestPixSemPrazo(t *testing.T) {
	c := cobranca()
	c.ExpiraEm = time.Now().Add(30 * time.Second)
	_, err := novoCliente(t, func(http.ResponseWriter, *http.Request) { t.Fatal("não devia chamar") }).CobrarPix(context.Background(), c)
	require.ErrorIs(t, err, domain.ErrPedidoNaoAguardaPagamento)
}

// RN-085: o cartão em 4x volta com o que o cliente pagou com os juros; a loja cobra o total.
func TestCobrarCartaoComJuros(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		bruto, _ := io.ReadAll(r.Body)
		assert.Contains(t, string(bruto), `"installments":4`)
		assert.Contains(t, string(bruto), `"token":"tok"`)
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(orderCartao4x))
	})
	s, err := cliente.CobrarCartao(context.Background(), cobranca(), Cartao{Token: "tok", Meio: "master", Parcelas: 4})
	require.NoError(t, err)
	assert.Equal(t, domain.PagamentoAprovado, s.Situacao)
	require.NotNil(t, s.ValorClienteCentavos)
	assert.Equal(t, int64(13364), *s.ValorClienteCentavos)
}

// A recusa do emissor é situação, não erro: o cliente tenta de novo com outro cartão (RN-082).
func TestCartaoRecusado(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusPaymentRequired)
		_, _ = w.Write([]byte(orderRecusada))
	})
	s, err := cliente.CobrarCartao(context.Background(), cobranca(), Cartao{Token: "tok", Meio: "master", Parcelas: 1})
	require.NoError(t, err)
	assert.Equal(t, domain.PagamentoRecusado, s.Situacao)
	assert.Equal(t, "insufficient_amount", s.Detalhe)
	assert.Equal(t, "ORD3", s.OrderID)
}

func TestTokenDoCartaoRecusadoPeloGateway(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnprocessableEntity)
		_, _ = w.Write([]byte(`{"errors":[{"code":"unprocessable_content"}]}`))
	})
	_, err := cliente.CobrarCartao(context.Background(), cobranca(), Cartao{Token: "usado", Meio: "master", Parcelas: 1})
	require.ErrorIs(t, err, domain.ErrCartaoInvalido)
}

func TestSemTokenOGatewayFicaIndisponivel(t *testing.T) {
	cliente := NewMercadoPago(ConfigMercadoPago{Endereco: "http://127.0.0.1:1"})
	_, err := cliente.Consultar(context.Background(), "ORD1")
	require.ErrorIs(t, err, domain.ErrServicoIndisponivel)
}

// A taxa é o valor menos o líquido, e a devolvida soma o que cada estorno devolveu (os números
// do sandbox: R$ 120,00 em 2x, líquido R$ 110,99, estornos de R$ 20,00 e R$ 100,00).
func TestValores(t *testing.T) {
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/payments/search":
			assert.Equal(t, "pag-2", r.URL.Query().Get("external_reference"))
			_, _ = w.Write([]byte(`{"results":[{"id":189995166171}]}`))
		case "/v1/payments/189995166171":
			_, _ = w.Write([]byte(`{"id":189995166171,"transaction_amount":120,"transaction_details":{"net_received_amount":110.99},
				"refunds":[{"charges_details":[{"amount":0.6},{"amount":0.9}]},{"charges_details":[{"amount":2.99},{"amount":4.52}]}]}`))
		default:
			t.Fatalf("caminho inesperado %s", r.URL.Path)
		}
	})
	v, err := cliente.Valores(context.Background(), "pag-2")
	require.NoError(t, err)
	assert.Equal(t, Valores{TaxaCentavos: 901, LiquidoCentavos: 11099, TaxaDevolvidaCentavos: 901}, v)
}

// RN-083: o parcial leva o valor e a transação; o total vai sem corpo.
func TestEstornar(t *testing.T) {
	var corpos []string
	cliente := novoCliente(t, func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/v1/orders/ORD2/refund", r.URL.Path)
		assert.NotEmpty(t, r.Header.Get("X-Idempotency-Key"))
		bruto, _ := io.ReadAll(r.Body)
		corpos = append(corpos, string(bruto))
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"transactions":{"refunds":[{"id":"REF1","status":"processed"},{"id":"REF2","status":"processed"}]}}`))
	})
	valor := int64(2000)
	feito, err := cliente.Estornar(context.Background(), "ORD2", "PAY2", &valor, uuid.New())
	require.NoError(t, err)
	assert.Equal(t, EstornoFeito{ID: "REF2", Situacao: domain.EstornoConcluido}, feito)
	_, err = cliente.Estornar(context.Background(), "ORD2", "PAY2", nil, uuid.New())
	require.NoError(t, err)
	assert.JSONEq(t, `{"transactions":[{"id":"PAY2","amount":"20.00"}]}`, corpos[0])
	assert.Empty(t, corpos[1])
}

func assinar(dataID, requestID, ts string) string {
	mac := hmac.New(sha256.New, []byte(segredo))
	mac.Write([]byte("id:" + dataID + ";request-id:" + requestID + ";ts:" + ts + ";"))
	return "ts=" + ts + ",v1=" + hex.EncodeToString(mac.Sum(nil))
}

// RN-081: só passa o aviso assinado com a assinatura secreta; o id alfanumérico entra em
// minúsculas no manifesto.
func TestConferirAviso(t *testing.T) {
	cliente := NewMercadoPago(ConfigMercadoPago{Token: "t", SegredoDoAviso: segredo})
	corpo, _ := json.Marshal(map[string]any{"type": "order", "action": "order.processed", "data": map[string]string{"id": "ORD1ABC"}})
	cab := http.Header{}
	cab.Set("x-request-id", "req-1")
	cab.Set("x-signature", assinar("ord1abc", "req-1", "1700000000"))

	aviso, err := cliente.ConferirAviso(cab, map[string]string{"data.id": "ORD1ABC", "type": "order"}, corpo)
	require.NoError(t, err)
	assert.Equal(t, domain.AvisoDeOrder, aviso.Tipo)
	assert.Equal(t, "ORD1ABC", aviso.RecursoID)
	assert.NotEmpty(t, aviso.EventoID)

	cab.Set("x-signature", assinar("ord1abc", "outro", "1700000000"))
	_, err = cliente.ConferirAviso(cab, map[string]string{"data.id": "ORD1ABC"}, corpo)
	require.ErrorIs(t, err, domain.ErrAssinaturaInvalida)

	cab.Del("x-signature")
	_, err = cliente.ConferirAviso(cab, map[string]string{"data.id": "ORD1ABC"}, corpo)
	require.ErrorIs(t, err, domain.ErrAssinaturaInvalida)
}

func TestCentavos(t *testing.T) {
	casos := map[string]int64{`"120.00"`: 12000, `110.99`: 11099, `0.6`: 60, `"133.64"`: 13364, `2.995`: 300, `120`: 12000}
	for bruto, esperado := range casos {
		v, ok := centavos(json.RawMessage(bruto))
		assert.True(t, ok, bruto)
		assert.Equal(t, esperado, v, bruto)
	}
	assert.Equal(t, "97.00", reais(9700))
	assert.Equal(t, "0.05", reais(5))
}
