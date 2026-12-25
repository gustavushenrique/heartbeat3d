package domain

import (
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// RN-090: o lote junta cores, acabamento e material; sai na ordem do primeiro item, e as peças somam
// as quantidades.
func TestAgruparEmLotes(t *testing.T) {
	item := func(paleta, acabamento, material string, quantidade int32) ItemParaProduzir {
		return ItemParaProduzir{ItemID: uuid.New(), Paleta: paleta, Material: strings.ToLower(material), Quantidade: quantidade,
			Detalhe: DetalheDoItem{Acabamento: acabamento, MaterialNome: material}}
	}
	placa := ItemParaProduzir{ItemID: uuid.New(), Tipo: "PLACA_MONTADA", Material: "pla", Quantidade: 1,
		NomesDasCores: [3]string{"Branco", "Verde", ""},
		Detalhe: DetalheDoItem{Acabamento: "Fosco", Placa: &PlacaEscolhida{
			Material: "pla", Acabamento: "fosco", CorBase: "branco", CorTexto: "verde", CorDestaque: "azul",
		}}}
	itens := []ItemParaProduzir{
		item("Deep Blue", "Texturizada", "PLA", 2),
		item("Dark Mode", "Texturizada", "PLA", 1),
		item("Deep Blue", "Texturizada", "PETG", 1),
		item("Deep Blue", "Texturizada", "PLA", 1),
		placa,
	}
	lotes := AgruparEmLotes(itens)
	require.Len(t, lotes, 4)
	assert.Equal(t, "Deep Blue", lotes[0].Cores.Rotulo())
	assert.Equal(t, "PLA", lotes[0].Material)
	assert.Len(t, lotes[0].Itens, 2)
	assert.Equal(t, 3, lotes[0].Pecas, "quantidade 2 + 1")
	assert.Equal(t, "Dark Mode", lotes[1].Cores.Rotulo())
	assert.Equal(t, "PETG", lotes[2].Material, "PLA e PETG não saem juntos")
	assert.Equal(t, "Branco/Verde/azul", lotes[3].Cores.Rotulo(), "sem o nome no catálogo, fica o slug")
	assert.Equal(t, "Fosco", lotes[3].Acabamento)
	assert.Equal(t, "PLA", lotes[3].Material)
	assert.Empty(t, AgruparEmLotes(nil))
}

// RN-091: prazo base mais as peças divididas pela capacidade, arredondado para cima.
func TestPrazoAtual(t *testing.T) {
	c := ConfiguracaoDeProducao{PecasPorDia: 6, PrazoBaseDias: 3}
	assert.Equal(t, 3, c.PrazoAtual(0))
	assert.Equal(t, 4, c.PrazoAtual(1))
	assert.Equal(t, 4, c.PrazoAtual(6))
	assert.Equal(t, 5, c.PrazoAtual(7))
}

func TestConferirConfiguracaoDeProducao(t *testing.T) {
	require.NoError(t, ConferirConfiguracaoDeProducao(ConfiguracaoDeProducao{PecasPorDia: 6, PrazoBaseDias: 3}))
	var v *ErroDeValidacao
	require.ErrorAs(t, ConferirConfiguracaoDeProducao(ConfiguracaoDeProducao{PecasPorDia: 0, PrazoBaseDias: 61}), &v)
	assert.Contains(t, v.Campos, "pecas_por_dia")
	assert.Contains(t, v.Campos, "prazo_base_dias")
}

// RN-092: a fila mostra o tipo da peça, nunca o título, que pode trazer o texto do cliente.
func TestPecaNaFila(t *testing.T) {
	assert.Equal(t, "Placa de porta", ItemParaProduzir{TipoRotulo: "Placa de porta", Titulo: "Casa da Ana"}.Peca())
	assert.Equal(t, "Kit", ItemParaProduzir{Tipo: "KIT"}.Peca())
	assert.Equal(t, "Placa montada", ItemParaProduzir{Tipo: "PLACA_MONTADA"}.Peca())
	assert.Equal(t, "Cor padrão", CoresDoLote{}.Rotulo())
}

// RN-179: o pedido fica pronto quando todas as peças saíram da impressora.
func TestPecasPorImprimir(t *testing.T) {
	agora := time.Now()
	p := Pedido{Itens: []ItemDoPedido{{Quantidade: 2, ImpressoEm: &agora}, {Quantidade: 3}}}
	assert.Equal(t, 3, p.PecasPorImprimir())
	assert.False(t, p.TudoImpresso())
	p.Itens[1].ImpressoEm = &agora
	assert.True(t, p.TudoImpresso())
	assert.True(t, Pedido{Status: PedidoNaFila}.AceitaMarcarImpressao())
	assert.False(t, Pedido{Status: PedidoPago}.AceitaMarcarImpressao())
	assert.False(t, Pedido{Status: PedidoAguardandoPostagem}.AceitaMarcarImpressao())
}
