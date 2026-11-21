package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/produtos"
)

// ServicoDeProdutos é o que os handlers do cadastro de produtos, kits e profissões chamam. Quem
// implementa é service/produtos.Servico.
type ServicoDeProdutos interface {
	Produtos(ctx context.Context, f domain.FiltroDoAdmin) (produtos.ListaDeProdutos, error)
	Produto(ctx context.Context, id uuid.UUID) (domain.ProdutoDoAdmin, error)
	CriarProduto(ctx context.Context, autor domain.AutorDaEscrita, n produtos.NovoProduto) (domain.ProdutoDoAdmin, error)
	AtualizarProduto(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoProduto) (domain.ProdutoDoAdmin, error)
	Publicar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error)
	Inativar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error)
	AtualizarVitrine(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, a produtos.AlteracaoDaVitrine) (domain.ProdutoDoAdmin, error)
	Duplicar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error)
	ExcluirProduto(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Kits(ctx context.Context) ([]domain.KitDoAdmin, error)
	Kit(ctx context.Context, id uuid.UUID) (domain.KitDoAdmin, error)
	CriarKit(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoKit) (domain.KitDoAdmin, error)
	AtualizarKit(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoKit) (domain.KitDoAdmin, error)
	ExcluirKit(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Profissoes(ctx context.Context) ([]domain.ProfissaoDoAdmin, error)
	CriarProfissao(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaProfissao) (domain.ProfissaoDoAdmin, error)
	AtualizarProfissao(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaProfissao) (domain.ProfissaoDoAdmin, error)
	ExcluirProfissao(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error
}

// ProdutosHandler atende o cadastro de produtos, kits e profissões do admin
// (docs/api/endpoints.md#admin-produtos-kits-e-profissões). O papel ADMIN é exigido no grupo.
type ProdutosHandler struct {
	servico ServicoDeProdutos
}

// NewProdutosHandler monta os handlers do cadastro.
func NewProdutosHandler(servico ServicoDeProdutos) *ProdutosHandler {
	return &ProdutosHandler{servico: servico}
}

func texto(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func numero(p *int32) int32 {
	if p == nil {
		return 0
	}
	return *p
}

// ---------- DTOs do produto ----------

// Como no módulo 4, o binding só limita tamanho: quem confere vazio, faixa e coerência é o
// domínio, que devolve todos os campos errados de uma vez.
type opcaoDTO struct {
	ID                      *string `json:"id" binding:"omitempty,uuid"`
	Tipo                    string  `json:"tipo" binding:"max=10"`
	Nivel                   *string `json:"nivel" binding:"omitempty,max=10"`
	Nome                    string  `json:"nome" binding:"max=60"`
	Descricao               *string `json:"descricao" binding:"omitempty,max=300"`
	MedidaTexto             *string `json:"medida_texto" binding:"omitempty,max=60"`
	PrecoCentavos           int64   `json:"preco_centavos"`
	LarguraMm               *int32  `json:"largura_mm"`
	AlturaMm                *int32  `json:"altura_mm"`
	ProfundidadeMm          *int32  `json:"profundidade_mm"`
	PesoG                   *int32  `json:"peso_g"`
	EmbalagemLarguraMm      *int32  `json:"embalagem_largura_mm"`
	EmbalagemAlturaMm       *int32  `json:"embalagem_altura_mm"`
	EmbalagemProfundidadeMm *int32  `json:"embalagem_profundidade_mm"`
	PesoEmbaladoG           *int32  `json:"peso_embalado_g"`
	FilamentoG              *int32  `json:"filamento_g"`
	ImpressaoMin            *int32  `json:"impressao_min"`
	MaxCaracteres           *int32  `json:"max_caracteres"`
	Recomendada             bool    `json:"recomendada"`
	Ativa                   bool    `json:"ativa"`
}

type materialDoProdutoDTO struct {
	Material          string `json:"material" binding:"max=40"`
	Rotulo            string `json:"rotulo" binding:"max=60"`
	Dica              string `json:"dica" binding:"max=200"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	Padrao            bool   `json:"padrao"`
}

type especificacaoDTO struct {
	Rotulo string `json:"rotulo" binding:"max=40"`
	Valor  string `json:"valor" binding:"max=300"`
}

type personalizacaoDTO struct {
	Ativa         bool    `json:"ativa"`
	Obrigatoria   bool    `json:"obrigatoria"`
	Rotulo        *string `json:"rotulo" binding:"omitempty,max=60"`
	Exemplo       *string `json:"exemplo" binding:"omitempty,max=60"`
	Modelo        *string `json:"modelo" binding:"omitempty,max=80"`
	Padrao        *string `json:"padrao" binding:"omitempty,max=120"`
	MaxCaracteres *int32  `json:"max_caracteres"`
}

type modelo3DDTO struct {
	Origem  *string `json:"origem" binding:"omitempty,max=20"`
	Licenca *string `json:"licenca" binding:"omitempty,max=200"`
	URL     *string `json:"url" binding:"omitempty,max=500"`
}

type produtoDTO struct {
	Slug            string                 `json:"slug" binding:"max=80"`
	Titulo          string                 `json:"titulo" binding:"max=120"`
	TipoRotulo      string                 `json:"tipo_rotulo" binding:"max=60"`
	Tipo            string                 `json:"tipo" binding:"max=10"`
	Ilustracao      *string                `json:"ilustracao" binding:"omitempty,max=40"`
	Categoria       string                 `json:"categoria" binding:"max=80"`
	Subcategoria    *string                `json:"subcategoria" binding:"omitempty,max=80"`
	Descricao       *string                `json:"descricao" binding:"omitempty,max=2000"`
	LinhasPrevia    []string               `json:"linhas_previa" binding:"required,max=8,dive,max=40"`
	Acabamento      *string                `json:"acabamento" binding:"omitempty,max=80"`
	PaletaPadrao    *string                `json:"paleta_padrao" binding:"omitempty,max=80"`
	Selo            *string                `json:"selo" binding:"omitempty,max=30"`
	Visivel         bool                   `json:"visivel"`
	Disponibilidade string                 `json:"disponibilidade" binding:"max=10"`
	PrevisaoTexto   *string                `json:"previsao_texto" binding:"omitempty,max=40"`
	DiasProducao    *int32                 `json:"dias_producao"`
	Ordem           int32                  `json:"ordem"`
	Personalizacao  personalizacaoDTO      `json:"personalizacao" binding:"required"`
	Modelo3D        modelo3DDTO            `json:"modelo_3d" binding:"required"`
	Opcoes          []opcaoDTO             `json:"opcoes" binding:"required,max=20,dive"`
	Materiais       []materialDoProdutoDTO `json:"materiais" binding:"required,max=10,dive"`
	Paletas         []string               `json:"paletas" binding:"required,max=20,dive,max=80"`
	Profissoes      []string               `json:"profissoes" binding:"required,max=20,dive,max=80"`
	Especificacoes  []especificacaoDTO     `json:"especificacoes" binding:"required,max=20,dive"`
}

func dadosDoProduto(d produtoDTO) domain.DadosDoProduto {
	p := d.Personalizacao
	dados := domain.DadosDoProduto{
		Slug: d.Slug, Titulo: d.Titulo, TipoRotulo: d.TipoRotulo, Tipo: d.Tipo, Ilustracao: texto(d.Ilustracao),
		Categoria: d.Categoria, Subcategoria: texto(d.Subcategoria), Descricao: texto(d.Descricao),
		LinhasPrevia: d.LinhasPrevia, Acabamento: texto(d.Acabamento), PaletaPadrao: texto(d.PaletaPadrao),
		Selo: texto(d.Selo), Visivel: d.Visivel, Disponibilidade: d.Disponibilidade, PrevisaoTexto: texto(d.PrevisaoTexto),
		DiasProducao: numero(d.DiasProducao), Ordem: d.Ordem,
		Personalizacao: domain.Personalizacao{
			Ativa: p.Ativa, Obrigatoria: p.Obrigatoria, Rotulo: texto(p.Rotulo), Exemplo: texto(p.Exemplo),
			Modelo: texto(p.Modelo), Padrao: texto(p.Padrao), MaxCaracteres: numero(p.MaxCaracteres),
		},
		Modelo3D: domain.Modelo3D{Origem: texto(d.Modelo3D.Origem), Licenca: texto(d.Modelo3D.Licenca), URL: texto(d.Modelo3D.URL)},
		Paletas:  d.Paletas, Profissoes: d.Profissoes,
	}
	for _, o := range d.Opcoes {
		opcao := domain.OpcaoDoAdmin{
			Tipo: o.Tipo, Nivel: texto(o.Nivel), Nome: o.Nome, Descricao: texto(o.Descricao), MedidaTexto: texto(o.MedidaTexto),
			PrecoCentavos: o.PrecoCentavos, LarguraMm: numero(o.LarguraMm), AlturaMm: numero(o.AlturaMm),
			ProfundidadeMm: numero(o.ProfundidadeMm), PesoG: numero(o.PesoG),
			EmbalagemLarguraMm: numero(o.EmbalagemLarguraMm), EmbalagemAlturaMm: numero(o.EmbalagemAlturaMm),
			EmbalagemProfundidadeMm: numero(o.EmbalagemProfundidadeMm), PesoEmbaladoG: numero(o.PesoEmbaladoG),
			FilamentoG: numero(o.FilamentoG), ImpressaoMin: numero(o.ImpressaoMin), MaxCaracteres: numero(o.MaxCaracteres),
			Recomendada: o.Recomendada, Ativa: o.Ativa,
		}
		if o.ID != nil {
			opcao.ID = uuid.MustParse(*o.ID)
		}
		dados.Opcoes = append(dados.Opcoes, opcao)
	}
	for _, m := range d.Materiais {
		dados.Materiais = append(dados.Materiais, domain.MaterialDaEdicao{Material: m.Material, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos, Padrao: m.Padrao})
	}
	for _, e := range d.Especificacoes {
		dados.Especificacoes = append(dados.Especificacoes, domain.Especificacao{Rotulo: e.Rotulo, Valor: e.Valor})
	}
	return dados
}

type opcaoDoAdminResposta struct {
	ID                      string  `json:"id"`
	Tipo                    string  `json:"tipo"`
	Nivel                   *string `json:"nivel"`
	Nome                    string  `json:"nome"`
	Descricao               *string `json:"descricao"`
	MedidaTexto             *string `json:"medida_texto"`
	PrecoCentavos           int64   `json:"preco_centavos"`
	LarguraMm               *int32  `json:"largura_mm"`
	AlturaMm                *int32  `json:"altura_mm"`
	ProfundidadeMm          *int32  `json:"profundidade_mm"`
	PesoG                   *int32  `json:"peso_g"`
	EmbalagemLarguraMm      *int32  `json:"embalagem_largura_mm"`
	EmbalagemAlturaMm       *int32  `json:"embalagem_altura_mm"`
	EmbalagemProfundidadeMm *int32  `json:"embalagem_profundidade_mm"`
	PesoEmbaladoG           *int32  `json:"peso_embalado_g"`
	FilamentoG              *int32  `json:"filamento_g"`
	ImpressaoMin            *int32  `json:"impressao_min"`
	MaxCaracteres           *int32  `json:"max_caracteres"`
	Recomendada             bool    `json:"recomendada"`
	Ativa                   bool    `json:"ativa"`
}

type kitQueUsaResposta struct {
	ID     string `json:"id"`
	Titulo string `json:"titulo"`
	Status string `json:"status"`
}

type produtoDoAdminResposta struct {
	ID              string                 `json:"id"`
	Slug            string                 `json:"slug"`
	SlugTravado     bool                   `json:"slug_travado"`
	Titulo          string                 `json:"titulo"`
	TipoRotulo      string                 `json:"tipo_rotulo"`
	Tipo            string                 `json:"tipo"`
	Ilustracao      *string                `json:"ilustracao"`
	Categoria       string                 `json:"categoria"`
	Subcategoria    *string                `json:"subcategoria"`
	Descricao       *string                `json:"descricao"`
	LinhasPrevia    []string               `json:"linhas_previa"`
	Acabamento      *string                `json:"acabamento"`
	PaletaPadrao    *string                `json:"paleta_padrao"`
	Selo            *string                `json:"selo"`
	Status          string                 `json:"status"`
	Visivel         bool                   `json:"visivel"`
	Disponibilidade string                 `json:"disponibilidade"`
	PrevisaoTexto   *string                `json:"previsao_texto"`
	DiasProducao    *int32                 `json:"dias_producao"`
	Ordem           int32                  `json:"ordem"`
	Personalizacao  personalizacaoResposta `json:"personalizacao"`
	Modelo3D        modelo3DResposta       `json:"modelo_3d"`
	Opcoes          []opcaoDoAdminResposta `json:"opcoes"`
	Materiais       []materialDaEdicaoResp `json:"materiais"`
	Paletas         []string               `json:"paletas"`
	Profissoes      []string               `json:"profissoes"`
	Especificacoes  []especificacaoDTO     `json:"especificacoes"`
	PrecoAPartirDe  int64                  `json:"preco_a_partir_de_centavos"`
	Pendencias      map[string]string      `json:"pendencias"`
	Kits            []kitQueUsaResposta    `json:"kits"`
	PodeExcluir     bool                   `json:"pode_excluir"`
	PublicadoEm     *time.Time             `json:"publicado_em"`
	AtualizadoEm    time.Time              `json:"atualizado_em"`
}

type materialDaEdicaoResp struct {
	Material          string `json:"material"`
	Rotulo            string `json:"rotulo"`
	Dica              string `json:"dica"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	Padrao            bool   `json:"padrao"`
}

type modelo3DResposta struct {
	Origem  *string `json:"origem"`
	Licenca *string `json:"licenca"`
	URL     *string `json:"url"`
}

func produtoDoAdminResp(p domain.ProdutoDoAdmin) produtoDoAdminResposta {
	pz := p.Personalizacao
	r := produtoDoAdminResposta{
		ID: p.ID.String(), Slug: p.Slug, SlugTravado: p.SlugTravado(), Titulo: p.Titulo, TipoRotulo: p.TipoRotulo, Tipo: p.Tipo,
		Ilustracao: ponteiroOuNulo(p.Ilustracao), Categoria: p.Categoria, Subcategoria: ponteiroOuNulo(p.Subcategoria),
		Descricao: ponteiroOuNulo(p.Descricao), LinhasPrevia: listaOuVazia(p.LinhasPrevia),
		Acabamento: ponteiroOuNulo(p.Acabamento), PaletaPadrao: ponteiroOuNulo(p.PaletaPadrao), Selo: ponteiroOuNulo(p.Selo),
		Status: p.Status, Visivel: p.Visivel, Disponibilidade: p.Disponibilidade, PrevisaoTexto: ponteiroOuNulo(p.PrevisaoTexto),
		DiasProducao: inteiroOuNulo(p.DiasProducao), Ordem: p.Ordem,
		Personalizacao: personalizacaoResposta{
			Ativa: pz.Ativa, Obrigatoria: pz.Obrigatoria, Rotulo: ponteiroOuNulo(pz.Rotulo), Exemplo: ponteiroOuNulo(pz.Exemplo),
			Modelo: ponteiroOuNulo(pz.Modelo), Padrao: ponteiroOuNulo(pz.Padrao), MaxCaracteres: inteiroOuNulo(pz.MaxCaracteres),
		},
		Modelo3D:       modelo3DResposta{Origem: ponteiroOuNulo(p.Modelo3D.Origem), Licenca: ponteiroOuNulo(p.Modelo3D.Licenca), URL: ponteiroOuNulo(p.Modelo3D.URL)},
		Opcoes:         make([]opcaoDoAdminResposta, 0, len(p.Opcoes)),
		Materiais:      make([]materialDaEdicaoResp, 0, len(p.Materiais)),
		Paletas:        listaOuVazia(p.Paletas),
		Profissoes:     listaOuVazia(p.Profissoes),
		Especificacoes: make([]especificacaoDTO, 0, len(p.Especificacoes)),
		PrecoAPartirDe: p.PrecoAPartirDe(),
		Pendencias:     domain.PendenciasParaPublicar(p.DadosDoProduto),
		Kits:           make([]kitQueUsaResposta, 0, len(p.Kits)),
		PodeExcluir:    p.PodeExcluir, PublicadoEm: p.PublicadoEm, AtualizadoEm: p.AtualizadoEm,
	}
	for _, o := range p.Opcoes {
		r.Opcoes = append(r.Opcoes, opcaoDoAdminResposta{
			ID: o.ID.String(), Tipo: o.Tipo, Nivel: ponteiroOuNulo(o.Nivel), Nome: o.Nome, Descricao: ponteiroOuNulo(o.Descricao),
			MedidaTexto: ponteiroOuNulo(o.MedidaTexto), PrecoCentavos: o.PrecoCentavos,
			LarguraMm: inteiroOuNulo(o.LarguraMm), AlturaMm: inteiroOuNulo(o.AlturaMm), ProfundidadeMm: inteiroOuNulo(o.ProfundidadeMm),
			PesoG: inteiroOuNulo(o.PesoG), EmbalagemLarguraMm: inteiroOuNulo(o.EmbalagemLarguraMm),
			EmbalagemAlturaMm: inteiroOuNulo(o.EmbalagemAlturaMm), EmbalagemProfundidadeMm: inteiroOuNulo(o.EmbalagemProfundidadeMm),
			PesoEmbaladoG: inteiroOuNulo(o.PesoEmbaladoG), FilamentoG: inteiroOuNulo(o.FilamentoG),
			ImpressaoMin: inteiroOuNulo(o.ImpressaoMin), MaxCaracteres: inteiroOuNulo(o.MaxCaracteres),
			Recomendada: o.Recomendada, Ativa: o.Ativa,
		})
	}
	for _, m := range p.Materiais {
		r.Materiais = append(r.Materiais, materialDaEdicaoResp{Material: m.Material, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos, Padrao: m.Padrao})
	}
	for _, e := range p.Especificacoes {
		r.Especificacoes = append(r.Especificacoes, especificacaoDTO{Rotulo: e.Rotulo, Valor: e.Valor})
	}
	for _, k := range p.Kits {
		r.Kits = append(r.Kits, kitQueUsaResposta{ID: k.ID.String(), Titulo: k.Titulo, Status: k.Status})
	}
	return r
}

// produtoNaListaResposta é a linha da lista do admin.
type produtoNaListaResposta struct {
	ID                   string    `json:"id"`
	Slug                 string    `json:"slug"`
	Titulo               string    `json:"titulo"`
	Tipo                 string    `json:"tipo"`
	TipoRotulo           string    `json:"tipo_rotulo"`
	Categoria            string    `json:"categoria"`
	Subcategoria         *string   `json:"subcategoria"`
	Ilustracao           *string   `json:"ilustracao"`
	LinhasPrevia         []string  `json:"linhas_previa"`
	Acabamento           *string   `json:"acabamento"`
	PaletaPadrao         *string   `json:"paleta_padrao"`
	Status               string    `json:"status"`
	Visivel              bool      `json:"visivel"`
	Disponibilidade      string    `json:"disponibilidade"`
	PrevisaoTexto        *string   `json:"previsao_texto"`
	PrecoAPartirDe       int64     `json:"preco_a_partir_de_centavos"`
	QuantidadePendencias int       `json:"quantidade_pendencias"`
	AtualizadoEm         time.Time `json:"atualizado_em"`
}

type listaDeProdutosResposta struct {
	Itens     []produtoNaListaResposta `json:"itens"`
	PorStatus map[string]int           `json:"por_status"`
}

type filtroDoAdminDTO struct {
	Status          string `form:"status" binding:"omitempty,oneof=RASCUNHO ATIVO INATIVO"`
	Tipo            string `form:"tipo" binding:"omitempty,oneof=PLACA CHAVEIRO ACESSORIO"`
	Categoria       string `form:"categoria" binding:"omitempty,max=80"`
	Disponibilidade string `form:"disponibilidade" binding:"omitempty,oneof=DISPONIVEL EM_BREVE"`
	Visivel         string `form:"visivel" binding:"omitempty,oneof=true false"`
	Busca           string `form:"busca" binding:"omitempty,max=200"`
	Profissao       string `form:"profissao" binding:"omitempty,max=80"`
}

// ---------- Produtos ----------

// Produtos atende GET /admin/produtos.
func (h *ProdutosHandler) Produtos(c *gin.Context) {
	var dto filtroDoAdminDTO
	if err := c.ShouldBindQuery(&dto); err != nil {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"filtro": "Filtro inválido"}})
		return
	}
	if dto.Profissao != "" && !formatoDeSlug.MatchString(dto.Profissao) {
		Erro(c, &domain.ErroDeValidacao{Campos: map[string]string{"profissao": "Valor inválido"}})
		return
	}
	filtro := domain.FiltroDoAdmin{
		Status: dto.Status, Tipo: dto.Tipo, Categoria: dto.Categoria, Disponibilidade: dto.Disponibilidade, Busca: dto.Busca, Profissao: dto.Profissao,
	}
	if dto.Visivel != "" {
		visivel := dto.Visivel == "true"
		filtro.Visivel = &visivel
	}
	lista, err := h.servico.Produtos(c.Request.Context(), filtro)
	if err != nil {
		Erro(c, err)
		return
	}
	r := listaDeProdutosResposta{
		Itens:     make([]produtoNaListaResposta, 0, len(lista.Itens)),
		PorStatus: map[string]int{domain.StatusRascunho: 0, domain.StatusAtivo: 0, domain.StatusInativo: 0},
	}
	for status, n := range lista.PorStatus {
		r.PorStatus[status] = n
	}
	for _, p := range lista.Itens {
		r.Itens = append(r.Itens, produtoNaListaResposta{
			ID: p.ID.String(), Slug: p.Slug, Titulo: p.Titulo, Tipo: p.Tipo, TipoRotulo: p.TipoRotulo,
			Categoria: p.Categoria, Subcategoria: ponteiroOuNulo(p.Subcategoria), Ilustracao: ponteiroOuNulo(p.Ilustracao),
			LinhasPrevia: listaOuVazia(p.LinhasPrevia), Acabamento: ponteiroOuNulo(p.Acabamento), PaletaPadrao: ponteiroOuNulo(p.PaletaPadrao),
			Status: p.Status, Visivel: p.Visivel, Disponibilidade: p.Disponibilidade, PrevisaoTexto: ponteiroOuNulo(p.PrevisaoTexto),
			PrecoAPartirDe: p.PrecoAPartirDe(), QuantidadePendencias: len(domain.PendenciasParaPublicar(p.DadosDoProduto)),
			AtualizadoEm: p.AtualizadoEm,
		})
	}
	Sucesso(c, http.StatusOK, "Produtos listados", r)
}

// Produto atende GET /admin/produtos/:id.
func (h *ProdutosHandler) Produto(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	p, err := h.servico.Produto(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Produto", produtoDoAdminResp(p))
}

type novoProdutoDTO struct {
	Titulo       string  `json:"titulo" binding:"max=120"`
	Tipo         string  `json:"tipo" binding:"max=10"`
	Categoria    string  `json:"categoria" binding:"max=80"`
	Subcategoria *string `json:"subcategoria" binding:"omitempty,max=80"`
}

// CriarProduto atende POST /admin/produtos.
func (h *ProdutosHandler) CriarProduto(c *gin.Context) {
	var dto novoProdutoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.CriarProduto(c.Request.Context(), autorDaEscrita(c), produtos.NovoProduto{
		Titulo: dto.Titulo, Tipo: dto.Tipo, Categoria: dto.Categoria, Subcategoria: texto(dto.Subcategoria),
	})
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Rascunho criado", produtoDoAdminResp(p))
}

// AtualizarProduto atende PUT /admin/produtos/:id.
func (h *ProdutosHandler) AtualizarProduto(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto produtoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.AtualizarProduto(c.Request.Context(), autorDaEscrita(c), id, dadosDoProduto(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Produto salvo", produtoDoAdminResp(p))
}

// Publicar atende POST /admin/produtos/:id/publicar.
func (h *ProdutosHandler) Publicar(c *gin.Context) {
	h.mudarStatus(c, h.servico.Publicar, "Publicado")
}

// Inativar atende POST /admin/produtos/:id/inativar.
func (h *ProdutosHandler) Inativar(c *gin.Context) {
	h.mudarStatus(c, h.servico.Inativar, "Inativado")
}

func (h *ProdutosHandler) mudarStatus(c *gin.Context, operacao func(context.Context, domain.AutorDaEscrita, uuid.UUID) (domain.ProdutoDoAdmin, error), mensagem string) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	p, err := operacao(c.Request.Context(), autorDaEscrita(c), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, mensagem, produtoDoAdminResp(p))
}

type vitrineDTO struct {
	Visivel         *bool   `json:"visivel"`
	Disponibilidade *string `json:"disponibilidade" binding:"omitempty,max=10"`
	PrevisaoTexto   *string `json:"previsao_texto" binding:"omitempty,max=40"`
}

// AtualizarVitrine atende PATCH /admin/produtos/:id/vitrine.
func (h *ProdutosHandler) AtualizarVitrine(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto vitrineDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.AtualizarVitrine(c.Request.Context(), autorDaEscrita(c), id, produtos.AlteracaoDaVitrine{
		Visivel: dto.Visivel, Disponibilidade: dto.Disponibilidade, PrevisaoTexto: dto.PrevisaoTexto,
	})
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Vitrine atualizada", produtoDoAdminResp(p))
}

// Duplicar atende POST /admin/produtos/:id/duplicar.
func (h *ProdutosHandler) Duplicar(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	p, err := h.servico.Duplicar(c.Request.Context(), autorDaEscrita(c), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Cópia criada", produtoDoAdminResp(p))
}

// ExcluirProduto atende DELETE /admin/produtos/:id.
func (h *ProdutosHandler) ExcluirProduto(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirProduto(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Produto excluído", nil)
}

// ---------- Kits ----------

type kitDTO struct {
	Titulo        string   `json:"titulo" binding:"max=120"`
	Chamada       string   `json:"chamada" binding:"max=120"`
	Descricao     string   `json:"descricao" binding:"max=2000"`
	PrecoCentavos int64    `json:"preco_centavos"`
	DiasProducao  int32    `json:"dias_producao"`
	PaletaPadrao  string   `json:"paleta_padrao" binding:"max=80"`
	Paletas       []string `json:"paletas" binding:"required,max=20,dive,max=80"`
	Status        string   `json:"status" binding:"max=10"`
	Visivel       bool     `json:"visivel"`
	Ordem         int32    `json:"ordem"`
	Itens         []struct {
		OpcaoID    string `json:"opcao_id" binding:"required,uuid"`
		Quantidade int32  `json:"quantidade"`
	} `json:"itens" binding:"required,max=12,dive"`
}

func dadosDoKit(d kitDTO) domain.DadosDoKit {
	dados := domain.DadosDoKit{
		Titulo: d.Titulo, Chamada: d.Chamada, Descricao: d.Descricao, PrecoCentavos: d.PrecoCentavos,
		DiasProducao: d.DiasProducao, PaletaPadrao: d.PaletaPadrao, Paletas: d.Paletas,
		Status: d.Status, Visivel: d.Visivel, Ordem: d.Ordem,
	}
	for _, i := range d.Itens {
		dados.Itens = append(dados.Itens, domain.ItemDaEdicaoDoKit{OpcaoID: uuid.MustParse(i.OpcaoID), Quantidade: i.Quantidade})
	}
	return dados
}

type itemDoKitDoAdminResposta struct {
	OpcaoID                string   `json:"opcao_id"`
	OpcaoNome              string   `json:"opcao_nome"`
	OpcaoTipo              string   `json:"opcao_tipo"`
	OpcaoAtiva             bool     `json:"opcao_ativa"`
	ProdutoID              string   `json:"produto_id"`
	ProdutoSlug            string   `json:"produto_slug"`
	ProdutoTitulo          string   `json:"produto_titulo"`
	ProdutoTipo            string   `json:"produto_tipo"`
	TipoRotulo             string   `json:"tipo_rotulo"`
	Ilustracao             *string  `json:"ilustracao"`
	LinhasPrevia           []string `json:"linhas_previa"`
	ProdutoStatus          string   `json:"produto_status"`
	ProdutoVisivel         bool     `json:"produto_visivel"`
	ProdutoDisponibilidade string   `json:"produto_disponibilidade"`
	PrevisaoTexto          *string  `json:"previsao_texto"`
	DiasProducao           *int32   `json:"dias_producao"`
	Quantidade             int32    `json:"quantidade"`
	PrecoUnitario          int64    `json:"preco_unitario_centavos"`
	PaletasPermitidas      []string `json:"paletas_permitidas"`
	MotivoForaDaLoja       *string  `json:"motivo_fora_da_loja"`
}

type kitDoAdminResposta struct {
	ID                    string                     `json:"id"`
	Slug                  string                     `json:"slug"`
	Titulo                string                     `json:"titulo"`
	Chamada               string                     `json:"chamada"`
	Descricao             string                     `json:"descricao"`
	PrecoCentavos         int64                      `json:"preco_centavos"`
	PrecoAvulsoCentavos   int64                      `json:"preco_avulso_centavos"`
	EconomiaCentavos      int64                      `json:"economia_centavos"`
	DiasProducao          int32                      `json:"dias_producao"`
	DiasProducaoSugeridos *int32                     `json:"dias_producao_sugeridos"`
	PaletaPadrao          string                     `json:"paleta_padrao"`
	Paletas               []string                   `json:"paletas"`
	Status                string                     `json:"status"`
	Visivel               bool                       `json:"visivel"`
	Ordem                 int32                      `json:"ordem"`
	NaLoja                bool                       `json:"na_loja"`
	MotivoForaDaLoja      *string                    `json:"motivo_fora_da_loja"`
	Itens                 []itemDoKitDoAdminResposta `json:"itens"`
}

func kitDoAdminResp(k domain.KitDoAdmin) kitDoAdminResposta {
	r := kitDoAdminResposta{
		ID: k.ID.String(), Slug: k.Slug, Titulo: k.Titulo, Chamada: k.Chamada, Descricao: k.Descricao,
		PrecoCentavos: k.PrecoCentavos, PrecoAvulsoCentavos: k.PrecoAvulsoCentavos, EconomiaCentavos: k.EconomiaCentavos,
		DiasProducao: k.DiasProducao, DiasProducaoSugeridos: inteiroOuNulo(k.DiasProducaoSugeridos),
		PaletaPadrao: k.PaletaPadrao, Paletas: listaOuVazia(k.Paletas), Status: k.Status, Visivel: k.Visivel, Ordem: k.Ordem,
		NaLoja: k.NaLoja, MotivoForaDaLoja: ponteiroOuNulo(k.MotivoForaDaLoja),
		Itens: make([]itemDoKitDoAdminResposta, 0, len(k.ItensDoAdmin)),
	}
	for _, i := range k.ItensDoAdmin {
		r.Itens = append(r.Itens, itemDoKitDoAdminResposta{
			OpcaoID: i.OpcaoID.String(), OpcaoNome: i.OpcaoNome, OpcaoTipo: i.OpcaoTipo, OpcaoAtiva: i.OpcaoAtiva,
			ProdutoID: i.ProdutoID.String(), ProdutoSlug: i.ProdutoSlug, ProdutoTitulo: i.ProdutoTitulo, ProdutoTipo: i.ProdutoTipo,
			TipoRotulo: i.TipoRotulo, Ilustracao: ponteiroOuNulo(i.Ilustracao), LinhasPrevia: listaOuVazia(i.LinhasPrevia),
			ProdutoStatus: i.ProdutoStatus, ProdutoVisivel: i.ProdutoVisivel, ProdutoDisponibilidade: i.ProdutoDisponibilidade,
			PrevisaoTexto: ponteiroOuNulo(i.PrevisaoTexto), DiasProducao: inteiroOuNulo(i.DiasProducao),
			Quantidade: i.Quantidade, PrecoUnitario: i.PrecoUnitarioCentavos, PaletasPermitidas: listaOuVazia(i.PaletasPermitidas),
			MotivoForaDaLoja: ponteiroOuNulo(i.MotivoForaDaLoja()),
		})
	}
	return r
}

// Kits atende GET /admin/kits.
func (h *ProdutosHandler) Kits(c *gin.Context) {
	kits, err := h.servico.Kits(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]kitDoAdminResposta, 0, len(kits))
	for _, k := range kits {
		itens = append(itens, kitDoAdminResp(k))
	}
	Sucesso(c, http.StatusOK, "Kits listados", listaResposta[kitDoAdminResposta]{Itens: itens})
}

// Kit atende GET /admin/kits/:id.
func (h *ProdutosHandler) Kit(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	k, err := h.servico.Kit(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Kit", kitDoAdminResp(k))
}

// CriarKit atende POST /admin/kits.
func (h *ProdutosHandler) CriarKit(c *gin.Context) {
	var dto kitDTO
	if !LerJSON(c, &dto) {
		return
	}
	k, err := h.servico.CriarKit(c.Request.Context(), autorDaEscrita(c), dadosDoKit(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Kit cadastrado", kitDoAdminResp(k))
}

// AtualizarKit atende PUT /admin/kits/:id.
func (h *ProdutosHandler) AtualizarKit(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto kitDTO
	if !LerJSON(c, &dto) {
		return
	}
	k, err := h.servico.AtualizarKit(c.Request.Context(), autorDaEscrita(c), id, dadosDoKit(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Kit salvo", kitDoAdminResp(k))
}

// ExcluirKit atende DELETE /admin/kits/:id.
func (h *ProdutosHandler) ExcluirKit(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirKit(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Kit excluído", nil)
}

// ---------- Profissões ----------

type profissaoDTO struct {
	Nome      string  `json:"nome" binding:"max=60"`
	Descricao *string `json:"descricao" binding:"omitempty,max=400"`
	Ordem     int32   `json:"ordem"`
	Ativa     bool    `json:"ativa"`
}

type profissaoDoAdminResposta struct {
	ID                 string  `json:"id"`
	Slug               string  `json:"slug"`
	Nome               string  `json:"nome"`
	Descricao          *string `json:"descricao"`
	Ordem              int32   `json:"ordem"`
	Ativa              bool    `json:"ativa"`
	QuantidadeProdutos int     `json:"quantidade_produtos"`
	// Os produtos ligados, pelo nome: o diálogo de exclusão diz de onde tirar a profissão.
	ProdutosEmUso []itemEmUsoResposta `json:"produtos_em_uso"`
}

func profissaoDoAdminResp(p domain.ProfissaoDoAdmin) profissaoDoAdminResposta {
	return profissaoDoAdminResposta{
		ID: p.ID.String(), Slug: p.Slug, Nome: p.Nome, Descricao: ponteiroOuNulo(p.Descricao),
		Ordem: p.Ordem, Ativa: p.Ativa, QuantidadeProdutos: p.QuantidadeProdutos, ProdutosEmUso: itensEmUso(p.ProdutosEmUso),
	}
}

func dadosDaProfissao(d profissaoDTO) domain.DadosDaProfissao {
	return domain.DadosDaProfissao{Nome: d.Nome, Descricao: texto(d.Descricao), Ordem: d.Ordem, Ativa: d.Ativa}
}

// Profissoes atende GET /admin/profissoes.
func (h *ProdutosHandler) Profissoes(c *gin.Context) {
	lista, err := h.servico.Profissoes(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]profissaoDoAdminResposta, 0, len(lista))
	for _, p := range lista {
		itens = append(itens, profissaoDoAdminResp(p))
	}
	Sucesso(c, http.StatusOK, "Profissões listadas", listaResposta[profissaoDoAdminResposta]{Itens: itens})
}

// CriarProfissao atende POST /admin/profissoes.
func (h *ProdutosHandler) CriarProfissao(c *gin.Context) {
	var dto profissaoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.CriarProfissao(c.Request.Context(), autorDaEscrita(c), dadosDaProfissao(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Profissão cadastrada", profissaoDoAdminResp(p))
}

// AtualizarProfissao atende PUT /admin/profissoes/:id.
func (h *ProdutosHandler) AtualizarProfissao(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto profissaoDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.AtualizarProfissao(c.Request.Context(), autorDaEscrita(c), id, dadosDaProfissao(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Profissão salva", profissaoDoAdminResp(p))
}

// ExcluirProfissao atende DELETE /admin/profissoes/:id.
func (h *ProdutosHandler) ExcluirProfissao(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirProfissao(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Profissão excluída", nil)
}
