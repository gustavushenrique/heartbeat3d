package domain

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// RN-077: só as transições da tabela; depois de IMPRIMINDO não há cancelamento.
func TestTransicoesDoPedido(t *testing.T) {
	assert.True(t, PodeMudar(PedidoAguardandoPagamento, PedidoPago))
	assert.True(t, PodeMudar(PedidoImprimindo, PedidoAguardandoRetirada))
	assert.False(t, PodeMudar(PedidoImprimindo, PedidoCancelado))
	assert.False(t, PodeMudar(PedidoImprimindo, PedidoEnviado), "a etiqueta vem antes (RN-162)")
	assert.False(t, PodeMudar(PedidoEntregue, PedidoPago))
}

// RN-075: o texto corrige até a impressão começar.
func TestTextoCorrigivel(t *testing.T) {
	for _, s := range []StatusPedido{PedidoAguardandoPagamento, PedidoPago, PedidoNaFila} {
		assert.True(t, TextoCorrigivel(s), s)
	}
	for _, s := range []StatusPedido{PedidoImprimindo, PedidoEnviado, PedidoCancelado} {
		assert.False(t, TextoCorrigivel(s), s)
	}
}

// RN-159: o grátis é recalculado sobre o subtotal do pedido, só na entrega mais barata.
func TestFreteDoPedido(t *testing.T) {
	cotacao := Cotacao{CEP: "38400000", Opcoes: MontarOpcoes([]OpcaoDeFrete{entrega("me-2", 3890), entrega("me-1", 2290)}, 0)}

	pac, err := FreteDoPedido(cotacao, "me-1", 29999)
	require.NoError(t, err)
	assert.Equal(t, int64(2290), pac.ValorCentavos)
	pac, _ = FreteDoPedido(cotacao, "me-1", 30000)
	assert.True(t, pac.Gratis)
	assert.Zero(t, pac.ValorCentavos)
	sedex, _ := FreteDoPedido(cotacao, "me-2", 50000)
	assert.Equal(t, int64(3890), sedex.ValorCentavos, "só a mais barata sai grátis")
	retirada, _ := FreteDoPedido(cotacao, IDRetirada, 0)
	assert.Zero(t, retirada.ValorCentavos)

	_, err = FreteDoPedido(cotacao, "me-9", 0)
	var validacao *ErroDeValidacao
	assert.ErrorAs(t, err, &validacao)
}

// RN-071: um item fora de venda recusa o pedido inteiro, apontando cada item.
func TestItensDoPedidoRecusaItemIndisponivel(t *testing.T) {
	itens := []ItemPedido{{Tipo: ItemKit, Quantidade: 1}, {Tipo: ItemKit, Quantidade: 1}}
	calculados := []ItemCalculado{
		{Tipo: ItemKit, Quantidade: 1, PrecoUnitarioCentavos: 100},
		{Tipo: ItemKit, Quantidade: 1, Problema: &ProblemaDoItem{Erro: ErrItemIndisponivel, Campo: "paleta", Mensagem: "Paleta fora"}},
	}
	_, err := ItensDoPedido(itens, calculados)
	var recusa *ErroItensRecusados
	require.ErrorAs(t, err, &recusa)
	assert.ErrorIs(t, err, ErrItemIndisponivel)
	assert.Equal(t, map[string]string{"itens[1].paleta": "Paleta fora"}, recusa.Campos)
}

// RN-165: a conferência só é pedida quando há texto do cliente.
func TestConferenciaDoTexto(t *testing.T) {
	base := NovoPedido{
		Cliente:        DadosDoCliente{Nome: "Ana Souza", Email: "ana@exemplo.com", CPF: "52998224725", Telefone: "34991234567"},
		FormaPagamento: PagamentoPix,
		Itens:          []ItemPedido{{Tipo: ItemProduto, Quantidade: 1}},
	}
	assert.NoError(t, ConferirNovoPedido(base))
	base.Itens[0].TextoPersonalizado = "ana"
	assert.Error(t, ConferirNovoPedido(base))
	base.TextoConferido = true
	assert.NoError(t, ConferirNovoPedido(base))

	frasePropria := base
	frasePropria.TextoConferido = false
	frasePropria.Itens = []ItemPedido{{Tipo: ItemPlacaMontada, Placa: &PlacaEscolhida{Linhas: []string{"Oi"}}, Quantidade: 1}}
	assert.Error(t, ConferirNovoPedido(frasePropria), "frase própria também pede a conferência")
}

// RN-075: a correção da frase própria segue o limite gravado na compra.
func TestCorrigirTextoDaPlaca(t *testing.T) {
	item := ItemDoPedido{Tipo: ItemPlacaMontada, Detalhe: DetalheDoItem{RegraDoTexto: &RegraDoTexto{Obrigatorio: true, MaxLinhas: 2, MaxCaracteres: 10}}}
	texto, err := CorrigirTexto(PedidoNaFila, item, " Home \nlocalhost\n")
	require.NoError(t, err)
	assert.Equal(t, "Home\nlocalhost", texto)
	_, err = CorrigirTexto(PedidoNaFila, item, "um\ndois\ntres")
	assert.Error(t, err)
	_, err = CorrigirTexto(PedidoImprimindo, item, "Oi")
	assert.ErrorIs(t, err, ErrTextoTravado)
}
