package domain

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func entrega(id string, valor int64) OpcaoDeFrete {
	prazo := int32(5)
	return OpcaoDeFrete{ID: id, Nome: id, PrazoDias: &prazo, ValorCentavos: valor}
}

// RN-159 e RN-161: entregas da mais barata para a mais cara, retirada no fim, e o grátis só na
// mais barata, a partir de R$ 300,00.
func TestMontarOpcoes(t *testing.T) {
	entregas := []OpcaoDeFrete{entrega("sedex", 3890), entrega("pac", 2290)}

	abaixo := MontarOpcoes(entregas, FreteGratisAPartirDeCentavos-1)
	require.Len(t, abaixo, 3)
	assert.Equal(t, []string{"pac", "sedex", IDRetirada}, []string{abaixo[0].ID, abaixo[1].ID, abaixo[2].ID})
	assert.False(t, abaixo[0].Gratis)
	assert.Equal(t, int64(2290), abaixo[0].ValorCentavos)
	assert.Equal(t, ServicoEntrega, abaixo[0].Servico)
	assert.Equal(t, ServicoRetirada, abaixo[2].Servico)
	assert.Nil(t, abaixo[2].PrazoDias)

	acima := MontarOpcoes(entregas, FreteGratisAPartirDeCentavos)
	assert.True(t, acima[0].Gratis, "R$ 300,00 exatos já dão frete grátis")
	assert.Equal(t, int64(0), acima[0].ValorCentavos)
	assert.Equal(t, int64(2290), acima[0].ValorOriginalCentavos)
	assert.False(t, acima[1].Gratis)
	assert.Equal(t, int64(3890), acima[1].ValorCentavos)
	assert.False(t, acima[2].Gratis, "a retirada já é gratuita, sem a marca")

	assert.Equal(t, int64(3890), entregas[0].ValorCentavos, "a lista recebida não muda")
	assert.Equal(t, []string{IDRetirada}, []string{MontarOpcoes(nil, 50000)[0].ID})
}

func TestCotacaoVenceEmTrintaMinutos(t *testing.T) {
	agora := time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)
	c := Cotacao{ExpiraEm: agora.Add(ValidadeDaCotacao), Opcoes: []OpcaoDeFrete{Retirada()}}
	assert.False(t, c.Vencida(agora.Add(29*time.Minute)))
	assert.True(t, c.Vencida(agora.Add(30*time.Minute)))
	_, achou := c.Opcao(IDRetirada)
	assert.True(t, achou)
	_, achou = c.Opcao("me-9")
	assert.False(t, achou)
}

// RN-160: a assinatura não depende da ordem dos itens nem dos espaços do texto, e muda com
// qualquer coisa que mude o frete.
func TestHashDosItens(t *testing.T) {
	opcao := uuid.MustParse("019a0000-0000-7000-8000-000000000001")
	a := ItemPedido{Tipo: ItemProduto, OpcaoID: opcao, Material: "pla", Paleta: "deep", Quantidade: 1, TextoPersonalizado: " Ana "}
	b := ItemPedido{Tipo: ItemPlacaMontada, Placa: &PlacaEscolhida{Formato: "retangular", Linhas: []string{"Oi", ""}}, Quantidade: 2}

	base := HashDosItens([]ItemPedido{a, b})
	assert.Len(t, base, 64)
	a2 := a
	a2.TextoPersonalizado = "Ana"
	assert.Equal(t, base, HashDosItens([]ItemPedido{b, a2}))

	maisUm := a
	maisUm.Quantidade = 2
	assert.NotEqual(t, base, HashDosItens([]ItemPedido{maisUm, b}))
	outroFormato := b
	outroFormato.Placa = &PlacaEscolhida{Formato: "quadrado", Linhas: []string{"Oi"}}
	assert.NotEqual(t, base, HashDosItens([]ItemPedido{a, outroFormato}))
}

func TestConferirTextoPersonalizado(t *testing.T) {
	ativa := Personalizacao{Ativa: true, MaxCaracteres: 8}
	assert.Empty(t, ConferirTextoPersonalizado("  ana  ", ativa, 8))
	assert.Empty(t, ConferirTextoPersonalizado("", ativa, 8), "opcional e vazio passa")
	assert.NotEmpty(t, ConferirTextoPersonalizado("", Personalizacao{Ativa: true, Obrigatoria: true}, 8))
	assert.NotEmpty(t, ConferirTextoPersonalizado("nove char", ativa, 8))
	assert.Empty(t, ConferirTextoPersonalizado("ação", ativa, 4), "o limite conta letras, não bytes")
	assert.NotEmpty(t, ConferirTextoPersonalizado("ana 🚀", ativa, 8), "RN-044: sem emoji")
	assert.NotEmpty(t, ConferirTextoPersonalizado("ana", Personalizacao{}, 8), "produto sem personalização não aceita texto")
	restrito := Personalizacao{Ativa: true, Padrao: `^[a-z0-9._-]+$`}
	assert.Empty(t, ConferirTextoPersonalizado("ana.dev", restrito, 20))
	assert.NotEmpty(t, ConferirTextoPersonalizado("Ana Dev", restrito, 20))
}

func TestConferirFrasePropria(t *testing.T) {
	assert.Empty(t, ConferirFrasePropria([]string{" Home  sweet ", "localhost", ""}, 2, 12))
	assert.NotEmpty(t, ConferirFrasePropria([]string{"", ""}, 2, 12))
	assert.NotEmpty(t, ConferirFrasePropria([]string{"a", "b", "c"}, 2, 12))
	assert.NotEmpty(t, ConferirFrasePropria([]string{"uma linha comprida"}, 2, 12))
}

func TestContraste(t *testing.T) {
	c, ok := Contraste("#000000", "#FFFFFF")
	require.True(t, ok)
	assert.InDelta(t, 21, c, 0.01)
	_, ok = Contraste("preto", "#FFFFFF")
	assert.False(t, ok)
}
