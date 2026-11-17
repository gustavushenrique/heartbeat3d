package domain

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

func coresDeTeste() map[string]Cor {
	ambos := []string{"pla", "petg"}
	return map[string]Cor{
		"preto":    {Slug: "preto", Disponivel: true, Materiais: ambos},
		"branco":   {Slug: "branco", Disponivel: true, Materiais: ambos},
		"verde":    {Slug: "verde", Disponivel: true, Materiais: ambos},
		"marinho":  {Slug: "marinho", Disponivel: true, Materiais: []string{"pla"}},
		"vermelho": {Slug: "vermelho", Disponivel: false, Materiais: ambos},
	}
}

var (
	dark  = Paleta{Slug: "dark", CorBase: "preto", CorTexto: "branco", CorDestaque: "verde", CorRealce: "verde", PermitidaEmPorta: true}
	deep  = Paleta{Slug: "deep", CorBase: "marinho", CorTexto: "branco", CorDestaque: "verde", CorRealce: "branco", PermitidaEmPorta: true}
	build = Paleta{Slug: "build", CorBase: "verde", CorTexto: "branco", CorDestaque: "preto", CorRealce: "branco", PermitidaEmPorta: false}
	rubi  = Paleta{Slug: "rubi", CorBase: "vermelho", CorTexto: "branco", CorDestaque: "preto", CorRealce: "branco", PermitidaEmPorta: true}
)

// RN-038 e RN-040: a paleta só é oferecida no material em que as quatro cores existem e
// estão disponíveis.
func TestPaletaDisponivelEm(t *testing.T) {
	cores := coresDeTeste()
	materiais := []string{"pla", "petg"}

	assert.Equal(t, []string{"pla", "petg"}, dark.DisponivelEm(materiais, cores))
	assert.Equal(t, []string{"pla"}, deep.DisponivelEm(materiais, cores), "o marinho não existe em PETG")
	assert.Empty(t, rubi.DisponivelEm(materiais, cores), "o vermelho está sem estoque")

	semCor := Paleta{CorBase: "inexistente", CorTexto: "branco", CorDestaque: "verde", CorRealce: "verde"}
	assert.Empty(t, semCor.DisponivelEm(materiais, cores))
}

// RN-038: em placa de porta, Build Passing sai; a paleta sem material nenhum também sai.
func TestPaletasOferecidas(t *testing.T) {
	cores := coresDeTeste()
	paletas := map[string]Paleta{"dark": dark, "deep": deep, "build": build, "rubi": rubi}

	porta := PaletasOferecidas([]string{"dark", "deep", "build", "rubi"}, true, []string{"pla", "petg"}, paletas, cores)
	assert.Equal(t, []PaletaOferecida{{Slug: "dark", Materiais: []string{"pla", "petg"}}, {Slug: "deep", Materiais: []string{"pla"}}}, porta)

	mesa := PaletasOferecidas([]string{"build"}, false, []string{"petg"}, paletas, cores)
	assert.Equal(t, []PaletaOferecida{{Slug: "build", Materiais: []string{"petg"}}}, mesa)

	assert.Empty(t, PaletasOferecidas([]string{"desconhecida"}, false, []string{"pla"}, paletas, cores))
}

// RN-054: a opção mais barata mais o menor acréscimo de material.
func TestPrecoAPartirDe(t *testing.T) {
	opcoes := []OpcaoDoProduto{{PrecoCentavos: 9990}, {PrecoCentavos: 7990}}
	plaEPetg := []MaterialDoProduto{{Slug: "petg", AcrescimoCentavos: 1000}, {Slug: "pla", AcrescimoCentavos: 0}}
	soPetg := []MaterialDoProduto{{Slug: "petg", AcrescimoCentavos: 800}}

	assert.EqualValues(t, 7990, PrecoAPartirDe(opcoes, plaEPetg))
	assert.EqualValues(t, 8790, PrecoAPartirDe(opcoes, soPetg), "só PETG: o acréscimo entra no a partir de")
	assert.Zero(t, PrecoAPartirDe(nil, plaEPetg))
	assert.Zero(t, PrecoAPartirDe(opcoes, nil))
}

func itemVendavel(preco int64, quantidade int32) ItemDoKit {
	return ItemDoKit{
		ProdutoID: uuid.New(), OpcaoPrecoCentavos: preco, Quantidade: quantidade, MaterialPadrao: "pla",
		ProdutoExiste: true, ProdutoStatus: StatusAtivo, ProdutoVisivel: true,
		ProdutoDisponibilidade: DisponibilidadeDisponivel, OpcaoAtiva: true,
	}
}

// RN-050 e RN-051: de 2 a 6 itens, todos à venda.
func TestKitVendavel(t *testing.T) {
	assert.True(t, KitVendavel([]ItemDoKit{itemVendavel(100, 1), itemVendavel(200, 1)}))
	assert.False(t, KitVendavel([]ItemDoKit{itemVendavel(100, 1)}), "um item só não é kit")

	seteItens := make([]ItemDoKit, 7)
	for i := range seteItens {
		seteItens[i] = itemVendavel(100, 1)
	}
	assert.False(t, KitVendavel(seteItens))

	casos := map[string]func(*ItemDoKit){
		"produto inativo":  func(i *ItemDoKit) { i.ProdutoStatus = StatusInativo },
		"produto oculto":   func(i *ItemDoKit) { i.ProdutoVisivel = false },
		"produto em breve": func(i *ItemDoKit) { i.ProdutoDisponibilidade = DisponibilidadeEmBreve },
		"produto excluído": func(i *ItemDoKit) { i.ProdutoExiste = false },
		"opção desativada": func(i *ItemDoKit) { i.OpcaoAtiva = false },
	}
	for nome, estragar := range casos {
		ruim := itemVendavel(200, 1)
		estragar(&ruim)
		assert.False(t, KitVendavel([]ItemDoKit{itemVendavel(100, 1), ruim}), nome)
	}
}

// RN-050: a soma avulsa usa o material mais barato de cada peça, e a economia nunca é
// negativa.
func TestPrecoAvulsoEEconomiaDoKit(t *testing.T) {
	petg := itemVendavel(1990, 2)
	petg.MenorAcrescimoCentavos = 800
	itens := []ItemDoKit{itemVendavel(5990, 1), petg}

	assert.EqualValues(t, 5990+2*(1990+800), PrecoAvulsoDoKit(itens))
	assert.EqualValues(t, 1000, EconomiaDoKit(10570, 11570))
	assert.Zero(t, EconomiaDoKit(12000, 11570))
}

// RN-038: a paleta do kit precisa servir em todas as peças, e uma placa de porta tira a
// Build Passing do kit inteiro.
func TestPaletasDoKit(t *testing.T) {
	cores := coresDeTeste()
	paletas := map[string]Paleta{"dark": dark, "deep": deep, "build": build}
	placaDePorta := itemVendavel(9990, 1)
	placaDePorta.ProdutoEhPorta = true
	emPetg := itemVendavel(1990, 1)
	emPetg.MaterialPadrao = "petg"

	assert.Equal(t, []string{"dark", "deep", "build"}, PaletasDoKit([]string{"dark", "deep", "build"}, []ItemDoKit{itemVendavel(1, 1)}, paletas, cores))
	assert.Equal(t, []string{"dark", "deep"}, PaletasDoKit([]string{"dark", "deep", "build"}, []ItemDoKit{placaDePorta}, paletas, cores))
	assert.Equal(t, []string{"dark"}, PaletasDoKit([]string{"dark", "deep"}, []ItemDoKit{itemVendavel(1, 1), emPetg}, paletas, cores), "o marinho não existe em PETG")
}

// RN-040 a RN-043: o montador nunca abre com uma escolha indisponível nem com texto igual à
// base.
func TestAjustarPadroes(t *testing.T) {
	cores := []Cor{
		{Slug: "marinho", Disponivel: true, Materiais: []string{"pla"}},
		{Slug: "branco", Disponivel: true, Materiais: []string{"pla", "petg"}},
		{Slug: "verde", Disponivel: true, Materiais: []string{"pla", "petg"}},
	}
	configurado := PadroesDoMontador{Formato: "retangular", Acabamento: "texturizada", Material: "pla",
		CorBase: "marinho", CorTexto: "branco", CorDestaque: "verde", Frase: "localhost"}
	tudo := OpcoesDoMontador{
		Formatos: []string{"retangular", "quadrado"}, Acabamentos: []string{"lisa", "texturizada"},
		Materiais: []string{"pla", "petg"}, Frases: []string{"http-200", "localhost"}, Cores: cores,
	}
	assert.Equal(t, configurado, AjustarPadroes(configurado, tudo), "tudo disponível: nada muda")

	semRetangular := tudo
	semRetangular.Formatos = []string{"quadrado", "circulo"}
	semRetangular.Frases = []string{"http-200"}
	p := AjustarPadroes(configurado, semRetangular)
	assert.Equal(t, "quadrado", p.Formato)
	assert.Equal(t, "http-200", p.Frase)

	// Em PETG não há marinho: a base vira a primeira cor do material, e o texto, que seria
	// igual a ela, passa para a seguinte.
	emPetg := configurado
	emPetg.Material = "petg"
	p = AjustarPadroes(emPetg, tudo)
	assert.Equal(t, "branco", p.CorBase)
	assert.Equal(t, "verde", p.CorTexto)
	assert.NotEqual(t, p.CorBase, p.CorTexto)
}

func TestNormalizarBusca(t *testing.T) {
	assert.Equal(t, "porta copos", NormalizarBusca("  porta   copos "))
	assert.Equal(t, `100\% \_ok\\`, NormalizarBusca(`100% _ok\`), "curingas do LIKE ao pé da letra")
	assert.Equal(t, 11, TamanhoDaBusca("  porta   copos "))
	assert.Equal(t, 9, TamanhoDaBusca("decoração"), "conta caracteres, não bytes")
}
