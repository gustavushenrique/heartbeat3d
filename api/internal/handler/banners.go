package handler

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/banners"
)

// ServicoDeBanners é o que as rotas de banners chamam. Quem implementa é banners.Servico.
type ServicoDeBanners interface {
	NoAr(ctx context.Context) ([]banners.BannerNoAr, error)
	Listar(ctx context.Context) ([]banners.BannerDoAdmin, error)
	Obter(ctx context.Context, id uuid.UUID) (banners.BannerDoAdmin, error)
	Criar(ctx context.Context, autor domain.AutorDaEscrita, dados domain.Banner) (banners.BannerDoAdmin, error)
	Atualizar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, dados domain.Banner) (banners.BannerDoAdmin, error)
	Ordenar(ctx context.Context, autor domain.AutorDaEscrita, ids []uuid.UUID) ([]banners.BannerDoAdmin, error)
	Excluir(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error
	EnviarImagem(ctx context.Context, conteudo io.Reader) (domain.ImagemDoBanner, error)
	ImagemNoAr(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, io.ReadCloser, error)
	ImagemDoAdmin(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, io.ReadCloser, error)
}

// BannersHandler atende GET /banners (público) e /admin/banners (entrega 7.3).
type BannersHandler struct {
	servico ServicoDeBanners
}

// NewBannersHandler monta as rotas dos banners da home.
func NewBannersHandler(servico ServicoDeBanners) *BannersHandler {
	return &BannersHandler{servico: servico}
}

// ---------- DTOs ----------

// botaoDTO é um botão com destino interno (RN-171): tipo e slug, nunca URL.
type botaoDTO struct {
	Rotulo  string `json:"rotulo" binding:"max=30"`
	Destino string `json:"destino" binding:"omitempty,oneof=CATALOGO CATEGORIA PRODUTO KITS KIT MONTADOR"`
	Ref     string `json:"ref" binding:"max=120"`
}

type edicaoDeBannerDTO struct {
	Titulo       string    `json:"titulo" binding:"required,max=80"`
	Chamada      string    `json:"chamada" binding:"max=60"`
	Texto        string    `json:"texto" binding:"max=240"`
	Fundo        string    `json:"fundo" binding:"required,oneof=CLARO MARINHO VERDE ESCURO IMAGEM"`
	ImagemID     string    `json:"imagem_id" binding:"omitempty,uuid"`
	Botao        botaoDTO  `json:"botao" binding:"required"`
	Botao2       *botaoDTO `json:"botao2"`
	ProdutoID    string    `json:"produto_id" binding:"omitempty,uuid"`
	LinhasPrevia []string  `json:"linhas_previa" binding:"max=6,dive,max=60"`
	Legenda      string    `json:"legenda" binding:"max=120"`
	CupomID      string    `json:"cupom_id" binding:"omitempty,uuid"`
	ValidoDe     string    `json:"valido_de" binding:"required,datetime=2006-01-02"`
	ValidoAte    string    `json:"valido_ate" binding:"omitempty,datetime=2006-01-02"`
	Ativo        bool      `json:"ativo"`
}

func (d edicaoDeBannerDTO) paraDominio() domain.Banner {
	b := domain.Banner{
		Titulo: d.Titulo, Chamada: d.Chamada, Texto: d.Texto, Fundo: d.Fundo,
		Botao:        domain.BotaoDoBanner{Rotulo: d.Botao.Rotulo, Destino: d.Botao.Destino, Ref: d.Botao.Ref},
		LinhasPrevia: d.LinhasPrevia, Legenda: d.Legenda, Ativo: d.Ativo,
	}
	if d.Botao2 != nil {
		b.Botao2 = &domain.BotaoDoBanner{Rotulo: d.Botao2.Rotulo, Destino: d.Botao2.Destino, Ref: d.Botao2.Ref}
	}
	// O binding já conferiu o formato dos ids e das datas.
	if d.ProdutoID != "" {
		id := uuid.MustParse(d.ProdutoID)
		b.ProdutoID = &id
	}
	if d.CupomID != "" {
		id := uuid.MustParse(d.CupomID)
		b.CupomID = &id
	}
	if d.ImagemID != "" {
		id := uuid.MustParse(d.ImagemID)
		b.ImagemID = &id
	}
	b.ValidoDe, _ = time.Parse(time.DateOnly, d.ValidoDe)
	if d.ValidoAte != "" {
		ate, _ := time.Parse(time.DateOnly, d.ValidoAte)
		b.ValidoAte = &ate
	}
	return b
}

type botaoResposta struct {
	Rotulo  string  `json:"rotulo"`
	Destino string  `json:"destino"`
	Ref     *string `json:"ref"`
	// Href é o caminho já montado pela API (RN-171): o front só navega.
	Href string `json:"href"`
}

func paraBotaoResposta(b domain.BotaoDoBanner) botaoResposta {
	return botaoResposta{Rotulo: b.Rotulo, Destino: b.Destino, Ref: opcional(b.Ref), Href: b.Caminho()}
}

type cupomDoBannerResposta struct {
	Codigo                 string  `json:"codigo"`
	Tipo                   string  `json:"tipo"`
	Percentual             *string `json:"percentual"`
	ValorCentavos          *int64  `json:"valor_centavos"`
	DescontoMaximoCentavos *int64  `json:"desconto_maximo_centavos"`
}

func paraCupomDoBanner(c *domain.CupomDoBanner) *cupomDoBannerResposta {
	if c == nil {
		return nil
	}
	r := &cupomDoBannerResposta{Codigo: c.Codigo, Tipo: c.Tipo, ValorCentavos: nuloSeZero(c.ValorCentavos), DescontoMaximoCentavos: nuloSeZero(c.DescontoMaximoCentavos)}
	if c.Tipo == domain.CupomPercentual {
		p := fmt.Sprintf("%d.%02d", c.PercentualCentesimos/100, c.PercentualCentesimos%100)
		r.Percentual = &p
	}
	return r
}

// imagemResposta é a imagem de fundo com o endereço já montado pela API: o front só usa.
type imagemResposta struct {
	URL     string `json:"url"`
	Largura int    `json:"largura"`
	Altura  int    `json:"altura"`
}

// Endereços da imagem: o público só entrega imagem de banner no ar; o do admin, qualquer uma, com
// o token (RN-172).
const (
	caminhoDaImagemPublica = "/api/v1/banners/imagens/"
	caminhoDaImagemDoAdmin = "/api/v1/admin/banners/imagens/"
)

func paraImagemResposta(i *domain.ImagemDoBanner, caminho string) *imagemResposta {
	if i == nil {
		return nil
	}
	return &imagemResposta{URL: caminho + i.ID.String(), Largura: i.Largura, Altura: i.Altura}
}

// bannerNoArResposta é o slide como a home desenha: tudo resolvido no servidor.
type bannerNoArResposta struct {
	ID           string                 `json:"id"`
	Titulo       string                 `json:"titulo"`
	Chamada      *string                `json:"chamada"`
	Texto        *string                `json:"texto"`
	Fundo        string                 `json:"fundo"`
	Imagem       *imagemResposta        `json:"imagem"`
	Botoes       []botaoResposta        `json:"botoes"`
	Produto      *produtoResumoResposta `json:"produto"`
	LinhasPrevia []string               `json:"linhas_previa"`
	Legenda      *string                `json:"legenda"`
	Cupom        *cupomDoBannerResposta `json:"cupom"`
}

type bannerDoAdminResposta struct {
	ID           string                 `json:"id"`
	Titulo       string                 `json:"titulo"`
	Chamada      *string                `json:"chamada"`
	Texto        *string                `json:"texto"`
	Fundo        string                 `json:"fundo"`
	ImagemID     *string                `json:"imagem_id"`
	Imagem       *imagemResposta        `json:"imagem"`
	Botao        botaoResposta          `json:"botao"`
	Botao2       *botaoResposta         `json:"botao2"`
	ProdutoID    *string                `json:"produto_id"`
	LinhasPrevia []string               `json:"linhas_previa"`
	Legenda      *string                `json:"legenda"`
	CupomID      *string                `json:"cupom_id"`
	Cupom        *cupomDoBannerResposta `json:"cupom"`
	ValidoDe     string                 `json:"valido_de"`
	ValidoAte    *string                `json:"valido_ate"`
	Ativo        bool                   `json:"ativo"`
	Ordem        int                    `json:"ordem"`
	Situacao     string                 `json:"situacao"`
}

func idDoBannerOuNulo(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	s := id.String()
	return &s
}

func paraBannerDoAdmin(b banners.BannerDoAdmin) bannerDoAdminResposta {
	r := bannerDoAdminResposta{
		ID: b.ID.String(), Titulo: b.Titulo, Chamada: opcional(b.Chamada), Texto: opcional(b.Texto), Fundo: b.Fundo,
		ImagemID: idDoBannerOuNulo(b.ImagemID), Imagem: paraImagemResposta(b.Imagem, caminhoDaImagemDoAdmin),
		Botao: paraBotaoResposta(b.Botao), ProdutoID: idDoBannerOuNulo(b.ProdutoID), LinhasPrevia: listaOuVazia(b.LinhasPrevia),
		Legenda: opcional(b.Legenda), CupomID: idDoBannerOuNulo(b.CupomID), Cupom: paraCupomDoBanner(b.Cupom),
		ValidoDe: b.ValidoDe.Format(time.DateOnly), Ativo: b.Ativo, Ordem: b.Ordem, Situacao: b.Situacao,
	}
	if b.Botao2 != nil {
		botao := paraBotaoResposta(*b.Botao2)
		r.Botao2 = &botao
	}
	if b.ValidoAte != nil {
		ate := b.ValidoAte.Format(time.DateOnly)
		r.ValidoAte = &ate
	}
	return r
}

func idDoBanner(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrBannerNaoEncontrado)
		return uuid.Nil, false
	}
	return id, true
}

func listaDoAdmin(lista []banners.BannerDoAdmin) []bannerDoAdminResposta {
	itens := make([]bannerDoAdminResposta, 0, len(lista))
	for _, b := range lista {
		itens = append(itens, paraBannerDoAdmin(b))
	}
	return itens
}

// ---------- Rotas ----------

// NoAr atende GET /banners: o carrossel da home.
func (h *BannersHandler) NoAr(c *gin.Context) {
	lista, err := h.servico.NoAr(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]bannerNoArResposta, 0, len(lista))
	for _, b := range lista {
		botoes := make([]botaoResposta, 0, 2)
		for _, botao := range b.Botoes() {
			botoes = append(botoes, paraBotaoResposta(botao))
		}
		item := bannerNoArResposta{
			ID: b.ID.String(), Titulo: b.Titulo, Chamada: opcional(b.Chamada), Texto: opcional(b.Texto), Fundo: b.Fundo,
			Imagem: paraImagemResposta(b.Imagem, caminhoDaImagemPublica), Botoes: botoes, LinhasPrevia: listaOuVazia(b.LinhasPrevia), Legenda: opcional(b.Legenda), Cupom: paraCupomDoBanner(b.Cupom),
		}
		if b.Produto != nil {
			p := resumoResposta(*b.Produto)
			item.Produto = &p
			// Sem linhas próprias, a prévia usa as do produto.
			if len(b.LinhasPrevia) == 0 {
				item.LinhasPrevia = p.LinhasPrevia
			}
		}
		itens = append(itens, item)
	}
	Sucesso(c, http.StatusOK, "Banners", gin.H{"itens": itens})
}

// Listar atende GET /admin/banners.
func (h *BannersHandler) Listar(c *gin.Context) {
	lista, err := h.servico.Listar(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Banners", gin.H{"itens": listaDoAdmin(lista)})
}

// Obter atende GET /admin/banners/:id.
func (h *BannersHandler) Obter(c *gin.Context) {
	id, ok := idDoBanner(c)
	if !ok {
		return
	}
	b, err := h.servico.Obter(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Banner", paraBannerDoAdmin(b))
}

// Criar atende POST /admin/banners.
func (h *BannersHandler) Criar(c *gin.Context) {
	var dto edicaoDeBannerDTO
	if !LerJSON(c, &dto) {
		return
	}
	b, err := h.servico.Criar(c.Request.Context(), autorDaEscrita(c), dto.paraDominio())
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Banner criado", paraBannerDoAdmin(b))
}

// Atualizar atende PUT /admin/banners/:id: a edição inteira.
func (h *BannersHandler) Atualizar(c *gin.Context) {
	id, ok := idDoBanner(c)
	if !ok {
		return
	}
	var dto edicaoDeBannerDTO
	if !LerJSON(c, &dto) {
		return
	}
	b, err := h.servico.Atualizar(c.Request.Context(), autorDaEscrita(c), id, dto.paraDominio())
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Banner salvo", paraBannerDoAdmin(b))
}

type ordemDosBannersDTO struct {
	IDs []string `json:"ids" binding:"required,max=200,dive,uuid"`
}

// Ordenar atende PUT /admin/banners/ordem.
func (h *BannersHandler) Ordenar(c *gin.Context) {
	var dto ordemDosBannersDTO
	if !LerJSON(c, &dto) {
		return
	}
	ids := make([]uuid.UUID, 0, len(dto.IDs))
	for _, id := range dto.IDs {
		ids = append(ids, uuid.MustParse(id))
	}
	lista, err := h.servico.Ordenar(c.Request.Context(), autorDaEscrita(c), ids)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Ordem salva", gin.H{"itens": listaDoAdmin(lista)})
}

// Excluir atende DELETE /admin/banners/:id.
func (h *BannersHandler) Excluir(c *gin.Context) {
	id, ok := idDoBanner(c)
	if !ok {
		return
	}
	if err := h.servico.Excluir(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Banner excluído", nil)
}

// ---------- Imagem de fundo (RN-172) ----------

// campoDoArquivo é o nome do campo do multipart com a imagem.
const campoDoArquivo = "arquivo"

// EnviarImagem atende POST /admin/banners/imagens. Lê o multipart em fluxo, sem guardar o corpo
// inteiro em disco ou memória antes de conferir: o limite da rota já segura o tamanho.
func (h *BannersHandler) EnviarImagem(c *gin.Context) {
	leitor, err := c.Request.MultipartReader()
	if err != nil {
		falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos,
			gin.H{"campos": map[string]string{campoDoArquivo: "Envie a imagem como multipart/form-data"}})
		return
	}
	for {
		parte, err := leitor.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		var grandeDemais *http.MaxBytesError
		if errors.As(err, &grandeDemais) {
			Falha(c, http.StatusRequestEntityTooLarge, CodigoCorpoGrandeDemais, MensagemCorpoGrandeDemais)
			return
		}
		if err != nil {
			falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos,
				gin.H{"campos": map[string]string{campoDoArquivo: "Não foi possível ler o arquivo. Envie de novo"}})
			return
		}
		if parte.FormName() != campoDoArquivo {
			continue
		}
		imagem, err := h.servico.EnviarImagem(c.Request.Context(), parte)
		var grandeNoMeio *http.MaxBytesError
		if errors.As(err, &grandeNoMeio) {
			Falha(c, http.StatusRequestEntityTooLarge, CodigoCorpoGrandeDemais, MensagemCorpoGrandeDemais)
			return
		}
		if err != nil {
			Erro(c, err)
			return
		}
		Sucesso(c, http.StatusCreated, "Imagem enviada", gin.H{"id": imagem.ID.String(), "largura": imagem.Largura, "altura": imagem.Altura})
		return
	}
	falhaComDados(c, http.StatusUnprocessableEntity, CodigoValidacao, mensagemDadosInvalidos,
		gin.H{"campos": map[string]string{campoDoArquivo: "Escolha a imagem"}})
}

// entregarImagem escreve o arquivo com o tipo conferido no envio. O nosniff e a política sem
// permissão nenhuma impedem o navegador de tratar o arquivo como página, mesmo que alguém consiga
// esconder HTML dentro de uma imagem válida.
func entregarImagem(c *gin.Context, imagem domain.ImagemDoBanner, conteudo io.ReadCloser, cache string) {
	defer conteudo.Close()
	c.DataFromReader(http.StatusOK, imagem.TamanhoBytes, imagem.Tipo, conteudo, map[string]string{
		"Cache-Control":           cache,
		"X-Content-Type-Options":  "nosniff",
		"Content-Security-Policy": "default-src 'none'; sandbox",
		"Content-Disposition":     "inline",
	})
}

func idDaImagem(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrImagemNaoEncontrada)
		return uuid.Nil, false
	}
	return id, true
}

// ImagemNoAr atende GET /banners/imagens/:id. O id muda a cada envio, então o conteúdo de um id
// nunca muda, e o cache pode ser de um ano (a Cloudflare guarda na borda).
func (h *BannersHandler) ImagemNoAr(c *gin.Context) {
	id, ok := idDaImagem(c)
	if !ok {
		return
	}
	imagem, conteudo, err := h.servico.ImagemNoAr(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	entregarImagem(c, imagem, conteudo, "public, max-age=31536000, immutable")
}

// ImagemDoAdmin atende GET /admin/banners/imagens/:id: a prévia do editor. Só o navegador do admin
// guarda, e nenhum cache no caminho.
func (h *BannersHandler) ImagemDoAdmin(c *gin.Context) {
	id, ok := idDaImagem(c)
	if !ok {
		return
	}
	imagem, conteudo, err := h.servico.ImagemDoAdmin(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	entregarImagem(c, imagem, conteudo, "private, max-age=3600")
}
