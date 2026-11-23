package domain

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func diaDe(a int, m time.Month, d int) time.Time { return time.Date(a, m, d, 0, 0, 0, 0, time.UTC) }

// RN-077: a previsão conta só os dias úteis, no fuso da loja.
func TestDataPrevistaDeEnvio(t *testing.T) {
	// Pago num domingo às 23h de Brasília (segunda em UTC): conta a partir de domingo.
	domingoANoite := time.Date(2026, 11, 23, 2, 0, 0, 0, time.UTC)
	assert.Equal(t, diaDe(2026, 11, 27), DataPrevistaDeEnvio(domingoANoite, 5), "seg a sex")
	// Pago na sexta, 2 dias úteis: segunda e terça.
	assert.Equal(t, diaDe(2026, 12, 1), DataPrevistaDeEnvio(time.Date(2026, 11, 27, 15, 0, 0, 0, time.UTC), 2))
	assert.Equal(t, diaDe(2026, 11, 27), DataPrevistaDeEnvio(time.Date(2026, 11, 27, 15, 0, 0, 0, time.UTC), 0))
}

// RN-077: atrasado é previsão vencida sem envio; a nova previsão do admin passa na frente.
func TestAtrasado(t *testing.T) {
	prevista := diaDe(2026, 11, 27)
	p := Pedido{Status: PedidoImprimindo, EnvioPrevistoEm: &prevista}
	assert.False(t, p.Atrasado(diaDe(2026, 11, 27)), "no dia ainda não")
	assert.True(t, p.Atrasado(diaDe(2026, 11, 28)))

	nova := diaDe(2026, 12, 2)
	p.NovaPrevisaoEnvioEm = &nova
	assert.False(t, p.Atrasado(diaDe(2026, 11, 28)), "a nova previsão vale")
	assert.True(t, p.Atrasado(diaDe(2026, 12, 3)))

	p.Status = PedidoEnviado
	assert.False(t, p.Atrasado(diaDe(2026, 12, 3)), "enviado não atrasa")
	assert.False(t, Pedido{Status: PedidoNaFila}.Atrasado(diaDe(2026, 12, 3)), "sem previsão, sem atraso")
}

func TestAcoesDoAdmin(t *testing.T) {
	assert.True(t, AdminPodeMudar(PedidoNaFila, PedidoImprimindo))
	assert.True(t, AdminPodeMudar(PedidoPago, PedidoCancelado))
	assert.True(t, AdminPodeMudar(PedidoAguardandoRetirada, PedidoEntregue))
	assert.False(t, AdminPodeMudar(PedidoAguardandoPagamento, PedidoPago), "pago é do gateway")
	assert.False(t, AdminPodeMudar(PedidoImprimindo, PedidoCancelado), "impresso não cancela")
	assert.False(t, AdminPodeMudar(PedidoImprimindo, PedidoEnviado), "envio é da 9.2")
}

func TestConferirNovaPrevisao(t *testing.T) {
	hoje := diaDe(2026, 11, 28)
	require.NoError(t, ConferirNovaPrevisao(PedidoImprimindo, hoje, hoje, "Faltou filamento"))
	var v *ErroDeValidacao
	require.ErrorAs(t, ConferirNovaPrevisao(PedidoImprimindo, diaDe(2026, 11, 27), hoje, ""), &v)
	assert.Contains(t, v.Campos, "data")
	require.ErrorIs(t, ConferirNovaPrevisao(PedidoEnviado, hoje, hoje, ""), ErrTransicaoInvalida)
}
