package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type opcaoRecebida struct {
	ID            string  `json:"id"`
	Tipo          string  `json:"tipo"`
	Nivel         *string `json:"nivel"`
	Nome          string  `json:"nome"`
	PrecoCentavos int64   `json:"preco_centavos"`
	Recomendada   bool    `json:"recomendada"`
	Ativa         bool    `json:"ativa"`
}

type produtoDoAdminRecebido struct {
	ID          string            `json:"id"`
	Slug        string            `json:"slug"`
	SlugTravado bool              `json:"slug_travado"`
	Titulo      string            `json:"titulo"`
	Status      string            `json:"status"`
	Visivel     bool              `json:"visivel"`
	Opcoes      []opcaoRecebida   `json:"opcoes"`
	Pendencias  map[string]string `json:"pendencias"`
	PodeExcluir bool              `json:"pode_excluir"`
	Kits        []struct {
		Titulo string `json:"titulo"`
	} `json:"kits"`
	PrecoAPartirDe int64 `json:"preco_a_partir_de_centavos"`
}

type listaDoAdminRecebida struct {
	Itens []struct {
		ID                   string `json:"id"`
		Slug                 string `json:"slug"`
		Status               string `json:"status"`
		QuantidadePendencias int    `json:"quantidade_pendencias"`
	} `json:"itens"`
	PorStatus map[string]int `json:"por_status"`
}

// edicaoCompleta é um chaveiro com tudo o que RN-033 exige, no corpo do PUT.
func edicaoCompleta(slug string, opcoes ...gin.H) gin.H {
	if len(opcoes) == 0 {
		opcoes = []gin.H{{
			"tipo": "TAMANHO", "nome": "Padrão", "medida_texto": "5 × 2 cm", "preco_centavos": 2490, "recomendada": true, "ativa": true,
			"embalagem_largura_mm": 100, "embalagem_altura_mm": 60, "embalagem_profundidade_mm": 20, "peso_embalado_g": 30,
			"filamento_g": 6, "impressao_min": 25,
		}}
	}
	return gin.H{
		"slug": slug, "titulo": "Commit sem mensagem", "tipo_rotulo": "Chaveiro", "tipo": "CHAVEIRO",
		"categoria": "chaveiros", "descricao": "Para quem já fez isso numa sexta-feira.", "linhas_previa": []string{"git commit", "-m \"\""},
		"paleta_padrao": "dark", "paletas": []string{"dark", "deep"}, "visivel": true, "disponibilidade": "DISPONIVEL",
		"dias_producao": 3, "ordem": 0,
		"personalizacao": gin.H{"ativa": false, "obrigatoria": false},
		"modelo_3d":      gin.H{"origem": "PROPRIO", "licenca": "Própria", "url": nil},
		"opcoes":         opcoes,
		"materiais":      []gin.H{{"material": "pla", "rotulo": "PLA", "dica": "Leve e firme", "acrescimo_centavos": 0, "padrao": true}},
		"profissoes":     []string{"developer"},
		"especificacoes": []gin.H{{"rotulo": "Argola", "valor": "Metal"}},
	}
}

// Pronto quando do módulo 5: lançar um chaveiro do zero, publicar e vê-lo na loja; ocultar e ele
// sumir das listas; inativar e ele sumir de vez (RN-030 a RN-034, RN-140).
func TestLancarProdutoDoZero(t *testing.T) {
	l, admin := novoAdmin(t)

	r := admin.pedir(http.MethodPost, "/api/v1/admin/produtos", gin.H{"titulo": "Commit sem mensagem", "tipo": "CHAVEIRO", "categoria": "chaveiros"})
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	criado := dado[produtoDoAdminRecebido](t, r)
	assert.Equal(t, "RASCUNHO", criado.Status)
	assert.Equal(t, "commit-sem-mensagem", criado.Slug)
	assert.Contains(t, criado.Pendencias, "descricao")
	assert.Equal(t, 1, l.eventos("produto", criado.ID, "CRIAR"))
	caminho := "/api/v1/admin/produtos/" + criado.ID

	// Rascunho não existe para a loja (RN-030).
	assert.Equal(t, http.StatusNotFound, l.navegador().pedir(http.MethodGet, "/api/v1/produtos/commit-sem-mensagem", nil).status)

	// RN-033: publicar sem o que a loja exige devolve todos os campos que faltam.
	r = admin.pedir(http.MethodPost, caminho+"/publicar", nil)
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_PRODUTO_INCOMPLETO", r.codigo())
	for _, campo := range []string{"descricao", "dias_producao", "opcoes", "materiais", "paletas"} {
		assert.NotEmpty(t, r.campos(t)[campo], campo)
	}

	// O slug do rascunho pode mudar (RN-034).
	r = admin.pedir(http.MethodPut, caminho, edicaoCompleta("commit-vazio"))
	require.Equal(t, http.StatusOK, r.status, r.Message)
	salvo := dado[produtoDoAdminRecebido](t, r)
	assert.Equal(t, "commit-vazio", salvo.Slug)
	assert.Empty(t, salvo.Pendencias)
	assert.Equal(t, int64(2490), salvo.PrecoAPartirDe)
	require.Len(t, salvo.Opcoes, 1)

	r = admin.pedir(http.MethodPost, caminho+"/publicar", nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	publicado := dado[produtoDoAdminRecebido](t, r)
	assert.Equal(t, "ATIVO", publicado.Status)
	assert.True(t, publicado.SlugTravado)
	assert.Equal(t, 1, l.eventos("produto", criado.ID, "STATUS"))

	// Na loja: na lista da categoria e pelo link.
	visitante := l.navegador()
	assert.Contains(t, slugs(itens[cardRecebido](t, visitante.pedir(http.MethodGet, "/api/v1/produtos?categoria=chaveiros", nil))), "commit-vazio")
	assert.Equal(t, http.StatusOK, visitante.pedir(http.MethodGet, "/api/v1/produtos/commit-vazio", nil).status)

	// Publicado, o slug trava (RN-034); a edição com o mesmo slug passa e mantém a opção.
	r = admin.pedir(http.MethodPut, caminho, edicaoCompleta("outro-endereco"))
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Contains(t, r.campos(t)["slug"], "Travado")
	// Produto publicado não pode perder o que RN-033 exige.
	semEmbalagem := edicaoCompleta("commit-vazio", gin.H{"id": salvo.Opcoes[0].ID, "tipo": "TAMANHO", "nome": "Padrão", "preco_centavos": 2490, "recomendada": true, "ativa": true})
	r = admin.pedir(http.MethodPut, caminho, semEmbalagem)
	assert.Equal(t, "ERR_PRODUTO_INCOMPLETO", r.codigo())
	assert.NotEmpty(t, r.campos(t)["opcoes[0].peso_embalado_g"])

	// RN-031: oculto sai das listas e continua pelo link.
	r = admin.pedir(http.MethodPatch, caminho+"/vitrine", gin.H{"visivel": false})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.NotContains(t, slugs(itens[cardRecebido](t, visitante.pedir(http.MethodGet, "/api/v1/produtos?categoria=chaveiros", nil))), "commit-vazio")
	assert.Equal(t, http.StatusOK, visitante.pedir(http.MethodGet, "/api/v1/produtos/commit-vazio", nil).status)

	// RN-032: em breve exige a previsão.
	r = admin.pedir(http.MethodPatch, caminho+"/vitrine", gin.H{"disponibilidade": "EM_BREVE"})
	assert.NotEmpty(t, r.campos(t)["previsao_texto"])

	// RN-030: inativo some de vez.
	r = admin.pedir(http.MethodPost, caminho+"/inativar", nil)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, "INATIVO", dado[produtoDoAdminRecebido](t, r).Status)
	assert.Equal(t, http.StatusNotFound, visitante.pedir(http.MethodGet, "/api/v1/produtos/commit-vazio", nil).status)

	// A lista do admin vê todos os status, e conta cada um.
	lista := dado[listaDoAdminRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/produtos?status=INATIVO", nil))
	require.Len(t, lista.Itens, 1)
	assert.Equal(t, "commit-vazio", lista.Itens[0].Slug)
	assert.Equal(t, 1, lista.PorStatus["INATIVO"])
	assert.Equal(t, 42, lista.PorStatus["ATIVO"])
	busca := dado[listaDoAdminRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/produtos?busca=Quarto%20nao", nil))
	assert.Equal(t, "404-quarto-nao-encontrado", busca.Itens[0].Slug, "a busca ignora acento e maiúscula")
	assert.Equal(t, "ERR_VALIDACAO", admin.pedir(http.MethodGet, "/api/v1/admin/produtos?busca=x", nil).codigo())
}

// RN-035: a troca para nível arquiva os tamanhos como inativos, e só uma opção é a recomendada.
func TestOpcoesDoProduto(t *testing.T) {
	_, admin := novoAdmin(t)
	criado := dado[produtoDoAdminRecebido](t, admin.pedir(http.MethodPost, "/api/v1/admin/produtos", gin.H{"titulo": "Suporte de fone", "tipo": "ACESSORIO", "categoria": "gamer"}))
	caminho := "/api/v1/admin/produtos/" + criado.ID

	nivel := func(n, nome string, recomendada bool) gin.H {
		return gin.H{"tipo": "NIVEL", "nivel": n, "nome": nome, "preco_centavos": 0, "recomendada": recomendada, "ativa": true}
	}
	corpo := edicaoCompleta("suporte-de-fone", nivel("ESSENCIAL", "Essencial", false), nivel("PADRAO", "Padrão", true), nivel("PREMIUM", "Premium", false))
	corpo["tipo"], corpo["categoria"] = "ACESSORIO", "gamer"
	r := admin.pedir(http.MethodPut, caminho, corpo)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	salvo := dado[produtoDoAdminRecebido](t, r)
	require.Len(t, salvo.Opcoes, 3)
	assert.Contains(t, salvo.Pendencias, "opcoes[0].preco_centavos", "rascunho guarda opção sem preço")

	// Trocar a recomendada de uma para outra passa (os índices não veem duas ao mesmo tempo).
	opcoes := []gin.H{}
	for i, o := range salvo.Opcoes {
		opcoes = append(opcoes, gin.H{"id": o.ID, "tipo": "NIVEL", "nivel": *o.Nivel, "nome": o.Nome, "preco_centavos": 1000 * (i + 1), "recomendada": i == 2, "ativa": true})
	}
	corpo["opcoes"] = opcoes
	r = admin.pedir(http.MethodPut, caminho, corpo)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.True(t, dado[produtoDoAdminRecebido](t, r).Opcoes[2].Recomendada)

	// Duas recomendadas e opção de outro produto voltam como erro de campo.
	opcoes[0]["recomendada"] = true
	assert.NotEmpty(t, admin.pedir(http.MethodPut, caminho, corpo).campos(t)["opcoes"])
	opcoes[0]["recomendada"], opcoes[0]["id"] = false, "019b0000-0000-7000-9000-000000000001"
	assert.NotEmpty(t, admin.pedir(http.MethodPut, caminho, corpo).campos(t)["opcoes[0].id"])
}

// Opção que está em kit não sai do produto, e o produto excluído tira o kit da loja (RN-051).
func TestProdutoEmKit(t *testing.T) {
	l, admin := novoAdmin(t)
	lista := dado[listaDoAdminRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/produtos?busca=porta-copos-nerd", nil))
	require.Len(t, lista.Itens, 1)
	caminho := "/api/v1/admin/produtos/" + lista.Itens[0].ID
	produto := dado[produtoDoAdminRecebido](t, admin.pedir(http.MethodGet, caminho, nil))
	assert.NotEmpty(t, produto.Kits)
	assert.True(t, produto.PodeExcluir, "nenhum produto foi vendido antes do módulo 7")

	// A edição que tira as opções do kit é recusada com o lugar onde estão.
	corpo := edicaoCompleta(produto.Slug)
	r := admin.pedir(http.MethodPut, caminho, corpo)
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_EM_USO", r.codigo())
	assert.Contains(t, r.Message, "Setup do dev júnior")

	visitante := l.navegador()
	require.Equal(t, http.StatusOK, visitante.pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil).status)
	require.Equal(t, http.StatusOK, admin.pedir(http.MethodDelete, caminho, nil).status)
	assert.Equal(t, http.StatusNotFound, admin.pedir(http.MethodGet, caminho, nil).status)
	assert.Equal(t, http.StatusNotFound, visitante.pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil).status)
	assert.Equal(t, 1, l.eventos("produto", produto.ID, "EXCLUIR"))

	// No admin o kit continua, fora da loja, com o motivo.
	type kit struct {
		Slug             string  `json:"slug"`
		NaLoja           bool    `json:"na_loja"`
		MotivoForaDaLoja *string `json:"motivo_fora_da_loja"`
	}
	k, achou := porSlug(itens[kit](t, admin.pedir(http.MethodGet, "/api/v1/admin/kits", nil)), func(k kit) string { return k.Slug }, "setup-do-dev-junior")
	require.True(t, achou)
	assert.False(t, k.NaLoja)
	require.NotNil(t, k.MotivoForaDaLoja)
	assert.Contains(t, *k.MotivoForaDaLoja, "excluído")
}

// Duplicar cria um rascunho igual, com slug novo e opções novas.
func TestDuplicarProduto(t *testing.T) {
	_, admin := novoAdmin(t)
	lista := dado[listaDoAdminRecebida](t, admin.pedir(http.MethodGet, "/api/v1/admin/produtos?busca=http-200-ok", nil))
	require.NotEmpty(t, lista.Itens)
	original := dado[produtoDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/produtos/"+lista.Itens[0].ID, nil))

	r := admin.pedir(http.MethodPost, "/api/v1/admin/produtos/"+original.ID+"/duplicar", nil)
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	copia := dado[produtoDoAdminRecebido](t, r)
	assert.Equal(t, "RASCUNHO", copia.Status)
	assert.Equal(t, original.Slug+"-copia", copia.Slug)
	assert.Equal(t, original.Titulo+" (cópia)", copia.Titulo)
	require.Len(t, copia.Opcoes, len(original.Opcoes))
	assert.NotEqual(t, original.Opcoes[0].ID, copia.Opcoes[0].ID)
	assert.False(t, copia.SlugTravado)

	segunda := dado[produtoDoAdminRecebido](t, admin.pedir(http.MethodPost, "/api/v1/admin/produtos/"+original.ID+"/duplicar", nil))
	assert.Equal(t, original.Slug+"-copia-2", segunda.Slug)
}

type kitDoAdminRecebido struct {
	ID                  string   `json:"id"`
	Slug                string   `json:"slug"`
	PrecoCentavos       int64    `json:"preco_centavos"`
	PrecoAvulsoCentavos int64    `json:"preco_avulso_centavos"`
	EconomiaCentavos    int64    `json:"economia_centavos"`
	NaLoja              bool     `json:"na_loja"`
	Paletas             []string `json:"paletas"`
	Itens               []struct {
		OpcaoID           string   `json:"opcao_id"`
		ProdutoTitulo     string   `json:"produto_titulo"`
		Quantidade        int      `json:"quantidade"`
		PrecoUnitario     int64    `json:"preco_unitario_centavos"`
		PaletasPermitidas []string `json:"paletas_permitidas"`
	} `json:"itens"`
}

func corpoDoKit(k kitDoAdminRecebido, preco int64, paletas []string) gin.H {
	itensDoKit := []gin.H{}
	for _, i := range k.Itens {
		itensDoKit = append(itensDoKit, gin.H{"opcao_id": i.OpcaoID, "quantidade": i.Quantidade})
	}
	return gin.H{
		"titulo": "Setup do dev júnior", "chamada": "Primeiro emprego, primeira mesa.", "descricao": "Placa, chaveiro e porta-copos.",
		"preco_centavos": preco, "dias_producao": 5, "paleta_padrao": paletas[0], "paletas": paletas,
		"status": "ATIVO", "visivel": true, "ordem": 0, "itens": itensDoKit,
	}
}

// RN-050: o preço do kit é menor que a soma avulsa, calculada no servidor; RN-038: a paleta do kit
// vale em todos os itens.
func TestCadastroDeKits(t *testing.T) {
	l, admin := novoAdmin(t)
	k, achou := porSlug(itens[kitDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/kits", nil)), func(k kitDoAdminRecebido) string { return k.Slug }, "setup-do-dev-junior")
	require.True(t, achou)
	assert.True(t, k.NaLoja)
	var soma int64
	for _, i := range k.Itens {
		soma += i.PrecoUnitario * int64(i.Quantidade)
	}
	assert.Equal(t, soma, k.PrecoAvulsoCentavos)
	assert.Equal(t, k.PrecoAvulsoCentavos-k.PrecoCentavos, k.EconomiaCentavos)
	caminho := "/api/v1/admin/kits/" + k.ID

	r := admin.pedir(http.MethodPut, caminho, corpoDoKit(k, k.PrecoAvulsoCentavos, k.Paletas))
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Contains(t, r.campos(t)["preco_centavos"], "menor que a soma avulsa")

	// Uma paleta do cadastro que algum item não aceita.
	foraDeAlgum := ""
	for _, slug := range []string{"dark", "light", "deep", "build"} {
		for _, i := range k.Itens {
			if !slices.Contains(i.PaletasPermitidas, slug) {
				foraDeAlgum = slug
			}
		}
	}
	require.NotEmpty(t, foraDeAlgum)
	r = admin.pedir(http.MethodPut, caminho, corpoDoKit(k, k.PrecoCentavos, []string{k.Paletas[0], foraDeAlgum}))
	assert.Contains(t, r.campos(t)["paletas"], foraDeAlgum+" não vale para")

	r = admin.pedir(http.MethodPut, caminho, corpoDoKit(k, k.PrecoCentavos-100, k.Paletas))
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, k.PrecoCentavos-100, dado[kitDoAdminRecebido](t, r).PrecoCentavos)
	assert.Equal(t, 1, l.eventos("kit", k.ID, "ALTERAR"))
	assert.Equal(t, k.PrecoCentavos-100, dado[kitRecebido](t, l.navegador().pedir(http.MethodGet, "/api/v1/kits/setup-do-dev-junior", nil)).PrecoCentavos)

	// Kit novo: de 2 a 6 itens, e o slug sai do título.
	novo := corpoDoKit(k, 1000, k.Paletas)
	novo["titulo"] = "Kit só de um"
	novo["itens"] = []gin.H{{"opcao_id": k.Itens[0].OpcaoID, "quantidade": 1}}
	assert.NotEmpty(t, admin.pedir(http.MethodPost, "/api/v1/admin/kits", novo).campos(t)["itens"])
	novo["itens"] = []gin.H{{"opcao_id": k.Itens[0].OpcaoID, "quantidade": 1}, {"opcao_id": k.Itens[1].OpcaoID, "quantidade": 2}}
	r = admin.pedir(http.MethodPost, "/api/v1/admin/kits", novo)
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	criado := dado[kitDoAdminRecebido](t, r)
	assert.Equal(t, "kit-so-de-um", criado.Slug)
	require.Equal(t, http.StatusOK, admin.pedir(http.MethodDelete, "/api/v1/admin/kits/"+criado.ID, nil).status)
	assert.Equal(t, http.StatusNotFound, admin.pedir(http.MethodGet, "/api/v1/admin/kits/"+criado.ID, nil).status)
}

// RN-053 e RN-048: a profissão é ligada no produto, o slug sai do nome, e a que tem produto não sai.
func TestCadastroDeProfissoes(t *testing.T) {
	_, admin := novoAdmin(t)
	type profissao struct {
		ID                 string          `json:"id"`
		Slug               string          `json:"slug"`
		Nome               string          `json:"nome"`
		Ativa              bool            `json:"ativa"`
		QuantidadeProdutos int             `json:"quantidade_produtos"`
		ProdutosEmUso      []emUsoRecebido `json:"produtos_em_uso"`
	}
	lista := itens[profissao](t, admin.pedir(http.MethodGet, "/api/v1/admin/profissoes", nil))
	dev, achou := porSlug(lista, func(p profissao) string { return p.Slug }, "developer")
	require.True(t, achou)
	assert.Positive(t, dev.QuantidadeProdutos)
	assert.Len(t, dev.ProdutosEmUso, dev.QuantidadeProdutos, "os produtos pelo nome, para o diálogo de exclusão")

	// A lista de produtos do admin filtra pela profissão: é para onde o "N produtos" do cadastro leva.
	var filtrada struct {
		Itens []struct {
			ID string `json:"id"`
		} `json:"itens"`
	}
	r := admin.pedir(http.MethodGet, "/api/v1/admin/produtos?profissao=developer", nil)
	require.Equal(t, http.StatusOK, r.status)
	require.NoError(t, json.Unmarshal(r.Data, &filtrada))
	ids := make([]string, 0, len(filtrada.Itens))
	for _, p := range filtrada.Itens {
		ids = append(ids, p.ID)
	}
	esperados := make([]string, 0, len(dev.ProdutosEmUso))
	for _, p := range dev.ProdutosEmUso {
		esperados = append(esperados, p.ID)
	}
	assert.ElementsMatch(t, esperados, ids)
	assert.Equal(t, http.StatusUnprocessableEntity, admin.pedir(http.MethodGet, "/api/v1/admin/produtos?profissao=Não%20Vale", nil).status)

	r = admin.pedir(http.MethodDelete, "/api/v1/admin/profissoes/"+dev.ID, nil)
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_EM_USO", r.codigo())

	r = admin.pedir(http.MethodPost, "/api/v1/admin/profissoes", gin.H{"nome": "Designer de interação", "descricao": "Para quem alinha tudo duas vezes.", "ordem": 9, "ativa": true})
	require.Equal(t, http.StatusCreated, r.status, r.Message)
	nova := dado[profissao](t, r)
	assert.Equal(t, "designer-de-interacao", nova.Slug)

	r = admin.pedir(http.MethodPut, "/api/v1/admin/profissoes/"+nova.ID, gin.H{"nome": "Designer", "ordem": 9, "ativa": false})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, "designer-de-interacao", dado[profissao](t, r).Slug, "o slug não muda (RN-048)")
	assert.Equal(t, "ERR_SLUG_EM_USO", admin.pedir(http.MethodPost, "/api/v1/admin/profissoes", gin.H{"nome": "DevOps", "ordem": 1, "ativa": true}).codigo())
	require.Equal(t, http.StatusOK, admin.pedir(http.MethodDelete, "/api/v1/admin/profissoes/"+nova.ID, nil).status)
}

// RN-014: o cadastro de produtos é só do admin.
func TestCadastroDeProdutosExigeAdmin(t *testing.T) {
	l, _ := novoAdmin(t)
	cliente := l.cadastrar("Lucas Lima", "lucas@exemplo.com", senhaBoa)
	assert.Equal(t, http.StatusForbidden, cliente.pedir(http.MethodGet, "/api/v1/admin/produtos", nil).status)
	assert.Equal(t, http.StatusForbidden, cliente.pedir(http.MethodPost, "/api/v1/admin/kits", gin.H{}).status)
	assert.Equal(t, http.StatusUnauthorized, l.navegador().pedir(http.MethodGet, "/api/v1/admin/profissoes", nil).status)
}
