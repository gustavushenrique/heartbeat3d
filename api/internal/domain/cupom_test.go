package domain

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var hoje = time.Date(2026, 11, 21, 0, 0, 0, 0, time.UTC)

func item(tipo string, preco int64, quantidade int32, categorias ...string) ItemCalculado {
	return ItemCalculado{Tipo: tipo, PrecoUnitarioCentavos: preco, Quantidade: quantidade, ProdutoID: uuid.New(), Categorias: categorias}
}

func cupomDe(tipo string) Cupom {
	return Cupom{ID: uuid.New(), Codigo: "TESTE", Tipo: tipo, Aplicacao: CupomPorCodigo, Escopo: EscopoPedido, ValidoDe: hoje.AddDate(0, 0, -1), Ativo: true}
}

var conhecido = ClienteDoCupom{Conhecido: true, PrimeiraCompra: true}

// RN-067: percentual por item, para baixo, e o teto repartido sem deixar centavo para trás.
func TestCupomPercentual(t *testing.T) {
	c := cupomDe(CupomPercentual)
	c.PercentualCentesimos = 1500
	itens := []ItemCalculado{item(ItemProduto, 9990, 1), item(ItemProduto, 3333, 1)}
	d, err := AvaliarCupom(c, itens, nil, conhecido, UsosDoCupom{}, hoje)
	require.NoError(t, err)
	assert.Equal(t, []int64{1498, 499}, d.PorItem, "15% de 99,90 e de 33,33, para baixo")

	c.DescontoMaximoCentavos = 1000
	d, _ = AvaliarCupom(c, itens, nil, conhecido, UsosDoCupom{}, hoje)
	assert.Equal(t, int64(1000), d.TotalCentavos(), "o teto vale para o total")
}

func TestCupomValorFixoNaoPassaDoSubtotal(t *testing.T) {
	c := cupomDe(CupomValorFixo)
	c.ValorCentavos = 1000
	d, _ := AvaliarCupom(c, []ItemCalculado{item(ItemProduto, 3000, 1), item(ItemProduto, 1000, 1)}, nil, conhecido, UsosDoCupom{}, hoje)
	assert.Equal(t, []int64{750, 250}, d.PorItem, "na proporção do preço")

	c.ValorCentavos = 5000
	d, _ = AvaliarCupom(c, []ItemCalculado{item(ItemProduto, 1000, 1)}, nil, conhecido, UsosDoCupom{}, hoje)
	assert.Equal(t, int64(1000), d.TotalCentavos(), "nenhum item fica negativo")
}

// RN-060: o cupom de frete grátis vale o frete que ele zera.
func TestCupomDeFreteGratis(t *testing.T) {
	frete := int64(2290)
	d, err := AvaliarCupom(cupomDe(CupomFreteGratis), []ItemCalculado{item(ItemProduto, 1000, 1)}, &frete, conhecido, UsosDoCupom{}, hoje)
	require.NoError(t, err)
	assert.True(t, d.FreteGratis)
	assert.Equal(t, int64(2290), d.TotalCentavos())
}

// RN-061 e RN-068: escopo por produto, por categoria (com as subcategorias), kit e placa.
func TestEscopoDoCupom(t *testing.T) {
	porta := item(ItemProduto, 1000, 1, "decoracao", "decoracao/porta")
	mesa := item(ItemProduto, 1000, 1, "decoracao", "decoracao/mesa")
	chaveiro := item(ItemProduto, 1000, 1, "chaveiros")
	kit := ItemCalculado{Tipo: ItemKit, PrecoUnitarioCentavos: 1000, Quantidade: 1}
	placa := ItemCalculado{Tipo: ItemPlacaMontada, PrecoUnitarioCentavos: 1000, Quantidade: 1}

	raiz := Cupom{Escopo: EscopoCategorias, Categorias: []string{"decoracao"}}
	assert.True(t, raiz.Alcanca(porta), "a raiz inclui as subcategorias")
	assert.True(t, raiz.Alcanca(mesa))
	assert.False(t, raiz.Alcanca(chaveiro))
	sub := Cupom{Escopo: EscopoCategorias, Categorias: []string{"decoracao/porta"}}
	assert.True(t, sub.Alcanca(porta))
	assert.False(t, sub.Alcanca(mesa))

	pedido := Cupom{Escopo: EscopoPedido}
	assert.True(t, pedido.Alcanca(placa), "a placa montada entra no cupom do pedido todo")
	assert.False(t, raiz.Alcanca(placa), "e só nele")
	assert.False(t, pedido.Alcanca(kit), "kit não aceita cupom por padrão")
	pedido.AceitaKit = true
	assert.True(t, pedido.Alcanca(kit))

	produto := Cupom{Escopo: EscopoProdutos, ProdutoIDs: []uuid.UUID{chaveiro.ProdutoID}}
	assert.True(t, produto.Alcanca(chaveiro))
	assert.False(t, produto.Alcanca(porta))
}

func TestConferenciasDoCupom(t *testing.T) {
	itens := []ItemCalculado{item(ItemProduto, 5000, 1)}
	c := cupomDe(CupomValorFixo)
	c.ValorCentavos = 500

	inativo := c
	inativo.Ativo = false
	_, err := AvaliarCupom(inativo, itens, nil, conhecido, UsosDoCupom{}, hoje)
	assert.ErrorIs(t, err, ErrCupomInvalido)

	vencido := c
	ontem := hoje.AddDate(0, 0, -1)
	vencido.ValidoAte = &ontem
	_, err = AvaliarCupom(vencido, itens, nil, conhecido, UsosDoCupom{}, hoje)
	assert.ErrorIs(t, err, ErrCupomExpirado)
	vencido.ValidoAte = &hoje
	_, err = AvaliarCupom(vencido, itens, nil, conhecido, UsosDoCupom{}, hoje)
	assert.NoError(t, err, "o último dia vale inteiro")

	minimo := c
	minimo.ValorMinimoCentavos = 8000
	_, err = AvaliarCupom(minimo, itens, nil, conhecido, UsosDoCupom{}, hoje)
	var falta *ErroCupomValorMinimo
	require.ErrorAs(t, err, &falta)
	assert.Equal(t, int64(3000), falta.FaltaCentavos)

	esgotado := c
	esgotado.LimiteUsosTotal = 200
	_, err = AvaliarCupom(esgotado, itens, nil, conhecido, UsosDoCupom{Total: 200}, hoje)
	assert.ErrorIs(t, err, ErrCupomEsgotado, "a 201ª pessoa não entra")

	porCliente := c
	porCliente.LimiteUsosCliente = 1
	_, err = AvaliarCupom(porCliente, itens, nil, conhecido, UsosDoCupom{DoCliente: 1}, hoje)
	assert.ErrorIs(t, err, ErrCupomLimiteDoCliente)
	_, err = AvaliarCupom(porCliente, itens, nil, ClienteDoCupom{}, UsosDoCupom{}, hoje)
	assert.ErrorIs(t, err, ErrCupomPedeCPF, "sem saber quem compra, não dá para conferir")

	primeira := c
	primeira.SoPrimeiraCompra = true
	_, err = AvaliarCupom(primeira, itens, nil, ClienteDoCupom{Conhecido: true}, UsosDoCupom{}, hoje)
	assert.ErrorIs(t, err, ErrCupomPrimeiraCompra)
}

// RN-066: vale o maior; no empate, o digitado; o digitado menor volta como superado.
func TestEscolherCupom(t *testing.T) {
	itens := []ItemCalculado{item(ItemProduto, 10000, 1)}
	digitado := cupomDe(CupomValorFixo)
	digitado.Codigo, digitado.ValorCentavos = "DEZ", 1000
	automatico := cupomDe(CupomPercentual)
	automatico.Codigo, automatico.PercentualCentesimos, automatico.Aplicacao, automatico.SoPrimeiraCompra = "PRIMEIRA", 1500, CupomAutomatico, true

	aplicado, recusa := EscolherCupom([]CandidatoACupom{{Cupom: digitado, Digitado: true}, {Cupom: automatico}}, itens, nil, conhecido, hoje)
	require.NotNil(t, aplicado)
	assert.Equal(t, "PRIMEIRA", aplicado.Cupom.Codigo)
	require.NotNil(t, recusa)
	assert.ErrorIs(t, recusa.Erro, ErrCupomSuperado)

	automatico.PercentualCentesimos = 1000
	aplicado, recusa = EscolherCupom([]CandidatoACupom{{Cupom: digitado, Digitado: true}, {Cupom: automatico}}, itens, nil, conhecido, hoje)
	assert.Equal(t, "DEZ", aplicado.Cupom.Codigo, "no empate, o que a pessoa digitou")
	assert.Nil(t, recusa)
}

func TestConferirCupom(t *testing.T) {
	c := Cupom{Codigo: "NATAL15", Descricao: "Natal", Tipo: CupomPercentual, PercentualCentesimos: 1500, Aplicacao: CupomPorCodigo, Escopo: EscopoPedido, ValidoDe: hoje}
	assert.NoError(t, ConferirCupom(c))

	ruim := c
	ruim.Codigo, ruim.Aplicacao, ruim.Escopo = "NA TAL", CupomAutomatico, EscopoProdutos
	ruim.DestacarNoProduto = true
	err := ConferirCupom(ruim)
	var validacao *ErroDeValidacao
	require.ErrorAs(t, err, &validacao)
	for _, campo := range []string{"codigo", "aplicacao", "produto_ids", "destacar_no_produto", "texto_destaque"} {
		assert.Contains(t, validacao.Campos, campo)
	}
}
