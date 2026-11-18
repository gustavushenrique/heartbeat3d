package domain

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// produtoCompleto é um chaveiro com tudo o que RN-033 exige para publicar.
func produtoCompleto() DadosDoProduto {
	return DadosDoProduto{
		Slug: "ctrl-z", Titulo: "Ctrl+Z", TipoRotulo: "Chaveiro", Tipo: TipoChaveiro,
		Categoria: "chaveiros", Descricao: "Para desfazer o dia.", LinhasPrevia: []string{"Ctrl+Z"},
		PaletaPadrao: "dark", Paletas: []string{"dark", "deep"},
		Visivel: true, Disponibilidade: DisponibilidadeDisponivel, DiasProducao: 3,
		Opcoes: []OpcaoDoAdmin{{
			Tipo: OpcaoTamanho, Nome: "Padrão", PrecoCentavos: 2490, Ativa: true, Recomendada: true,
			EmbalagemLarguraMm: 100, EmbalagemAlturaMm: 60, EmbalagemProfundidadeMm: 20, PesoEmbaladoG: 30,
		}},
		Materiais: []MaterialDaEdicao{{Material: "pla", Rotulo: "PLA", Dica: "Leve", Padrao: true}},
	}
}

func camposDe(t *testing.T, err error) map[string]string {
	t.Helper()
	var v *ErroDeValidacao
	require.True(t, errors.As(err, &v), "esperava erro de validação, veio %v", err)
	return v.Campos
}

// RN-033: o produto completo publica; cada falta aparece no campo dela.
func TestPendenciasParaPublicar(t *testing.T) {
	assert.Empty(t, PendenciasParaPublicar(produtoCompleto()))

	d := produtoCompleto()
	d.Descricao, d.DiasProducao, d.Paletas, d.PaletaPadrao = "", 0, nil, ""
	d.Opcoes[0].PesoEmbaladoG, d.Opcoes[0].EmbalagemAlturaMm = 0, 0
	d.Materiais = nil
	falta := PendenciasParaPublicar(d)
	for _, campo := range []string{"descricao", "dias_producao", "paletas", "materiais", "opcoes[0].peso_embalado_g", "opcoes[0].embalagem_altura_mm"} {
		assert.Contains(t, falta, campo)
	}
	assert.NotContains(t, falta, "opcoes", "há uma opção ativa com preço")

	// Opção ativa sem preço iria à loja por R$ 0,00; a inativa não conta.
	d = produtoCompleto()
	d.Opcoes = append(d.Opcoes, OpcaoDoAdmin{Tipo: OpcaoTamanho, Nome: "Grande", Ativa: true})
	assert.Contains(t, PendenciasParaPublicar(d), "opcoes[1].preco_centavos")
	d.Opcoes[1].Ativa = false
	assert.Empty(t, PendenciasParaPublicar(d))
	d.Opcoes[0].Ativa = false
	assert.Contains(t, PendenciasParaPublicar(d), "opcoes")
}

// RN-035: opções ativas de um tipo só; nível sem repetir; uma recomendada.
func TestValidarOpcoes(t *testing.T) {
	require.NoError(t, ValidarProduto(produtoCompleto()))

	d := produtoCompleto()
	d.Opcoes = append(d.Opcoes, OpcaoDoAdmin{Tipo: OpcaoNivel, Nivel: NivelPadrao, Nome: "Padrão", PrecoCentavos: 100, Ativa: true, Recomendada: true})
	campos := camposDe(t, ValidarProduto(d))
	assert.Contains(t, campos["opcoes"], "recomendada")

	d.Opcoes[1].Recomendada = false
	assert.Contains(t, camposDe(t, ValidarProduto(d))["opcoes"], "todas de tamanho ou todas de nível")

	// Tamanho arquivado (inativo) convive com os níveis ativos: é o que a troca de tipo deixa.
	d.Opcoes[0].Ativa, d.Opcoes[0].Recomendada = false, false
	d.Opcoes = append(d.Opcoes, OpcaoDoAdmin{Tipo: OpcaoNivel, Nivel: NivelPadrao, Nome: "Outro", Ativa: true})
	assert.Equal(t, "Já existe uma opção deste nível", camposDe(t, ValidarProduto(d))["opcoes[2].nivel"])
}

func TestValidarProdutoConfereCoerencia(t *testing.T) {
	d := produtoCompleto()
	d.Slug = "Com Espaço"
	d.Disponibilidade = DisponibilidadeEmBreve
	d.PaletaPadrao = "light"
	d.Materiais = append(d.Materiais, MaterialDaEdicao{Material: "petg", Rotulo: "PETG", Dica: "Resistente", Padrao: true})
	d.Personalizacao = Personalizacao{Ativa: true, Modelo: "sem o marcador", Padrao: "[a-"}
	d.Modelo3D.URL = "http://inseguro"
	campos := camposDe(t, ValidarProduto(d))
	for _, campo := range []string{"slug", "previsao_texto", "paleta_padrao", "materiais", "personalizacao.modelo", "personalizacao.padrao", "personalizacao.rotulo", "personalizacao.max_caracteres", "modelo_3d.url"} {
		assert.Contains(t, campos, campo)
	}
}

// O rascunho pode estar incompleto: a validação de forma não exige o que só a publicação pede.
func TestRascunhoIncompletoPassaNaValidacao(t *testing.T) {
	d := DadosDoProduto{
		Slug: "novo", Titulo: "Novo", TipoRotulo: "Placa", Tipo: TipoPlaca, Categoria: "decoracao",
		LinhasPrevia: []string{}, Disponibilidade: DisponibilidadeDisponivel,
		Opcoes: []OpcaoDoAdmin{
			{Tipo: OpcaoNivel, Nivel: NivelEssencial, Nome: "Essencial"},
			{Tipo: OpcaoNivel, Nivel: NivelPadrao, Nome: "Padrão", Recomendada: true},
			{Tipo: OpcaoNivel, Nivel: NivelPremium, Nome: "Premium"},
		},
	}
	assert.NoError(t, ValidarProduto(d))
	assert.NotEmpty(t, PendenciasParaPublicar(d))
}

func TestNormalizarProduto(t *testing.T) {
	d := produtoCompleto()
	d.Tipo, d.Ilustracao = TipoPlaca, "headset"
	d.Personalizacao = Personalizacao{Ativa: false, Obrigatoria: true}
	d.PrevisaoTexto = "dezembro"
	d = NormalizarProduto(d)
	assert.Empty(t, d.Ilustracao, "só acessório tem ilustração")
	assert.False(t, d.Personalizacao.Obrigatoria, "personalização desligada não é obrigatória")
	assert.Empty(t, d.PrevisaoTexto, "disponível não tem previsão")
}

func TestSlugsDaCopiaELivre(t *testing.T) {
	assert.Equal(t, "ctrl-z-copia", SlugDaCopia("ctrl-z", nil))
	assert.Equal(t, "ctrl-z-copia-3", SlugDaCopia("ctrl-z", []string{"ctrl-z-copia", "ctrl-z-copia-2"}))
	assert.Equal(t, "ctrl-z-2", SlugLivre("ctrl-z", []string{"ctrl-z", "ctrl-z-copia"}))
	assert.Equal(t, "Ctrl+Z (cópia)", TituloDaCopia("Ctrl+Z"))
}

// RN-050: de 2 a 6 itens, sem repetir a opção, e a padrão entre as paletas.
func TestValidarKit(t *testing.T) {
	d := DadosDoKit{Titulo: "Kit", Chamada: "c", Descricao: "d", PrecoCentavos: 100, DiasProducao: 5, Status: StatusAtivo,
		PaletaPadrao: "light", Paletas: []string{"dark"}, Itens: []ItemDaEdicaoDoKit{{OpcaoID: NovoID(), Quantidade: 1}}}
	campos := camposDe(t, ValidarKit(d))
	assert.Contains(t, campos, "itens")
	assert.Contains(t, campos, "paleta_padrao")

	repetida := NovoID()
	d.Itens = []ItemDaEdicaoDoKit{{OpcaoID: repetida, Quantidade: 1}, {OpcaoID: repetida, Quantidade: 1}}
	d.PaletaPadrao = "dark"
	assert.Contains(t, camposDe(t, ValidarKit(d)), "itens[1].opcao_id")
}

// RN-038: a peça aceita as paletas do produto, menos as proibidas em porta.
func TestPaletasPermitidasNoItem(t *testing.T) {
	paletas := map[string]Paleta{"dark": {Slug: "dark", PermitidaEmPorta: true}, "build": {Slug: "build"}}
	assert.Equal(t, []string{"dark"}, PaletasPermitidasNoItem([]string{"dark", "build"}, true, paletas))
	assert.Equal(t, []string{"dark", "build"}, PaletasPermitidasNoItem([]string{"dark", "build"}, false, paletas))
}
