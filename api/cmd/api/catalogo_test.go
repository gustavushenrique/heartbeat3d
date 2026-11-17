package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/db/seed"
)

// Tabelas do catálogo. O TRUNCATE em cascata leva junto as de ligação (opções, materiais,
// paletas e itens).
var tabelasDoCatalogo = []string{
	"kit", "produto", "categoria", "profissao", "montador_configuracao",
	"frase_pronta", "acabamento", "formato", "paleta", "cor_filamento", "material",
}

// novaVitrine sobe a loja com o catálogo do seed de verdade: os testes conferem a vitrine
// que o dono vai ver, e não um catálogo inventado para o teste.
func novaVitrine(t *testing.T) (*loja, *navegador) {
	t.Helper()
	l := novaLoja(t)
	banco.Limpar(t, tabelasDoCatalogo...)
	_, err := seed.Aplicar(context.Background(), banco.App)
	require.NoError(t, err)
	return l, l.navegador()
}

// alterar muda o catálogo como dono do banco, no papel do admin que ainda não existe
// (módulos 4 e 5).
func (l *loja) alterar(sql string, argumentos ...any) {
	l.t.Helper()
	_, err := banco.Dono.Exec(context.Background(), sql, argumentos...)
	require.NoError(l.t, err)
}

type cardRecebido struct {
	ID                     string   `json:"id"`
	Slug                   string   `json:"slug"`
	Titulo                 string   `json:"titulo"`
	Tipo                   string   `json:"tipo"`
	Categoria              string   `json:"categoria"`
	Subcategoria           *string  `json:"subcategoria"`
	PaletaPadrao           string   `json:"paleta_padrao"`
	Paletas                []string `json:"paletas"`
	PrecoAPartirDeCentavos int64    `json:"preco_a_partir_de_centavos"`
	QuantidadeOpcoes       int      `json:"quantidade_opcoes"`
	Disponibilidade        string   `json:"disponibilidade"`
	Profissoes             []string `json:"profissoes"`
}

type kitRecebido struct {
	Slug                string   `json:"slug"`
	PrecoCentavos       int64    `json:"preco_centavos"`
	PrecoAvulsoCentavos int64    `json:"preco_avulso_centavos"`
	EconomiaCentavos    int64    `json:"economia_centavos"`
	PaletaPadrao        string   `json:"paleta_padrao"`
	Paletas             []string `json:"paletas"`
	Itens               []struct {
		ProdutoSlug string `json:"produto_slug"`
		OpcaoNome   string `json:"opcao_nome"`
		Quantidade  int    `json:"quantidade"`
	} `json:"itens"`
}

func itens[T any](t *testing.T, r resposta) []T {
	t.Helper()
	require.Truef(t, r.Success, "resposta de erro: %s %s", r.codigo(), r.Message)
	var lista struct {
		Itens []T `json:"itens"`
	}
	require.NoError(t, json.Unmarshal(r.Data, &lista))
	return lista.Itens
}

func dado[T any](t *testing.T, r resposta) T {
	t.Helper()
	require.Truef(t, r.Success, "resposta de erro: %s %s", r.codigo(), r.Message)
	var valor T
	require.NoError(t, json.Unmarshal(r.Data, &valor))
	return valor
}

func slugs(cards []cardRecebido) []string {
	saida := make([]string, 0, len(cards))
	for _, c := range cards {
		saida = append(saida, c.Slug)
	}
	return saida
}

// O seed põe na loja o catálogo de hoje, e rodar de novo não duplica nem sobrescreve nada.
func TestSeedCriaOCatalogoUmaVezSo(t *testing.T) {
	l, n := novaVitrine(t)
	cards := itens[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos", nil))
	assert.Len(t, cards, 42)

	l.alterar(`UPDATE produto SET titulo = 'Editado no admin' WHERE slug = 'http-200-ok'`)
	resumo, err := seed.Aplicar(context.Background(), banco.App)
	require.NoError(t, err)
	assert.Equal(t, seed.Resumo{}, resumo, "a segunda rodada não cria nada")

	var titulo string
	require.NoError(t, l.consultar(`SELECT titulo FROM produto WHERE slug = 'http-200-ok'`).Scan(&titulo))
	assert.Equal(t, "Editado no admin", titulo, "o seed não sobrescreve o que o admin editou")
}

// RN-030 e RN-031: a lista mostra só ATIVO e visível; o detalhe aceita o oculto, que vende
// pelo link (PN-020), e responde 404 para rascunho, inativo e inexistente.
func TestVitrineSoMostraOQueEstaAVenda(t *testing.T) {
	l, n := novaVitrine(t)
	l.alterar(`UPDATE produto SET status = 'RASCUNHO' WHERE slug = 'devops'`)
	l.alterar(`UPDATE produto SET status = 'INATIVO' WHERE slug = 'cafe-loop'`)
	l.alterar(`UPDATE produto SET visivel = false WHERE slug = 'modo-foco'`)

	lista := slugs(itens[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos", nil)))
	assert.Len(t, lista, 39)
	assert.NotContains(t, lista, "devops")
	assert.NotContains(t, lista, "cafe-loop")
	assert.NotContains(t, lista, "modo-foco")

	assert.Equal(t, "modo-foco", dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/modo-foco", nil)).Slug)
	for _, slug := range []string{"devops", "cafe-loop", "nao-existe", "Slug_Invalido"} {
		r := n.pedir(http.MethodGet, "/api/v1/produtos/"+slug, nil)
		assert.Equal(t, http.StatusNotFound, r.status, slug)
		assert.Equal(t, "ERR_PRODUTO_NAO_ENCONTRADO", r.codigo(), slug)
	}

	// A contagem das categorias acompanha: decoração tinha 12 e perdeu 3.
	type categoria struct {
		Slug               string `json:"slug"`
		QuantidadeProdutos int    `json:"quantidade_produtos"`
	}
	for _, c := range itens[categoria](t, n.pedir(http.MethodGet, "/api/v1/categorias", nil)) {
		if c.Slug == "decoracao" {
			assert.Equal(t, 9, c.QuantidadeProdutos)
		}
	}

	// Profissão sem produto à venda some do menu.
	type profissao struct {
		Slug string `json:"slug"`
	}
	l.alterar(`UPDATE produto SET visivel = false WHERE slug IN ('analista-de-dados')`)
	var nomes []string
	for _, p := range itens[profissao](t, n.pedir(http.MethodGet, "/api/v1/profissoes", nil)) {
		nomes = append(nomes, p.Slug)
	}
	assert.NotContains(t, nomes, "dados")
}

// Filtros da vitrine: a categoria raiz inclui as subcategorias, e a subcategoria vale nas
// duas raízes que a têm.
func TestFiltrosDaVitrine(t *testing.T) {
	_, n := novaVitrine(t)
	contar := func(consulta string) int {
		return len(itens[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos"+consulta, nil)))
	}
	assert.Equal(t, 12, contar("?categoria=decoracao"))
	assert.Equal(t, 7, contar("?subcategoria=porta"), "placa de porta decorativa e personalizável")
	assert.Equal(t, 2, contar("?categoria=personalizaveis&subcategoria=porta"))
	assert.Equal(t, 2, contar("?profissao=developer"))
	assert.Equal(t, 0, contar("?categoria=nao-existe"))

	r := n.pedir(http.MethodGet, "/api/v1/produtos?categoria=Deco%21&subcategoria=_", nil)
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["categoria"])
	assert.NotEmpty(t, r.campos(t)["subcategoria"])
}

// A busca ignora acento e maiúscula, e o que a pessoa digita é procurado ao pé da letra.
func TestBuscaSemAcento(t *testing.T) {
	_, n := novaVitrine(t)
	buscar := func(termo string) []string {
		return slugs(itens[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos?busca="+termo, nil)))
	}
	assert.Equal(t, []string{"em-reuniao-503"}, buscar("reuniao"))
	assert.Equal(t, []string{"em-reuniao-503"}, buscar("REUNI%C3%83O"))
	assert.Contains(t, buscar("suporte"), "suporte-de-headset", "acha pelo tipo do produto")
	assert.Contains(t, buscar("keep-alive"), "http-200-ok", "acha pelas linhas da prévia")
	assert.Empty(t, buscar("%25%25"), "% não vira curinga")

	for _, termo := range []string{"a", "%20%20a%20"} {
		r := n.pedir(http.MethodGet, "/api/v1/produtos?busca="+termo, nil)
		assert.Equal(t, "ERR_VALIDACAO", r.codigo(), termo)
		assert.NotEmpty(t, r.campos(t)["busca"])
	}
}

// RN-054: o "a partir de" é a opção mais barata mais o menor acréscimo de material.
func TestPrecoAPartirDe(t *testing.T) {
	l, n := novaVitrine(t)
	card := dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/http-200-ok", nil))
	assert.EqualValues(t, 7990, card.PrecoAPartirDeCentavos, "o tamanho menor, em PLA")
	assert.Equal(t, 2, card.QuantidadeOpcoes)

	// O abridor é só PETG: com acréscimo no PETG, o acréscimo entra no "a partir de".
	l.alterar(`UPDATE produto_material SET acrescimo_centavos = 800
		WHERE produto_id = (SELECT id FROM produto WHERE slug = 'abridor-de-garrafa-e-lata')`)
	card = dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/abridor-de-garrafa-e-lata", nil))
	assert.EqualValues(t, 1490+800, card.PrecoAPartirDeCentavos)

	// Opção desativada sai da conta e da página.
	l.alterar(`UPDATE produto_opcao SET ativa = false WHERE nome = 'Essencial'
		AND produto_id = (SELECT id FROM produto WHERE slug = 'abridor-de-garrafa-e-lata')`)
	card = dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/abridor-de-garrafa-e-lata", nil))
	assert.EqualValues(t, 2490+800, card.PrecoAPartirDeCentavos)
	assert.Equal(t, 2, card.QuantidadeOpcoes)
}

// RN-038 e RN-040: a paleta segue as cores. Cor sem estoque tira a paleta da oferta, e a
// placa de porta nunca recebe uma paleta não permitida em porta.
func TestPaletasSeguemAsCores(t *testing.T) {
	l, n := novaVitrine(t)
	type paleta struct {
		Slug         string   `json:"slug"`
		DisponivelEm []string `json:"disponivel_em"`
	}
	type detalhe struct {
		cardRecebido
		PaletasOferecidas []struct {
			Slug      string   `json:"slug"`
			Materiais []string `json:"materiais"`
		} `json:"paletas_oferecidas"`
	}

	// O marinho deixa de existir em PETG: a Deep Blue fica só em PLA.
	l.alterar(`DELETE FROM cor_filamento_material WHERE cor_filamento_id = (SELECT id FROM cor_filamento WHERE slug = 'marinho')
		AND material_id = (SELECT id FROM material WHERE slug = 'petg')`)
	for _, p := range itens[paleta](t, n.pedir(http.MethodGet, "/api/v1/paletas", nil)) {
		if p.Slug == "deep" {
			assert.Equal(t, []string{"pla"}, p.DisponivelEm)
		}
	}
	d := dado[detalhe](t, n.pedir(http.MethodGet, "/api/v1/produtos/http-200-ok", nil))
	for _, o := range d.PaletasOferecidas {
		if o.Slug == "deep" {
			assert.Equal(t, []string{"pla"}, o.Materiais, "o PETG da placa não oferece a Deep Blue")
		}
	}

	// O marinho acaba de vez: a Deep Blue some, e a paleta padrão da placa passa para a
	// primeira oferecida.
	l.alterar(`UPDATE cor_filamento SET disponivel = false WHERE slug = 'marinho'`)
	card := dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/http-200-ok", nil))
	assert.Equal(t, []string{"dark", "light"}, card.Paletas)
	assert.Equal(t, "dark", card.PaletaPadrao)

	// Build Passing ligada a uma placa de porta por engano não chega à loja.
	l.alterar(`INSERT INTO produto_paleta (produto_id, paleta_id, ordem)
		SELECT p.id, pa.id, 9 FROM produto p, paleta pa WHERE p.slug = 'http-200-ok' AND pa.slug = 'build'`)
	card = dado[cardRecebido](t, n.pedir(http.MethodGet, "/api/v1/produtos/http-200-ok", nil))
	assert.NotContains(t, card.Paletas, "build")
}

// RN-050 e RN-051: o kit mostra a soma avulsa e a economia, e sai da loja quando uma peça
// deixa de estar à venda.
func TestKits(t *testing.T) {
	l, n := novaVitrine(t)
	kits := itens[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits", nil))
	require.Len(t, kits, 3)
	for _, k := range kits {
		assert.Positive(t, k.EconomiaCentavos, k.Slug)
		assert.Equal(t, k.PrecoAvulsoCentavos-k.PrecoCentavos, k.EconomiaCentavos, k.Slug)
	}

	k := dado[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil))
	require.Len(t, k.Itens, 3)
	assert.Equal(t, "porta-copos-nerd", k.Itens[2].ProdutoSlug)
	assert.Equal(t, "Essencial", k.Itens[2].OpcaoNome)

	// A soma avulsa acompanha o preço das peças, porque nunca é gravada.
	antes := k.PrecoAvulsoCentavos
	l.alterar(`UPDATE produto_opcao SET preco_centavos = preco_centavos + 1000
		WHERE produto_id = (SELECT id FROM produto WHERE slug = 'developer')`)
	k = dado[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil))
	assert.Equal(t, antes+1000, k.PrecoAvulsoCentavos)

	// Uma peça em breve tira o kit da lista e do link direto.
	l.alterar(`UPDATE produto SET disponibilidade = 'EM_BREVE', previsao_texto = 'dezembro' WHERE slug = 'porta-copos-nerd'`)
	restantes := itens[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits", nil))
	assert.Len(t, restantes, 1, "dois kits levam o porta-copos")
	r := n.pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil)
	assert.Equal(t, http.StatusNotFound, r.status)
	assert.Equal(t, "ERR_KIT_NAO_ENCONTRADO", r.codigo())

	// Kit oculto sai da lista, mas o link direto continua.
	l.alterar(`UPDATE kit SET visivel = false WHERE slug = 'home-office-em-paz'`)
	assert.Empty(t, itens[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits", nil)))
	assert.Equal(t, "home-office-em-paz", dado[kitRecebido](t, n.pedir(http.MethodGet, "/api/v1/kits/home-office-em-paz", nil)).Slug)
}

// O montador oferece só o que está disponível, e os padrões acompanham.
func TestMontador(t *testing.T) {
	l, n := novaVitrine(t)
	type montador struct {
		PrecoBaseCentavos int64 `json:"preco_base_centavos"`
		FrasePropria      struct {
			MaxLinhas     int `json:"max_linhas"`
			MaxCaracteres int `json:"max_caracteres"`
		} `json:"frase_propria"`
		Formatos []struct {
			Slug string `json:"slug"`
		} `json:"formatos"`
		Frases  []json.RawMessage `json:"frases"`
		Padroes struct {
			Formato  string `json:"formato"`
			CorBase  string `json:"cor_base"`
			CorTexto string `json:"cor_texto"`
		} `json:"padroes"`
	}
	m := dado[montador](t, n.pedir(http.MethodGet, "/api/v1/montador", nil))
	assert.EqualValues(t, 7990, m.PrecoBaseCentavos)
	assert.Equal(t, 2, m.FrasePropria.MaxLinhas)
	assert.Equal(t, 20, m.FrasePropria.MaxCaracteres)
	assert.Len(t, m.Frases, 12)
	assert.Equal(t, "retangular", m.Padroes.Formato)
	assert.Equal(t, "marinho", m.Padroes.CorBase)

	l.alterar(`UPDATE formato SET disponivel = false WHERE slug = 'retangular'`)
	l.alterar(`UPDATE cor_filamento SET disponivel = false WHERE slug = 'marinho'`)
	m = dado[montador](t, n.pedir(http.MethodGet, "/api/v1/montador", nil))
	assert.Equal(t, "quadrado", m.Padroes.Formato)
	assert.Len(t, m.Formatos, 2)
	assert.Equal(t, "preto", m.Padroes.CorBase)
	assert.NotEqual(t, m.Padroes.CorBase, m.Padroes.CorTexto)
}

// Cache da vitrine: ETag e Cache-Control no 200, 304 sem corpo quando nada mudou, e ETag novo
// assim que o catálogo muda.
func TestCacheDaVitrine(t *testing.T) {
	l, _ := novaVitrine(t)
	pedirCru := func(etag string) *httptest.ResponseRecorder {
		requisicao := httptest.NewRequest(http.MethodGet, "/api/v1/categorias", nil)
		requisicao.RemoteAddr = "203.0.113.20:40000"
		if etag != "" {
			requisicao.Header.Set("If-None-Match", etag)
		}
		gravador := httptest.NewRecorder()
		l.roteador.ServeHTTP(gravador, requisicao)
		return gravador
	}

	primeira := pedirCru("")
	require.Equal(t, http.StatusOK, primeira.Code)
	etag := primeira.Header().Get("ETag")
	require.NotEmpty(t, etag)
	assert.Equal(t, "public, max-age=60, stale-while-revalidate=300", primeira.Header().Get("Cache-Control"))

	mesma := pedirCru(etag)
	assert.Equal(t, http.StatusNotModified, mesma.Code)
	assert.Empty(t, mesma.Body.Bytes())

	l.alterar(`UPDATE categoria SET nome_curto = 'Utilidades da casa' WHERE slug = 'utilidades'`)
	depois := pedirCru(etag)
	assert.Equal(t, http.StatusOK, depois.Code)
	assert.NotEqual(t, etag, depois.Header().Get("ETag"))

	// Erro não fica guardado.
	requisicao := httptest.NewRequest(http.MethodGet, "/api/v1/produtos/nao-existe", nil)
	gravador := httptest.NewRecorder()
	l.roteador.ServeHTTP(gravador, requisicao)
	assert.Equal(t, http.StatusNotFound, gravador.Code)
	assert.Empty(t, gravador.Header().Get("ETag"))
	assert.Empty(t, gravador.Header().Get("Cache-Control"))
}
