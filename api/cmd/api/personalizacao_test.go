package main

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// novoAdmin sobe a loja com o catálogo do seed e devolve um admin logado.
func novoAdmin(t *testing.T) (*loja, *navegador) {
	t.Helper()
	l, _ := novaVitrine(t)
	admin := l.cadastrar("Carla Mendes", "carla@exemplo.com", senhaBoa)
	l.executar(`UPDATE usuario SET papel = 'ADMIN' WHERE email = 'carla@exemplo.com'`)
	return l, admin
}

type emUsoRecebido struct {
	ID     string `json:"id"`
	Titulo string `json:"titulo"`
}

type usoRecebido struct {
	Paletas       []string        `json:"paletas"`
	Produtos      int             `json:"produtos"`
	Kits          int             `json:"kits"`
	Montador      bool            `json:"montador"`
	ProdutosEmUso []emUsoRecebido `json:"produtos_em_uso"`
	KitsEmUso     []emUsoRecebido `json:"kits_em_uso"`
}

func titulosEmUso(itens []emUsoRecebido) []string {
	saida := make([]string, 0, len(itens))
	for _, i := range itens {
		saida = append(saida, i.Titulo)
	}
	return saida
}

type corRecebida struct {
	ID         string      `json:"id"`
	Slug       string      `json:"slug"`
	Nome       string      `json:"nome"`
	Hex        string      `json:"hex"`
	Materiais  []string    `json:"materiais"`
	Disponivel bool        `json:"disponivel"`
	Uso        usoRecebido `json:"uso"`
}

func porSlug[T any](lista []T, slug func(T) string, procurado string) (T, bool) {
	for _, x := range lista {
		if slug(x) == procurado {
			return x, true
		}
	}
	var vazio T
	return vazio, false
}

// eventos conta os eventos de auditoria de uma entidade, por ação.
func (l *loja) eventos(entidade, id, acao string) int {
	l.t.Helper()
	var quantos int
	require.NoError(l.t, l.consultar(`SELECT count(*) FROM evento_auditoria WHERE entidade = $1 AND entidade_id::text = $2 AND acao = $3`, entidade, id, acao).Scan(&quantos))
	return quantos
}

// RN-040, RN-048 e RN-140: a cor nova chega à vitrine, o hex novo também, o slug não muda e
// toda escrita fica na trilha, com o antes e o depois.
func TestCadastroDeCores(t *testing.T) {
	l, admin := novoAdmin(t)

	cores := itens[corRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/cores", nil))
	vermelho, achou := porSlug(cores, func(c corRecebida) string { return c.Slug }, "vermelho")
	require.True(t, achou, "o admin vê também a cor indisponível")
	assert.False(t, vermelho.Disponivel)
	preto, _ := porSlug(cores, func(c corRecebida) string { return c.Slug }, "preto")
	assert.ElementsMatch(t, []string{"Dark Mode", "Light Mode", "Build Passing"}, preto.Uso.Paletas)

	r := admin.pedir(http.MethodPost, "/api/v1/admin/cores", gin.H{"nome": "Laranja Neon", "hex": "#F28C28", "materiais": []string{"petg", "pla"}, "disponivel": true})
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	laranja := dado[corRecebida](t, r)
	assert.Equal(t, "laranja-neon", laranja.Slug)
	assert.Equal(t, "#f28c28", laranja.Hex, "o hex é gravado em minúsculas")
	assert.Equal(t, 1, l.eventos("cor_filamento", laranja.ID, "CRIAR"))

	// Mudar o hex e o nome no admin muda a vitrine, sem deploy; o slug fica (RN-048).
	r = admin.pedir(http.MethodPut, "/api/v1/admin/cores/"+laranja.ID, gin.H{"nome": "Laranja", "hex": "#ff8800", "materiais": []string{"pla"}, "disponivel": true})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, "laranja-neon", dado[corRecebida](t, r).Slug)
	type cor struct {
		Slug      string   `json:"slug"`
		Hex       string   `json:"hex"`
		Nome      string   `json:"nome"`
		Materiais []string `json:"materiais"`
	}
	naLoja, achou := porSlug(itens[cor](t, admin.pedir(http.MethodGet, "/api/v1/cores", nil)), func(c cor) string { return c.Slug }, "laranja-neon")
	require.True(t, achou)
	assert.Equal(t, cor{Slug: "laranja-neon", Hex: "#ff8800", Nome: "Laranja", Materiais: []string{"pla"}}, naLoja)

	// A trilha guarda só o que mudou, com o antes e o depois (RN-141).
	var alteracoes []byte
	require.NoError(t, l.consultar(`SELECT alteracoes FROM evento_auditoria WHERE entidade_id::text = $1 AND acao = 'ALTERAR'`, laranja.ID).Scan(&alteracoes))
	var mudou map[string]struct {
		De   any `json:"de"`
		Para any `json:"para"`
	}
	require.NoError(t, json.Unmarshal(alteracoes, &mudou))
	assert.Equal(t, "#f28c28", mudou["hex"].De)
	assert.Equal(t, "#ff8800", mudou["hex"].Para)
	assert.NotContains(t, mudou, "disponivel", "campo que não mudou não entra")

	// Nome que gera um slug que já existe (RN-048) e campos inválidos.
	r = admin.pedir(http.MethodPost, "/api/v1/admin/cores", gin.H{"nome": "Laranja  neon!", "hex": "#000000", "materiais": []string{"pla"}})
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_SLUG_EM_USO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["nome"])
	r = admin.pedir(http.MethodPost, "/api/v1/admin/cores", gin.H{"nome": "Azul", "hex": "azul", "materiais": []string{"abs"}})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["hex"])
	// Tudo vazio: os três campos voltam juntos, para o admin corrigir de uma vez.
	r = admin.pedir(http.MethodPost, "/api/v1/admin/cores", gin.H{"nome": "", "hex": "", "materiais": []string{}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	campos := r.campos(t)
	for _, campo := range []string{"nome", "hex", "materiais"} {
		assert.NotEmpty(t, campos[campo], campo)
	}

	// RN-041: cor usada em paleta não sai; a sem uso sai e some da loja.
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/cores/"+preto.ID, nil)
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_EM_USO", r.codigo())
	assert.Contains(t, r.Message, "Dark Mode")
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/cores/"+laranja.ID, nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	_, achou = porSlug(itens[cor](t, admin.pedir(http.MethodGet, "/api/v1/cores", nil)), func(c cor) string { return c.Slug }, "laranja-neon")
	assert.False(t, achou)
	assert.Equal(t, 1, l.eventos("cor_filamento", laranja.ID, "EXCLUIR"))

	r = admin.pedir(http.MethodPut, "/api/v1/admin/cores/"+laranja.ID, gin.H{"nome": "Laranja", "hex": "#ff8800", "materiais": []string{"pla"}})
	assert.Equal(t, http.StatusNotFound, r.status, "cor excluída não volta por edição")
}

// RN-014: só admin escreve no cadastro.
func TestCadastroExigeAdmin(t *testing.T) {
	l, _ := novoAdmin(t)
	cliente := l.cadastrar("Lucas Lima", "lucas@exemplo.com", senhaBoa)
	r := cliente.pedir(http.MethodPost, "/api/v1/admin/cores", gin.H{"nome": "Rosa", "hex": "#ff00aa", "materiais": []string{"pla"}})
	assert.Equal(t, http.StatusForbidden, r.status)
	assert.Equal(t, "ERR_SEM_PERMISSAO", r.codigo())
	r = l.navegador().pedir(http.MethodGet, "/api/v1/admin/formatos", nil)
	assert.Equal(t, http.StatusUnauthorized, r.status)
}

// Formato e acabamento: indisponível some do montador; em uso não sai (RN-041).
func TestCadastroDeFormatosEAcabamentos(t *testing.T) {
	_, admin := novoAdmin(t)
	type item struct {
		ID   string      `json:"id"`
		Slug string      `json:"slug"`
		Uso  usoRecebido `json:"uso"`
	}
	formatos := itens[item](t, admin.pedir(http.MethodGet, "/api/v1/admin/formatos", nil))
	retangular, _ := porSlug(formatos, func(f item) string { return f.Slug }, "retangular")
	assert.True(t, retangular.Uso.Montador)

	circulo, _ := porSlug(formatos, func(f item) string { return f.Slug }, "circulo")
	r := admin.pedir(http.MethodPut, "/api/v1/admin/formatos/"+circulo.ID, gin.H{
		"nome": "Círculo", "largura_mm": 150, "altura_mm": 150, "arredondado": true, "max_linhas": 3, "max_caracteres_linha": 14, "acrescimo_centavos": -1000, "disponivel": false,
	})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	type montador struct {
		Formatos []struct {
			Slug string `json:"slug"`
		} `json:"formatos"`
	}
	m := dado[montador](t, admin.pedir(http.MethodGet, "/api/v1/montador", nil))
	assert.Len(t, m.Formatos, 2, "o círculo indisponível sai do montador")

	r = admin.pedir(http.MethodDelete, "/api/v1/admin/formatos/"+retangular.ID, nil)
	assert.Equal(t, "ERR_EM_USO", r.codigo())
	assert.Contains(t, r.Message, "padrão do montador")

	acabamentos := itens[item](t, admin.pedir(http.MethodGet, "/api/v1/admin/acabamentos", nil))
	texturizada, _ := porSlug(acabamentos, func(a item) string { return a.Slug }, "texturizada")
	assert.Positive(t, texturizada.Uso.Produtos)
	// O diálogo de exclusão mostra de onde tirar: os produtos pelo nome, um por produto contado.
	assert.Len(t, texturizada.Uso.ProdutosEmUso, texturizada.Uso.Produtos)
	assert.Contains(t, titulosEmUso(texturizada.Uso.ProdutosEmUso), "HTTP/1.1 200 OK")
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/acabamentos/"+texturizada.ID, nil)
	assert.Equal(t, "ERR_EM_USO", r.codigo())

	r = admin.pedir(http.MethodPost, "/api/v1/admin/acabamentos", gin.H{"nome": "Holográfico", "dica": "Reflexo arco-íris.", "acrescimo_centavos": 800, "disponivel": true})
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	novo := dado[item](t, r)
	assert.Equal(t, "holografico", novo.Slug)
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/acabamentos/"+novo.ID, nil)
	assert.Equal(t, http.StatusOK, r.status, r.Message)
}

// RN-049 e RN-038: a paleta nova aparece na vitrine conforme as cores dela.
func TestCadastroDePaletas(t *testing.T) {
	_, admin := novoAdmin(t)
	type paletaAdmin struct {
		ID   string      `json:"id"`
		Slug string      `json:"slug"`
		Uso  usoRecebido `json:"uso"`
	}
	type paletaLoja struct {
		Slug         string   `json:"slug"`
		DisponivelEm []string `json:"disponivel_em"`
	}
	disponivelEm := func(slug string) []string {
		p, achou := porSlug(itens[paletaLoja](t, admin.pedir(http.MethodGet, "/api/v1/paletas", nil)), func(p paletaLoja) string { return p.Slug }, slug)
		require.True(t, achou, slug)
		return p.DisponivelEm
	}

	r := admin.pedir(http.MethodPost, "/api/v1/admin/paletas", gin.H{"nome": "Rubi", "cor_base": "vermelho", "cor_texto": "branco", "cor_destaque": "preto", "cor_realce": "branco", "permitida_em_porta": true})
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	rubi := dado[paletaAdmin](t, r)
	assert.Empty(t, disponivelEm("rubi"), "o vermelho está sem estoque")

	// Com o vermelho de volta ao estoque (só em PLA), a Rubi passa a valer em PLA.
	cores := itens[corRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/cores", nil))
	vermelho, _ := porSlug(cores, func(c corRecebida) string { return c.Slug }, "vermelho")
	r = admin.pedir(http.MethodPut, "/api/v1/admin/cores/"+vermelho.ID, gin.H{"nome": "Vermelho", "hex": vermelho.Hex, "materiais": vermelho.Materiais, "disponivel": true})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, []string{"pla"}, disponivelEm("rubi"))

	r = admin.pedir(http.MethodPost, "/api/v1/admin/paletas", gin.H{"nome": "Invisível", "cor_base": "branco", "cor_texto": "branco", "cor_destaque": "preto", "cor_realce": "laranja-x"})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["cor_texto"])

	paletas := itens[paletaAdmin](t, admin.pedir(http.MethodGet, "/api/v1/admin/paletas", nil))
	deep, _ := porSlug(paletas, func(p paletaAdmin) string { return p.Slug }, "deep")
	assert.Positive(t, deep.Uso.Produtos)
	assert.Positive(t, deep.Uso.Kits)
	assert.Len(t, deep.Uso.ProdutosEmUso, deep.Uso.Produtos)
	assert.Len(t, deep.Uso.KitsEmUso, deep.Uso.Kits)
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/paletas/"+deep.ID, nil)
	assert.Equal(t, "ERR_EM_USO", r.codigo())
	r = admin.pedir(http.MethodDelete, "/api/v1/admin/paletas/"+rubi.ID, nil)
	assert.Equal(t, http.StatusOK, r.status, r.Message)
}

// O montador inteiro é salvo de uma vez: números, padrões, materiais e frases, e a vitrine
// muda junto.
func TestConfiguracaoDoMontador(t *testing.T) {
	l, admin := novoAdmin(t)
	type frase struct {
		ID     string   `json:"id,omitempty"`
		Slug   string   `json:"slug,omitempty"`
		Grupo  string   `json:"grupo"`
		Linhas []string `json:"linhas"`
	}
	type material struct {
		Slug              string `json:"slug,omitempty"`
		Material          string `json:"material,omitempty"`
		Rotulo            string `json:"rotulo"`
		Dica              string `json:"dica"`
		AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	}
	type montadorAdmin struct {
		PrecoBaseCentavos int64             `json:"preco_base_centavos"`
		DiasProducao      int32             `json:"dias_producao"`
		FrasePropria      map[string]int    `json:"frase_propria"`
		Padroes           map[string]string `json:"padroes"`
		Materiais         []material        `json:"materiais"`
		Frases            []frase           `json:"frases"`
	}
	m := dado[montadorAdmin](t, admin.pedir(http.MethodGet, "/api/v1/admin/montador", nil))
	require.Len(t, m.Frases, 12)
	assert.Equal(t, "localhost", m.Padroes["frase"])

	// Tira a última frase, muda a primeira, acrescenta uma nova e sobe o preço base.
	frases := m.Frases[:len(m.Frases)-1]
	frases[0].Linhas = []string{"HTTP/1.1 200 OK", "pode entrar"}
	frases = append(frases, frase{Grupo: "dev", Linhas: []string{"git push", "--force"}})
	materiais := make([]material, 0, len(m.Materiais))
	for _, x := range m.Materiais {
		materiais = append(materiais, material{Material: x.Slug, Rotulo: x.Rotulo, Dica: x.Dica, AcrescimoCentavos: x.AcrescimoCentavos})
	}
	corpo := gin.H{
		"preco_base_centavos": 8990, "dias_producao": 6, "frase_propria": m.FrasePropria,
		"padroes": m.Padroes, "materiais": materiais, "frases": frases,
	}
	r := admin.pedir(http.MethodPut, "/api/v1/admin/montador", corpo)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	salvo := dado[montadorAdmin](t, r)
	require.Len(t, salvo.Frases, 12)
	assert.Equal(t, "git-push-force", salvo.Frases[11].Slug, "o slug sai do texto da frase (RN-048)")
	assert.Equal(t, m.Frases[0].Slug, salvo.Frases[0].Slug, "editar o texto não muda o slug")

	type montadorLoja struct {
		PrecoBaseCentavos int64   `json:"preco_base_centavos"`
		DiasProducao      int32   `json:"dias_producao"`
		Frases            []frase `json:"frases"`
	}
	loja := dado[montadorLoja](t, admin.pedir(http.MethodGet, "/api/v1/montador", nil))
	assert.EqualValues(t, 8990, loja.PrecoBaseCentavos)
	assert.EqualValues(t, 6, loja.DiasProducao)
	assert.Len(t, loja.Frases, 12)
	assert.Equal(t, 1, l.eventos("montador_configuracao", "00000000-0000-0000-0000-000000000000", "ALTERAR"))

	// Padrão que não existe ou está indisponível é recusado: o montador nunca abre numa escolha
	// que o servidor recusaria.
	corpo["padroes"] = map[string]string{"formato": "oval", "acabamento": "lisa", "material": "abs", "cor_base": "vermelho", "cor_texto": "branco", "cor_destaque": "verde", "frase": "nao-existe"}
	r = admin.pedir(http.MethodPut, "/api/v1/admin/montador", corpo)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	campos := r.campos(t)
	for _, campo := range []string{"padroes.formato", "padroes.material", "padroes.cor_base", "padroes.frase"} {
		assert.NotEmpty(t, campos[campo], campo)
	}
}
