package main

import (
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type botaoRecebido struct {
	Rotulo  string  `json:"rotulo"`
	Destino string  `json:"destino"`
	Ref     *string `json:"ref"`
	Href    string  `json:"href"`
}

type bannerNoArRecebido struct {
	ID           string          `json:"id"`
	Titulo       string          `json:"titulo"`
	Botoes       []botaoRecebido `json:"botoes"`
	Produto      *cardRecebido   `json:"produto"`
	LinhasPrevia []string        `json:"linhas_previa"`
	Legenda      *string         `json:"legenda"`
	Cupom        *struct {
		Codigo     string  `json:"codigo"`
		Tipo       string  `json:"tipo"`
		Percentual *string `json:"percentual"`
	} `json:"cupom"`
}

type bannerDoAdminRecebido struct {
	ID       string `json:"id"`
	Titulo   string `json:"titulo"`
	Ativo    bool   `json:"ativo"`
	Ordem    int    `json:"ordem"`
	Situacao string `json:"situacao"`
}

const hoje = "2006-01-02"

// banner monta o corpo do cadastro com o padrão de um banner que leva ao catálogo, valendo hoje.
func banner(titulo string, mudar func(gin.H)) gin.H {
	b := gin.H{
		"titulo": titulo, "fundo": "ESCURO", "ativo": true,
		"botao":     gin.H{"rotulo": "Ver catálogo", "destino": "CATALOGO"},
		"valido_de": time.Now().AddDate(0, 0, -1).Format(hoje),
	}
	if mudar != nil {
		mudar(b)
	}
	return b
}

func (n *navegador) criarBanner(corpo gin.H) bannerDoAdminRecebido {
	n.loja.t.Helper()
	r := n.pedir(http.MethodPost, "/api/v1/admin/banners", corpo)
	require.Equalf(n.loja.t, http.StatusCreated, r.status, "%s %s %s", r.codigo(), r.Message, string(r.Data))
	return dado[bannerDoAdminRecebido](n.loja.t, r)
}

func bannersNoAr(t *testing.T, l *loja) []bannerNoArRecebido {
	t.Helper()
	return itens[bannerNoArRecebido](t, l.navegador().pedir(http.MethodGet, "/api/v1/banners", nil))
}

func titulos(banners []bannerNoArRecebido) []string {
	saida := make([]string, 0, len(banners))
	for _, b := range banners {
		saida = append(saida, b.Titulo)
	}
	return saida
}

func idDoProduto(t *testing.T, l *loja, slug string) string {
	t.Helper()
	for _, c := range itens[cardRecebido](t, l.navegador().pedir(http.MethodGet, "/api/v1/produtos", nil)) {
		if c.Slug == slug {
			return c.ID
		}
	}
	t.Fatalf("produto %q fora da vitrine", slug)
	return ""
}

// RN-170 e RN-175: o seed põe o hero de sempre como primeiro banner, já resolvido para a home.
func TestHeroDoSeedNoCarrossel(t *testing.T) {
	l, _ := novaVitrine(t)
	banners := bannersNoAr(t, l)
	require.Len(t, banners, 1)
	hero := banners[0]
	assert.Equal(t, "Seu quarto,\nversão 2.0.", hero.Titulo)
	require.Len(t, hero.Botoes, 2)
	assert.Equal(t, "/catalogo", hero.Botoes[0].Href)
	assert.Equal(t, "/monte-sua-placa", hero.Botoes[1].Href)
	require.NotNil(t, hero.Produto)
	assert.Equal(t, "http-200-ok", hero.Produto.Slug)
	assert.Positive(t, hero.Produto.PrecoAPartirDeCentavos, "o preço vem do servidor (RN-172)")
	assert.Equal(t, "Set-Cookie: café=passado-na-hora", hero.LinhasPrevia[3], "as linhas próprias do banner")
}

// RN-171 a RN-173: destino só interno e conferido, produto e cupom resolvidos pelo servidor.
func TestCadastroDeBanners(t *testing.T) {
	l, admin := novoAdmin(t)
	black := admin.criarCupom(cupom("black15", func(c gin.H) { c["percentual"] = "15" }))
	devops := idDoProduto(t, l, "devops")

	b := admin.criarBanner(banner("Black Friday", func(b gin.H) {
		b["botao"] = gin.H{"rotulo": "Quero a minha", "destino": "PRODUTO", "ref": "devops"}
		b["produto_id"] = devops
		b["cupom_id"] = black.ID
	}))
	assert.Equal(t, 1, b.Ordem, "o novo entra depois do hero")
	assert.Equal(t, "NO_AR", b.Situacao)

	noAr := bannersNoAr(t, l)
	require.Len(t, noAr, 2)
	slide := noAr[1]
	assert.Equal(t, "/produto/devops", slide.Botoes[0].Href)
	require.NotNil(t, slide.Cupom)
	assert.Equal(t, "BLACK15", slide.Cupom.Codigo)
	assert.Equal(t, "15.00", *slide.Cupom.Percentual)
	require.NotNil(t, slide.Produto)
	assert.NotEmpty(t, slide.LinhasPrevia, "sem linhas próprias, a prévia usa as do produto")

	t.Run("destino fora da lista não existe", func(t *testing.T) {
		r := admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Fora", func(b gin.H) {
			b["botao"] = gin.H{"rotulo": "Ir", "destino": "URL", "ref": "https://exemplo.com"}
		}))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	})
	t.Run("destino que não está na vitrine", func(t *testing.T) {
		r := admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Sumiu", func(b gin.H) {
			b["botao"] = gin.H{"rotulo": "Ir", "destino": "PRODUTO", "ref": "nao-existe"}
		}))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
		assert.Contains(t, string(r.Data), "botao.ref")
	})
	t.Run("cupom automático não entra em banner", func(t *testing.T) {
		auto := admin.criarCupom(cupom("primeira", func(c gin.H) { c["aplicacao"] = "AUTOMATICA"; c["so_primeira_compra"] = true }))
		r := admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Auto", func(b gin.H) { b["cupom_id"] = auto.ID }))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
		assert.Contains(t, string(r.Data), "cupom_id")
	})
}

// RN-171 a RN-173: o banner sai do ar sozinho quando o produto, o cupom ou o período deixam de valer.
func TestBannerSaiDoArSozinho(t *testing.T) {
	l, admin := novoAdmin(t)
	relampago := admin.criarCupom(cupom("relampago", nil))
	admin.criarBanner(banner("Com produto", func(b gin.H) {
		b["produto_id"] = idDoProduto(t, l, "cafe-loop")
	}))
	admin.criarBanner(banner("Com cupom", func(b gin.H) { b["cupom_id"] = relampago.ID }))
	admin.criarBanner(banner("Amanhã", func(b gin.H) { b["valido_de"] = time.Now().AddDate(0, 0, 2).Format(hoje) }))
	assert.Equal(t, []string{"Seu quarto,\nversão 2.0.", "Com produto", "Com cupom"}, titulos(bannersNoAr(t, l)))

	l.alterar(`UPDATE produto SET status = 'INATIVO' WHERE slug = 'cafe-loop'`)
	admin.pedir(http.MethodPost, "/api/v1/admin/cupons/"+relampago.ID+"/desativar", nil)
	assert.Equal(t, []string{"Seu quarto,\nversão 2.0."}, titulos(bannersNoAr(t, l)))

	situacoes := map[string]string{}
	for _, b := range itens[bannerDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/banners", nil)) {
		situacoes[b.Titulo] = b.Situacao
	}
	assert.Equal(t, "FORA_DA_VITRINE", situacoes["Com produto"])
	assert.Equal(t, "FORA_DA_VITRINE", situacoes["Com cupom"])
	assert.Equal(t, "AGENDADO", situacoes["Amanhã"])
}

// RN-170: no máximo 6 ativos, inclusive com duas abas ativando ao mesmo tempo.
func TestLimiteDeBannersAtivos(t *testing.T) {
	l, admin := novoAdmin(t)
	for i := range 4 {
		admin.criarBanner(banner(string(rune('A'+i)), nil))
	}
	// Hero + 4 = 5 ativos. Duas criações simultâneas: só uma cabe.
	var grupo sync.WaitGroup
	status := make([]int, 2)
	for i := range 2 {
		grupo.Add(1)
		go func() {
			defer grupo.Done()
			status[i] = admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Simultâneo", nil)).status
		}()
	}
	grupo.Wait()
	assert.ElementsMatch(t, []int{http.StatusCreated, http.StatusConflict}, status)

	r := admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Sétimo", nil))
	assert.Equal(t, http.StatusConflict, r.status)
	assert.Equal(t, "ERR_LIMITE_DE_BANNERS", r.codigo())

	inativo := admin.criarBanner(banner("Sétimo, inativo", func(b gin.H) { b["ativo"] = false }))
	assert.Equal(t, "INATIVO", inativo.Situacao, "inativo não conta no limite")
	assert.Len(t, bannersNoAr(t, l), 6)
}

// A ordem cita todos os banners; excluir tira do carrossel e do cadastro.
func TestOrdemEExclusaoDeBanners(t *testing.T) {
	l, admin := novoAdmin(t)
	b := admin.criarBanner(banner("Black Friday", nil))
	lista := itens[bannerDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/banners", nil))
	require.Len(t, lista, 2)
	hero := lista[0]

	r := admin.pedir(http.MethodPut, "/api/v1/admin/banners/ordem", gin.H{"ids": []string{b.ID}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status, "lista parcial é recusada")

	nova := itens[bannerDoAdminRecebido](t, admin.pedir(http.MethodPut, "/api/v1/admin/banners/ordem", gin.H{"ids": []string{b.ID, hero.ID}}))
	assert.Equal(t, b.ID, nova[0].ID)
	assert.Equal(t, []string{"Black Friday", "Seu quarto,\nversão 2.0."}, titulos(bannersNoAr(t, l)))

	r = admin.pedir(http.MethodDelete, "/api/v1/admin/banners/"+b.ID, nil)
	require.Equal(t, http.StatusOK, r.status)
	assert.Equal(t, http.StatusNotFound, admin.pedir(http.MethodGet, "/api/v1/admin/banners/"+b.ID, nil).status)
	assert.Len(t, bannersNoAr(t, l), 1)

	var eventos int
	require.NoError(t, l.consultar(`SELECT count(*) FROM evento_auditoria WHERE entidade = 'banner'`).Scan(&eventos))
	assert.GreaterOrEqual(t, eventos, 3, "criar, ordenar e excluir entram na trilha (RN-140)")
}
