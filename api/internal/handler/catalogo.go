package handler

import (
	"context"
	"net/http"
	"regexp"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// ServicoDeCatalogo é o que os handlers da vitrine chamam. Quem implementa é
// service/catalogo.Servico.
type ServicoDeCatalogo interface {
	Categorias(ctx context.Context) ([]domain.Categoria, error)
	Profissoes(ctx context.Context) ([]domain.Profissao, error)
	Cores(ctx context.Context) ([]domain.Cor, error)
	Paletas(ctx context.Context) ([]domain.PaletaDaVitrine, error)
	Produtos(ctx context.Context, filtro domain.FiltroDaVitrine) ([]domain.ProdutoResumo, error)
	Produto(ctx context.Context, slug string) (domain.Produto, error)
	Montador(ctx context.Context) (domain.Montador, error)
	Kits(ctx context.Context) ([]domain.Kit, error)
	Kit(ctx context.Context, slug string) (domain.Kit, error)
}

// CatalogoHandler atende as rotas públicas da vitrine (docs/api/endpoints.md#catálogo).
type CatalogoHandler struct {
	servico ServicoDeCatalogo
}

// NewCatalogoHandler monta os handlers da vitrine.
func NewCatalogoHandler(servico ServicoDeCatalogo) *CatalogoHandler {
	return &CatalogoHandler{servico: servico}
}

// Mesmo formato do CHECK da migração (RN-034). Filtro fora do formato nunca acharia nada, e
// recusar cedo evita consultar o banco com lixo.
var formatoDeSlug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// ---------- DTOs de resposta ----------

type listaResposta[T any] struct {
	Itens []T `json:"itens"`
}

type categoriaResposta struct {
	Slug               string                 `json:"slug"`
	Nome               string                 `json:"nome"`
	NomeCurto          string                 `json:"nome_curto"`
	Titulo             *string                `json:"titulo"`
	Comando            *string                `json:"comando"`
	Descricao          *string                `json:"descricao"`
	QuantidadeProdutos int                    `json:"quantidade_produtos"`
	Subcategorias      []subcategoriaResposta `json:"subcategorias"`
}

type subcategoriaResposta struct {
	Slug               string `json:"slug"`
	Nome               string `json:"nome"`
	NomeCurto          string `json:"nome_curto"`
	QuantidadeProdutos int    `json:"quantidade_produtos"`
}

type profissaoResposta struct {
	Slug               string  `json:"slug"`
	Nome               string  `json:"nome"`
	Descricao          *string `json:"descricao"`
	QuantidadeProdutos int     `json:"quantidade_produtos"`
}

type corResposta struct {
	Slug       string   `json:"slug"`
	Nome       string   `json:"nome"`
	Hex        string   `json:"hex"`
	Disponivel bool     `json:"disponivel"`
	Materiais  []string `json:"materiais"`
}

type paletaResposta struct {
	Slug             string   `json:"slug"`
	Nome             string   `json:"nome"`
	CorBase          string   `json:"cor_base"`
	CorTexto         string   `json:"cor_texto"`
	CorDestaque      string   `json:"cor_destaque"`
	CorRealce        string   `json:"cor_realce"`
	PermitidaEmPorta bool     `json:"permitida_em_porta"`
	DisponivelEm     []string `json:"disponivel_em"`
}

type acabamentoResumoResposta struct {
	Slug string `json:"slug"`
	Nome string `json:"nome"`
}

type produtoResumoResposta struct {
	ID                     string                    `json:"id"`
	Slug                   string                    `json:"slug"`
	Titulo                 string                    `json:"titulo"`
	Tipo                   string                    `json:"tipo"`
	TipoRotulo             string                    `json:"tipo_rotulo"`
	Categoria              string                    `json:"categoria"`
	Subcategoria           *string                   `json:"subcategoria"`
	LinhasPrevia           []string                  `json:"linhas_previa"`
	Ilustracao             *string                   `json:"ilustracao"`
	Acabamento             *acabamentoResumoResposta `json:"acabamento"`
	PaletaPadrao           *string                   `json:"paleta_padrao"`
	Paletas                []string                  `json:"paletas"`
	PrecoAPartirDeCentavos int64                     `json:"preco_a_partir_de_centavos"`
	// PrecoPixAPartirDeCentavos é o "a partir de" no Pix (RN-086).
	PrecoPixAPartirDeCentavos int64    `json:"preco_pix_a_partir_de_centavos"`
	QuantidadeOpcoes          int      `json:"quantidade_opcoes"`
	Disponibilidade           string   `json:"disponibilidade"`
	PrevisaoTexto             *string  `json:"previsao_texto"`
	Selo                      *string  `json:"selo"`
	Profissoes                []string `json:"profissoes"`
}

type opcaoResposta struct {
	ID            string  `json:"id"`
	Tipo          string  `json:"tipo"`
	Nivel         *string `json:"nivel"`
	Nome          string  `json:"nome"`
	Descricao     *string `json:"descricao"`
	MedidaTexto   *string `json:"medida_texto"`
	PrecoCentavos int64   `json:"preco_centavos"`
	// O preço no Pix e até quantas vezes a opção sai sem juros (RN-085, RN-086).
	PrecoPixCentavos int64  `json:"preco_pix_centavos"`
	ParcelasSemJuros int    `json:"parcelas_sem_juros"`
	LarguraMm        *int32 `json:"largura_mm"`
	AlturaMm         *int32 `json:"altura_mm"`
	MaxCaracteres    *int32 `json:"max_caracteres"`
	Recomendada      bool   `json:"recomendada"`
}

type materialResposta struct {
	Slug              string `json:"slug"`
	Nome              string `json:"nome"`
	Rotulo            string `json:"rotulo"`
	Dica              string `json:"dica"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	Padrao            bool   `json:"padrao"`
}

type paletaOferecidaResposta struct {
	Slug      string   `json:"slug"`
	Materiais []string `json:"materiais"`
}

type especificacaoResposta struct {
	Rotulo string `json:"rotulo"`
	Valor  string `json:"valor"`
}

type personalizacaoResposta struct {
	Ativa         bool    `json:"ativa"`
	Obrigatoria   bool    `json:"obrigatoria"`
	Rotulo        *string `json:"rotulo"`
	Exemplo       *string `json:"exemplo"`
	Modelo        *string `json:"modelo"`
	Padrao        *string `json:"padrao"`
	MaxCaracteres *int32  `json:"max_caracteres"`
}

type produtoResposta struct {
	produtoResumoResposta
	Descricao         string                    `json:"descricao"`
	DiasProducao      int32                     `json:"dias_producao"`
	Opcoes            []opcaoResposta           `json:"opcoes"`
	Materiais         []materialResposta        `json:"materiais"`
	PaletasOferecidas []paletaOferecidaResposta `json:"paletas_oferecidas"`
	Especificacoes    []especificacaoResposta   `json:"especificacoes"`
	Personalizacao    personalizacaoResposta    `json:"personalizacao"`
	CuponsDestaque    []cupomEmDestaqueResposta `json:"cupons_destaque"`
}

// cupomEmDestaqueResposta é o "Use o cupom X" da página do produto (RN-065).
type cupomEmDestaqueResposta struct {
	Codigo string `json:"codigo"`
	Texto  string `json:"texto"`
}

type formatoResposta struct {
	Slug               string `json:"slug"`
	Nome               string `json:"nome"`
	LarguraMm          int32  `json:"largura_mm"`
	AlturaMm           int32  `json:"altura_mm"`
	Arredondado        bool   `json:"arredondado"`
	MaxLinhas          int32  `json:"max_linhas"`
	MaxCaracteresLinha int32  `json:"max_caracteres_linha"`
	AcrescimoCentavos  int64  `json:"acrescimo_centavos"`
}

type acabamentoResposta struct {
	Slug              string `json:"slug"`
	Nome              string `json:"nome"`
	Dica              string `json:"dica"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
}

type materialDoMontadorResposta struct {
	Slug              string `json:"slug"`
	Nome              string `json:"nome"`
	Rotulo            string `json:"rotulo"`
	Dica              string `json:"dica"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
}

type fraseResposta struct {
	Slug   string   `json:"slug"`
	Grupo  string   `json:"grupo"`
	Linhas []string `json:"linhas"`
}

type montadorResposta struct {
	PrecoBaseCentavos int64                        `json:"preco_base_centavos"`
	DiasProducao      int32                        `json:"dias_producao"`
	FrasePropria      frasePropriaResposta         `json:"frase_propria"`
	Formatos          []formatoResposta            `json:"formatos"`
	Acabamentos       []acabamentoResposta         `json:"acabamentos"`
	Materiais         []materialDoMontadorResposta `json:"materiais"`
	Frases            []fraseResposta              `json:"frases"`
	Padroes           padroesResposta              `json:"padroes"`
}

type frasePropriaResposta struct {
	MaxLinhas     int32 `json:"max_linhas"`
	MaxCaracteres int32 `json:"max_caracteres"`
}

type padroesResposta struct {
	Formato     string `json:"formato"`
	Acabamento  string `json:"acabamento"`
	Material    string `json:"material"`
	CorBase     string `json:"cor_base"`
	CorTexto    string `json:"cor_texto"`
	CorDestaque string `json:"cor_destaque"`
	Frase       string `json:"frase"`
}

type itemDoKitResposta struct {
	ProdutoID    string                    `json:"produto_id"`
	ProdutoSlug  string                    `json:"produto_slug"`
	Titulo       string                    `json:"titulo"`
	Tipo         string                    `json:"tipo"`
	Ilustracao   *string                   `json:"ilustracao"`
	LinhasPrevia []string                  `json:"linhas_previa"`
	Acabamento   *acabamentoResumoResposta `json:"acabamento"`
	OpcaoID      string                    `json:"opcao_id"`
	OpcaoTipo    string                    `json:"opcao_tipo"`
	OpcaoNome    string                    `json:"opcao_nome"`
	Quantidade   int32                     `json:"quantidade"`
}

type kitResposta struct {
	ID                  string              `json:"id"`
	Slug                string              `json:"slug"`
	Titulo              string              `json:"titulo"`
	Chamada             string              `json:"chamada"`
	Descricao           string              `json:"descricao"`
	PrecoCentavos       int64               `json:"preco_centavos"`
	PrecoPixCentavos    int64               `json:"preco_pix_centavos"`
	ParcelasSemJuros    int                 `json:"parcelas_sem_juros"`
	PrecoAvulsoCentavos int64               `json:"preco_avulso_centavos"`
	EconomiaCentavos    int64               `json:"economia_centavos"`
	DiasProducao        int32               `json:"dias_producao"`
	PaletaPadrao        string              `json:"paleta_padrao"`
	Paletas             []string            `json:"paletas"`
	Itens               []itemDoKitResposta `json:"itens"`
}

// ---------- Handlers ----------

// Categorias atende GET /categorias.
func (h *CatalogoHandler) Categorias(c *gin.Context) {
	categorias, err := h.servico.Categorias(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]categoriaResposta, 0, len(categorias))
	for _, cat := range categorias {
		subs := make([]subcategoriaResposta, 0, len(cat.Subcategorias))
		for _, s := range cat.Subcategorias {
			subs = append(subs, subcategoriaResposta{Slug: s.Slug, Nome: s.Nome, NomeCurto: s.NomeCurto, QuantidadeProdutos: s.QuantidadeProdutos})
		}
		itens = append(itens, categoriaResposta{
			Slug: cat.Slug, Nome: cat.Nome, NomeCurto: cat.NomeCurto,
			Titulo: ponteiroOuNulo(cat.Titulo), Comando: ponteiroOuNulo(cat.Comando), Descricao: ponteiroOuNulo(cat.Descricao),
			QuantidadeProdutos: cat.QuantidadeProdutos, Subcategorias: subs,
		})
	}
	Sucesso(c, http.StatusOK, "Categorias listadas", listaResposta[categoriaResposta]{Itens: itens})
}

// Profissoes atende GET /profissoes.
func (h *CatalogoHandler) Profissoes(c *gin.Context) {
	profissoes, err := h.servico.Profissoes(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]profissaoResposta, 0, len(profissoes))
	for _, p := range profissoes {
		itens = append(itens, profissaoResposta{Slug: p.Slug, Nome: p.Nome, Descricao: ponteiroOuNulo(p.Descricao), QuantidadeProdutos: p.QuantidadeProdutos})
	}
	Sucesso(c, http.StatusOK, "Profissões listadas", listaResposta[profissaoResposta]{Itens: itens})
}

// Cores atende GET /cores.
func (h *CatalogoHandler) Cores(c *gin.Context) {
	cores, err := h.servico.Cores(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]corResposta, 0, len(cores))
	for _, cor := range cores {
		itens = append(itens, corResposta{Slug: cor.Slug, Nome: cor.Nome, Hex: cor.Hex, Disponivel: cor.Disponivel, Materiais: listaOuVazia(cor.Materiais)})
	}
	Sucesso(c, http.StatusOK, "Cores listadas", listaResposta[corResposta]{Itens: itens})
}

// Paletas atende GET /paletas.
func (h *CatalogoHandler) Paletas(c *gin.Context) {
	paletas, err := h.servico.Paletas(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]paletaResposta, 0, len(paletas))
	for _, p := range paletas {
		itens = append(itens, paletaResposta{
			Slug: p.Slug, Nome: p.Nome, CorBase: p.CorBase, CorTexto: p.CorTexto, CorDestaque: p.CorDestaque, CorRealce: p.CorRealce,
			PermitidaEmPorta: p.PermitidaEmPorta, DisponivelEm: listaOuVazia(p.DisponivelEm),
		})
	}
	Sucesso(c, http.StatusOK, "Paletas listadas", listaResposta[paletaResposta]{Itens: itens})
}

// filtroDTO são os filtros de GET /produtos, todos opcionais.
type filtroDTO struct {
	Categoria    string `form:"categoria"`
	Subcategoria string `form:"subcategoria"`
	Profissao    string `form:"profissao"`
	Busca        string `form:"busca"`
}

// Produtos atende GET /produtos.
func (h *CatalogoHandler) Produtos(c *gin.Context) {
	var dto filtroDTO
	if err := c.ShouldBindQuery(&dto); err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"filtro": "Filtro inválido"}})
		return
	}
	campos := map[string]string{}
	for nome, valor := range map[string]string{"categoria": dto.Categoria, "subcategoria": dto.Subcategoria, "profissao": dto.Profissao} {
		if valor != "" && !formatoDeSlug.MatchString(valor) {
			campos[nome] = "Valor inválido"
		}
	}
	if dto.Busca != "" {
		if tamanho := domain.TamanhoDaBusca(dto.Busca); tamanho < domain.BuscaMinCaracteres || tamanho > domain.BuscaMaxCaracteres {
			campos["busca"] = "Digite de 2 a 60 caracteres"
		}
	}
	if len(campos) > 0 {
		Erro(c, &domain.ErroDeValidacao{Campos: campos})
		return
	}

	produtos, err := h.servico.Produtos(c.Request.Context(), domain.FiltroDaVitrine{
		Categoria: dto.Categoria, Subcategoria: dto.Subcategoria, Profissao: dto.Profissao, Busca: domain.NormalizarBusca(dto.Busca),
	})
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]produtoResumoResposta, 0, len(produtos))
	for _, p := range produtos {
		itens = append(itens, resumoResposta(p))
	}
	Sucesso(c, http.StatusOK, "Produtos listados", listaResposta[produtoResumoResposta]{Itens: itens})
}

// Produto atende GET /produtos/:slug.
func (h *CatalogoHandler) Produto(c *gin.Context) {
	slug := c.Param("slug")
	if !formatoDeSlug.MatchString(slug) {
		// Slug fora do formato não existe: mesma resposta do inexistente.
		Erro(c, domain.ErrProdutoNaoEncontrado)
		return
	}
	p, err := h.servico.Produto(c.Request.Context(), slug)
	if err != nil {
		Erro(c, err)
		return
	}
	opcoes := make([]opcaoResposta, 0, len(p.Opcoes))
	for _, o := range p.Opcoes {
		opcoes = append(opcoes, opcaoResposta{
			ID: o.ID.String(), Tipo: o.Tipo, Nivel: ponteiroOuNulo(o.Nivel), Nome: o.Nome,
			Descricao: ponteiroOuNulo(o.Descricao), MedidaTexto: ponteiroOuNulo(o.MedidaTexto), PrecoCentavos: o.PrecoCentavos,
			PrecoPixCentavos: domain.PrecoNoPix(o.PrecoCentavos), ParcelasSemJuros: domain.ParcelasSemJuros(o.PrecoCentavos),
			LarguraMm: inteiroOuNulo(o.LarguraMm), AlturaMm: inteiroOuNulo(o.AlturaMm), MaxCaracteres: inteiroOuNulo(o.MaxCaracteres),
			Recomendada: o.Recomendada,
		})
	}
	materiais := make([]materialResposta, 0, len(p.Materiais))
	for _, m := range p.Materiais {
		materiais = append(materiais, materialResposta{Slug: m.Slug, Nome: m.Nome, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos, Padrao: m.Padrao})
	}
	oferecidas := make([]paletaOferecidaResposta, 0, len(p.PaletasOferecidas))
	for _, o := range p.PaletasOferecidas {
		oferecidas = append(oferecidas, paletaOferecidaResposta{Slug: o.Slug, Materiais: o.Materiais})
	}
	especificacoes := make([]especificacaoResposta, 0, len(p.Especificacoes))
	for _, e := range p.Especificacoes {
		especificacoes = append(especificacoes, especificacaoResposta{Rotulo: e.Rotulo, Valor: e.Valor})
	}
	destaques := make([]cupomEmDestaqueResposta, 0, len(p.CuponsDestaque))
	for _, d := range p.CuponsDestaque {
		destaques = append(destaques, cupomEmDestaqueResposta(d))
	}
	pz := p.Personalizacao
	Sucesso(c, http.StatusOK, "Produto encontrado", produtoResposta{
		CuponsDestaque:        destaques,
		produtoResumoResposta: resumoResposta(p.ProdutoResumo),
		Descricao:             p.Descricao,
		DiasProducao:          p.DiasProducao,
		Opcoes:                opcoes,
		Materiais:             materiais,
		PaletasOferecidas:     oferecidas,
		Especificacoes:        especificacoes,
		Personalizacao: personalizacaoResposta{
			Ativa: pz.Ativa, Obrigatoria: pz.Obrigatoria, Rotulo: ponteiroOuNulo(pz.Rotulo), Exemplo: ponteiroOuNulo(pz.Exemplo),
			Modelo: ponteiroOuNulo(pz.Modelo), Padrao: ponteiroOuNulo(pz.Padrao), MaxCaracteres: inteiroOuNulo(pz.MaxCaracteres),
		},
	})
}

// Montador atende GET /montador.
func (h *CatalogoHandler) Montador(c *gin.Context) {
	m, err := h.servico.Montador(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	resposta := montadorResposta{
		PrecoBaseCentavos: m.PrecoBaseCentavos, DiasProducao: m.DiasProducao,
		FrasePropria: frasePropriaResposta{MaxLinhas: m.FrasePropriaMaxLinhas, MaxCaracteres: m.FrasePropriaMaxCaracteres},
		Formatos:     make([]formatoResposta, 0, len(m.Formatos)), Acabamentos: make([]acabamentoResposta, 0, len(m.Acabamentos)),
		Materiais: make([]materialDoMontadorResposta, 0, len(m.Materiais)), Frases: make([]fraseResposta, 0, len(m.Frases)),
		Padroes: padroesResposta{
			Formato: m.Padroes.Formato, Acabamento: m.Padroes.Acabamento, Material: m.Padroes.Material,
			CorBase: m.Padroes.CorBase, CorTexto: m.Padroes.CorTexto, CorDestaque: m.Padroes.CorDestaque, Frase: m.Padroes.Frase,
		},
	}
	for _, f := range m.Formatos {
		resposta.Formatos = append(resposta.Formatos, formatoResposta{
			Slug: f.Slug, Nome: f.Nome, LarguraMm: f.LarguraMm, AlturaMm: f.AlturaMm, Arredondado: f.Arredondado,
			MaxLinhas: f.MaxLinhas, MaxCaracteresLinha: f.MaxCaracteresLinha, AcrescimoCentavos: f.AcrescimoCentavos,
		})
	}
	for _, a := range m.Acabamentos {
		resposta.Acabamentos = append(resposta.Acabamentos, acabamentoResposta{Slug: a.Slug, Nome: a.Nome, Dica: a.Dica, AcrescimoCentavos: a.AcrescimoCentavos})
	}
	for _, mt := range m.Materiais {
		resposta.Materiais = append(resposta.Materiais, materialDoMontadorResposta{Slug: mt.Slug, Nome: mt.Nome, Rotulo: mt.Rotulo, Dica: mt.Dica, AcrescimoCentavos: mt.AcrescimoCentavos})
	}
	for _, f := range m.Frases {
		resposta.Frases = append(resposta.Frases, fraseResposta{Slug: f.Slug, Grupo: f.Grupo, Linhas: f.Linhas})
	}
	Sucesso(c, http.StatusOK, "Montador", resposta)
}

// Kits atende GET /kits.
func (h *CatalogoHandler) Kits(c *gin.Context) {
	kits, err := h.servico.Kits(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]kitResposta, 0, len(kits))
	for _, k := range kits {
		itens = append(itens, kitResp(k))
	}
	Sucesso(c, http.StatusOK, "Kits listados", listaResposta[kitResposta]{Itens: itens})
}

// Kit atende GET /kits/:slug.
func (h *CatalogoHandler) Kit(c *gin.Context) {
	slug := c.Param("slug")
	if !formatoDeSlug.MatchString(slug) {
		Erro(c, domain.ErrKitNaoEncontrado)
		return
	}
	k, err := h.servico.Kit(c.Request.Context(), slug)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Kit encontrado", kitResp(k))
}

func resumoResposta(p domain.ProdutoResumo) produtoResumoResposta {
	var acabamento *acabamentoResumoResposta
	if p.Acabamento != nil {
		acabamento = &acabamentoResumoResposta{Slug: p.Acabamento.Slug, Nome: p.Acabamento.Nome}
	}
	return produtoResumoResposta{
		ID: p.ID.String(), Slug: p.Slug, Titulo: p.Titulo, Tipo: p.Tipo, TipoRotulo: p.TipoRotulo,
		Categoria: p.Categoria, Subcategoria: ponteiroOuNulo(p.Subcategoria), LinhasPrevia: listaOuVazia(p.LinhasPrevia),
		Ilustracao: ponteiroOuNulo(p.Ilustracao), Acabamento: acabamento, PaletaPadrao: ponteiroOuNulo(p.PaletaPadrao),
		Paletas: listaOuVazia(p.Paletas), PrecoAPartirDeCentavos: p.PrecoAPartirDeCentavos, QuantidadeOpcoes: p.QuantidadeOpcoes,
		PrecoPixAPartirDeCentavos: domain.PrecoNoPix(p.PrecoAPartirDeCentavos),
		Disponibilidade:           p.Disponibilidade, PrevisaoTexto: ponteiroOuNulo(p.PrevisaoTexto), Selo: ponteiroOuNulo(p.Selo),
		Profissoes: listaOuVazia(p.Profissoes),
	}
}

func kitResp(k domain.Kit) kitResposta {
	itens := make([]itemDoKitResposta, 0, len(k.Itens))
	for _, i := range k.Itens {
		var acabamento *acabamentoResumoResposta
		if i.AcabamentoSlug != "" {
			acabamento = &acabamentoResumoResposta{Slug: i.AcabamentoSlug, Nome: i.AcabamentoNome}
		}
		itens = append(itens, itemDoKitResposta{
			ProdutoID: i.ProdutoID.String(), ProdutoSlug: i.ProdutoSlug, Titulo: i.ProdutoTitulo, Tipo: i.ProdutoTipo,
			Ilustracao: ponteiroOuNulo(i.Ilustracao), LinhasPrevia: listaOuVazia(i.LinhasPrevia), Acabamento: acabamento,
			OpcaoID: i.OpcaoID.String(), OpcaoTipo: i.OpcaoTipo, OpcaoNome: i.OpcaoNome, Quantidade: i.Quantidade,
		})
	}
	return kitResposta{
		ID: k.ID.String(), Slug: k.Slug, Titulo: k.Titulo, Chamada: k.Chamada, Descricao: k.Descricao,
		PrecoCentavos: k.PrecoCentavos, PrecoAvulsoCentavos: k.PrecoAvulsoCentavos,
		PrecoPixCentavos: domain.PrecoNoPix(k.PrecoCentavos), ParcelasSemJuros: domain.ParcelasSemJuros(k.PrecoCentavos), EconomiaCentavos: k.EconomiaCentavos,
		DiasProducao: k.DiasProducao, PaletaPadrao: k.PaletaPadrao, Paletas: listaOuVazia(k.Paletas), Itens: itens,
	}
}

// inteiroOuNulo: no catálogo, zero é "não informado" (medida, limite), e sai null no JSON.
func inteiroOuNulo(valor int32) *int32 {
	if valor == 0 {
		return nil
	}
	return &valor
}

// listaOuVazia garante [] no JSON, e nunca null, para o front não tratar dois casos.
func listaOuVazia(lista []string) []string {
	if lista == nil {
		return []string{}
	}
	return lista
}
