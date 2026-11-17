package domain

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// RN-048: o slug sai do nome, sem acento, em minúsculas e com hífen.
func TestGerarSlug(t *testing.T) {
	casos := map[string]string{
		"Azul-marinho":              "azul-marinho",
		"Efeito fibra de carbono":   "efeito-fibra-de-carbono",
		"  Círculo  ":               "circulo",
		"Vermelho & Branco!":        "vermelho-branco",
		"Ação 2.0":                  "acao-2-0",
		"Build Passing":             "build-passing",
		"Na minha máquina funciona": "na-minha-maquina-funciona",
	}
	for nome, esperado := range casos {
		assert.Equal(t, esperado, GerarSlug(nome), nome)
		assert.True(t, SlugValido(GerarSlug(nome)), nome)
	}
	assert.Empty(t, GerarSlug("!!!"), "nome sem letra nem número não gera slug")
	assert.LessOrEqual(t, len(GerarSlug(longo(200))), 80, "o slug respeita o limite do CHECK")
}

func longo(n int) string {
	b := make([]byte, n)
	for i := range b {
		b[i] = 'a'
	}
	return string(b)
}

func campos(t *testing.T, err error) map[string]string {
	t.Helper()
	var v *ErroDeValidacao
	require.True(t, errors.As(err, &v), "esperava erro de validação, veio %v", err)
	return v.Campos
}

// RN-040: nome, hex no formato #rrggbb e pelo menos um material.
func TestValidarCor(t *testing.T) {
	assert.NoError(t, ValidarCor(DadosDaCor{Nome: "Laranja", Hex: "#f28c28", Materiais: []string{"pla"}}))
	c := campos(t, ValidarCor(DadosDaCor{Nome: " ", Hex: "#F28C28", Materiais: nil}))
	assert.Contains(t, c, "nome")
	assert.Contains(t, c, "hex", "o hex vai em minúsculas, como o CHECK do banco")
	assert.Contains(t, c, "materiais")
}

func TestValidarFormatoEAcabamento(t *testing.T) {
	assert.NoError(t, ValidarFormato(DadosDoFormato{Nome: "Oval", LarguraMm: 200, AlturaMm: 120, MaxLinhas: 3, MaxCaracteresLinha: 18, AcrescimoCentavos: -500}))
	c := campos(t, ValidarFormato(DadosDoFormato{Nome: "Oval", LarguraMm: 5, AlturaMm: 400, MaxLinhas: 0, MaxCaracteresLinha: 50, AcrescimoCentavos: 200_000}))
	for _, campo := range []string{"largura_mm", "altura_mm", "max_linhas", "max_caracteres_linha", "acrescimo_centavos"} {
		assert.Contains(t, c, campo)
	}
	c = campos(t, ValidarAcabamento(DadosDoAcabamento{Nome: "Lisa", Dica: "", AcrescimoCentavos: -1}))
	assert.Contains(t, c, "dica")
	assert.Contains(t, c, "acrescimo_centavos", "acabamento não tem acréscimo negativo")
}

// RN-049 e RN-042: as quatro cores, e texto diferente da base.
func TestValidarPaleta(t *testing.T) {
	assert.NoError(t, ValidarPaleta(DadosDaPaleta{Nome: "Rubi", CorBase: "vermelho", CorTexto: "branco", CorDestaque: "preto", CorRealce: "branco"}))
	c := campos(t, ValidarPaleta(DadosDaPaleta{Nome: "Rubi", CorBase: "branco", CorTexto: "branco", CorDestaque: "", CorRealce: "preto"}))
	assert.Contains(t, c, "cor_texto")
	assert.Contains(t, c, "cor_destaque")
}

func TestValidarMontador(t *testing.T) {
	ok := DadosDoMontador{
		PrecoBaseCentavos: 7990, DiasProducao: 5, FrasePropriaMaxLinhas: 2, FrasePropriaMaxCaracteres: 20,
		Padroes:   PadroesDoMontador{CorBase: "marinho", CorTexto: "branco"},
		Materiais: []MaterialDoMontadorEdicao{{Material: "pla", Rotulo: "PLA", Dica: "Interno", AcrescimoCentavos: 0}},
		Frases:    []FraseDaEdicao{{Grupo: "porta", Linhas: []string{"Home sweet", "localhost"}}},
	}
	assert.NoError(t, ValidarMontador(ok))

	ruim := ok
	ruim.Padroes.CorTexto = "marinho"
	ruim.Materiais = append(ok.Materiais, ok.Materiais[0])
	ruim.Frases = []FraseDaEdicao{{Grupo: "porta", Linhas: nil}}
	c := campos(t, ValidarMontador(ruim))
	assert.Contains(t, c, "padroes.cor_texto")
	assert.Contains(t, c, "materiais[1].material")
	assert.Contains(t, c, "frases[0].linhas")
}

// RN-141: a trilha leva só o que mudou, com o antes e o depois.
func TestDiferencas(t *testing.T) {
	antes := map[string]any{"nome": "Preto", "hex": "#151515", "disponivel": true, "materiais": []string{"pla", "petg"}}
	depois := map[string]any{"nome": "Preto", "hex": "#101010", "disponivel": false, "materiais": []string{"pla", "petg"}}
	assert.Equal(t, map[string]Alteracao{
		"hex":        {De: "#151515", Para: "#101010"},
		"disponivel": {De: true, Para: false},
	}, Diferencas(antes, depois))
	assert.Empty(t, Diferencas(antes, antes))
}
