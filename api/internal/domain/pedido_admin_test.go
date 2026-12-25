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
	em := func(s StatusPedido, servico string) Pedido {
		return Pedido{Status: s, Frete: OpcaoDeFrete{Servico: servico}}
	}
	assert.False(t, em(PedidoNaFila, "ENTREGA").AdminPodeMudarPara(PedidoImprimindo), "a impressão começa pela peça marcada (RN-179)")
	assert.True(t, em(PedidoNaFila, "ENTREGA").AdminPodeMudarPara(PedidoCancelado))
	assert.True(t, em(PedidoPago, "ENTREGA").AdminPodeMudarPara(PedidoCancelado))
	assert.True(t, em(PedidoAguardandoRetirada, ServicoRetirada).AdminPodeMudarPara(PedidoEntregue))
	assert.False(t, em(PedidoAguardandoPagamento, "ENTREGA").AdminPodeMudarPara(PedidoPago), "pago é do gateway")
	assert.False(t, em(PedidoImprimindo, "ENTREGA").AdminPodeMudarPara(PedidoCancelado), "impresso não cancela")
	assert.False(t, em(PedidoImprimindo, "ENTREGA").AdminPodeMudarPara(PedidoEnviado), "a postagem é do rastreio")

	// RN-162, RN-164: impresso, a entrega pede a etiqueta e a retirada fica pronta.
	assert.Equal(t, []StatusPedido{PedidoAguardandoPostagem}, em(PedidoImprimindo, "ENTREGA").AcoesDoAdmin())
	assert.False(t, em(PedidoImprimindo, "ENTREGA").AdminPodeMudarPara(PedidoAguardandoPostagem), "só com a etiqueta")
	assert.True(t, em(PedidoImprimindo, ServicoRetirada).AdminPodeMudarPara(PedidoAguardandoRetirada))
	assert.False(t, em(PedidoImprimindo, ServicoRetirada).AdminPodeMudarPara(PedidoAguardandoPostagem))

	// RN-179: com peça por imprimir, nem etiqueta nem retirada.
	faltando := em(PedidoImprimindo, ServicoRetirada)
	faltando.Itens = []ItemDoPedido{{Quantidade: 1}}
	assert.Empty(t, faltando.AcoesDoAdmin())
	assert.False(t, faltando.AdminPodeMudarPara(PedidoAguardandoRetirada))
}

func TestConferirNovaPrevisao(t *testing.T) {
	hoje := diaDe(2026, 11, 28)
	require.NoError(t, ConferirNovaPrevisao(PedidoImprimindo, hoje, hoje, "Faltou filamento"))
	var v *ErroDeValidacao
	require.ErrorAs(t, ConferirNovaPrevisao(PedidoImprimindo, diaDe(2026, 11, 27), hoje, ""), &v)
	assert.Contains(t, v.Campos, "data")
	require.ErrorIs(t, ConferirNovaPrevisao(PedidoEnviado, hoje, hoje, ""), ErrTransicaoInvalida)
}
