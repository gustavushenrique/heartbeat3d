package domain

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// RN-085: a parcela mínima de R$ 50,00 sem juros, até 3x, com os limites exatos.
func TestParcelasSemJuros(t *testing.T) {
	casos := map[int64]int{0: 1, 9999: 1, 10000: 2, 14999: 2, 15000: 3, 99999: 3}
	for total, esperado := range casos {
		assert.Equal(t, esperado, ParcelasSemJuros(total), "total %d", total)
	}
}

// RN-086: 3% sobre o item já com o cupom, para baixo, item por item; indisponível fica de fora.
func TestDescontoPixPorItem(t *testing.T) {
	comCupom := item(ItemProduto, 9990, 1)
	comCupom.DescontoCentavos = 1498
	indisponivel := item(ItemProduto, 5000, 1)
	indisponivel.Problema = &ProblemaDoItem{Erro: ErrItemIndisponivel}
	itens := []ItemCalculado{item(ItemProduto, 3333, 2), comCupom, indisponivel}

	assert.Equal(t, []int64{199, 254, 0}, DescontoPixPorItem(itens), "3% de 66,66 e de 84,92, para baixo")
}

func TestPrecoNoPix(t *testing.T) {
	assert.Equal(t, int64(9691), PrecoNoPix(9990), "99,90 menos 2,99 (3% para baixo)")
}

// RN-082: Pix 15 minutos, cartão 1 hora, contados da criação.
func TestPrazoParaPagar(t *testing.T) {
	criado := time.Date(2026, 11, 22, 10, 0, 0, 0, time.UTC)
	assert.Equal(t, criado.Add(15*time.Minute), PrazoParaPagar(PagamentoPix, criado))
	assert.Equal(t, criado.Add(time.Hour), PrazoParaPagar(PagamentoCartao, criado))

	p := Pedido{Status: PedidoAguardandoPagamento, PagamentoExpiraEm: criado.Add(time.Hour)}
	assert.True(t, AguardaPagamento(p, criado.Add(59*time.Minute)))
	assert.False(t, AguardaPagamento(p, criado.Add(time.Hour)), "no instante do prazo já venceu")
	p.Status = PedidoPago
	assert.False(t, AguardaPagamento(p, criado))
}

// RN-085: o Pix não parcela; o cartão vai de 1 a 5.
func TestConferirParcelas(t *testing.T) {
	require.NoError(t, ConferirParcelas(PagamentoPix, 0))
	require.ErrorIs(t, ConferirParcelas(PagamentoPix, 2), ErrParcelasInvalidas)
	for _, n := range []int{1, 5} {
		require.NoError(t, ConferirParcelas(PagamentoCartao, n))
	}
	for _, n := range []int{0, 6} {
		require.ErrorIs(t, ConferirParcelas(PagamentoCartao, n), ErrParcelasInvalidas)
	}
}

// RN-087: o cliente cancela até a fila; pago, com estorno.
func TestCancelamentoPeloCliente(t *testing.T) {
	assert.True(t, ClientePodeCancelar(PedidoAguardandoPagamento))
	assert.False(t, CancelamentoComEstorno(PedidoAguardandoPagamento))
	for _, s := range []StatusPedido{PedidoPago, PedidoNaFila} {
		assert.True(t, ClientePodeCancelar(s))
		assert.True(t, CancelamentoComEstorno(s))
	}
	for _, s := range []StatusPedido{PedidoImprimindo, PedidoEnviado, PedidoCancelado} {
		assert.False(t, ClientePodeCancelar(s), s)
	}
}

// RN-083: a soma dos estornos nunca passa do pago; o que falhou não conta.
func TestEstornoNoLimiteDoPago(t *testing.T) {
	pago := Pagamento{ValorCentavos: 10000}
	estornos := []Estorno{
		{ValorCentavos: 3000, Situacao: EstornoConcluido},
		{ValorCentavos: 5000, Situacao: EstornoFalhou},
		{ValorCentavos: 1000, Situacao: EstornoManual},
	}
	resta := ValorEstornavel(pago, estornos)
	assert.Equal(t, int64(6000), resta)
	assert.Equal(t, PagamentoEstornadoParcial, SituacaoDepoisDoEstorno(pago, estornos))

	require.NoError(t, ConferirEstorno(6000, "Peça chegou quebrada", resta))
	var acima *ErroEstornoAcimaDoPago
	require.ErrorAs(t, ConferirEstorno(6001, "Peça chegou quebrada", resta), &acima)
	assert.Equal(t, int64(6000), acima.CabeCentavos)

	var validacao *ErroDeValidacao
	require.ErrorAs(t, ConferirEstorno(0, "", resta), &validacao)
	assert.Contains(t, validacao.Campos, "valor_centavos")
	assert.Contains(t, validacao.Campos, "motivo")

	estornos = append(estornos, Estorno{ValorCentavos: 6000, Situacao: EstornoSolicitado})
	assert.Equal(t, PagamentoEstornado, SituacaoDepoisDoEstorno(pago, estornos))
}

// RN-083: a sugestão do estorno parcial é o que o cliente pagou pelo item.
func TestValorPagoPorItem(t *testing.T) {
	i := ItemDoPedido{ID: uuid.New(), PrecoUnitarioCentavos: 5000, Quantidade: 2, DescontoCentavos: 1000, DescontoPagamentoCentavos: 270}
	assert.Equal(t, int64(8730), ValorPagoPorItem([]ItemDoPedido{i})[i.ID])
}
