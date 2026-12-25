package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/envio"
)

// ServicoDeEnvio é o que os handlers do envio chamam. Quem implementa é service/envio.Servico.
type ServicoDeEnvio interface {
	Remetente(ctx context.Context) (domain.RemetenteDaLoja, error)
	SalvarRemetente(ctx context.Context, r domain.RemetenteDaLoja, autor domain.AutorDaEscrita) (domain.RemetenteDaLoja, error)
	Embalagens(ctx context.Context) ([]domain.EmbalagemDeEnvio, error)
	CriarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio, autor domain.AutorDaEscrita) (domain.EmbalagemDeEnvio, error)
	AtualizarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio, autor domain.AutorDaEscrita) (domain.EmbalagemDeEnvio, error)
	ExcluirEmbalagem(ctx context.Context, id uuid.UUID, autor domain.AutorDaEscrita) error
	Etiqueta(ctx context.Context, pedidoID uuid.UUID) (envio.DadosDaEtiqueta, error)
	GerarEtiqueta(ctx context.Context, pedidoID uuid.UUID, pedido envio.PedidoDeEtiqueta, autor domain.AutorDaEscrita) (domain.Pedido, error)
	LinkDaEtiqueta(ctx context.Context, pedidoID uuid.UUID) (string, error)
}

// EnvioHandler atende a configuração da loja, as embalagens e a etiqueta (módulo 9.2).
type EnvioHandler struct {
	servico ServicoDeEnvio
}

// NewEnvioHandler monta os handlers.
func NewEnvioHandler(servico ServicoDeEnvio) *EnvioHandler {
	return &EnvioHandler{servico: servico}
}

// ---------- Respostas ----------

type remetenteResposta struct {
	Nome        string `json:"nome"`
	CPF         string `json:"cpf"`
	Telefone    string `json:"telefone"`
	Email       string `json:"email"`
	CEP         string `json:"cep"`
	Logradouro  string `json:"logradouro"`
	Numero      string `json:"numero"`
	Complemento string `json:"complemento"`
	Bairro      string `json:"bairro"`
	Cidade      string `json:"cidade"`
	UF          string `json:"uf"`
}

type configuracaoResposta struct {
	Remetente remetenteResposta `json:"remetente"`
	// RemetenteCompleto diz se a etiqueta já pode sair (RN-176).
	RemetenteCompleto bool `json:"remetente_completo"`
}

func paraConfiguracao(r domain.RemetenteDaLoja) configuracaoResposta {
	return configuracaoResposta{
		Remetente: remetenteResposta{
			Nome: r.Nome, CPF: r.CPF, Telefone: r.Telefone, Email: r.Email, CEP: r.CEP, Logradouro: r.Logradouro,
			Numero: r.Numero, Complemento: r.Complemento, Bairro: r.Bairro, Cidade: r.Cidade, UF: r.UF,
		},
		RemetenteCompleto: r.Completo(),
	}
}

type embalagemResposta struct {
	ID             string    `json:"id"`
	Nome           string    `json:"nome"`
	LarguraMm      int32     `json:"largura_mm"`
	AlturaMm       int32     `json:"altura_mm"`
	ProfundidadeMm int32     `json:"profundidade_mm"`
	PesoG          int32     `json:"peso_g"`
	AtualizadoEm   time.Time `json:"atualizado_em"`
}

func paraEmbalagem(e domain.EmbalagemDeEnvio) embalagemResposta {
	return embalagemResposta{
		ID: e.ID.String(), Nome: e.Nome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm,
		PesoG: e.PesoG, AtualizadoEm: e.AtualizadoEm.UTC(),
	}
}

type etiquetaResposta struct {
	Situacao       string  `json:"situacao"`
	Protocolo      *string `json:"protocolo"`
	CodigoRastreio *string `json:"codigo_rastreio"`
	LinkRastreio   *string `json:"link_rastreio"`
	CustoCentavos  *int64  `json:"custo_centavos"`
	EmbalagemNome  string  `json:"embalagem_nome"`
	LarguraMm      int32   `json:"largura_mm"`
	AlturaMm       int32   `json:"altura_mm"`
	ProfundidadeMm int32   `json:"profundidade_mm"`
	PesoConteudoG  int32   `json:"peso_conteudo_g"`
	PesoTotalG     int32   `json:"peso_total_g"`
}

type dadosDaEtiquetaResposta struct {
	Etiqueta      *etiquetaResposta `json:"etiqueta"`
	PesoDosItensG int32             `json:"peso_dos_itens_g"`
}

func paraDadosDaEtiqueta(d envio.DadosDaEtiqueta) dadosDaEtiquetaResposta {
	r := dadosDaEtiquetaResposta{PesoDosItensG: d.PesoDosItensG}
	if e := d.Etiqueta; e != nil {
		r.Etiqueta = &etiquetaResposta{
			Situacao: string(e.Situacao), Protocolo: opcional(e.Protocolo), CodigoRastreio: opcional(e.CodigoRastreio),
			LinkRastreio: opcional(domain.LinkDeRastreio(e.CodigoRastreio)), CustoCentavos: e.CustoCentavos,
			EmbalagemNome: e.EmbalagemNome, LarguraMm: e.LarguraMm, AlturaMm: e.AlturaMm, ProfundidadeMm: e.ProfundidadeMm,
			PesoConteudoG: e.PesoConteudoG, PesoTotalG: e.PesoTotalG,
		}
	}
	return r
}

// ---------- DTOs ----------

type remetenteDTO struct {
	Nome        string `json:"nome" binding:"max=200"`
	CPF         string `json:"cpf" binding:"max=20"`
	Telefone    string `json:"telefone" binding:"max=20"`
	Email       string `json:"email" binding:"max=254"`
	CEP         string `json:"cep" binding:"max=10"`
	Logradouro  string `json:"logradouro" binding:"max=200"`
	Numero      string `json:"numero" binding:"max=40"`
	Complemento string `json:"complemento" binding:"max=120"`
	Bairro      string `json:"bairro" binding:"max=160"`
	Cidade      string `json:"cidade" binding:"max=160"`
	UF          string `json:"uf" binding:"max=2"`
}

type configuracaoDTO struct {
	Remetente remetenteDTO `json:"remetente" binding:"required"`
}

type embalagemDTO struct {
	Nome           string `json:"nome" binding:"max=120"`
	LarguraMm      int32  `json:"largura_mm"`
	AlturaMm       int32  `json:"altura_mm"`
	ProfundidadeMm int32  `json:"profundidade_mm"`
	PesoG          int32  `json:"peso_g"`
}

func (d embalagemDTO) dominio(id uuid.UUID) domain.EmbalagemDeEnvio {
	return domain.EmbalagemDeEnvio{ID: id, Nome: d.Nome, LarguraMm: d.LarguraMm, AlturaMm: d.AlturaMm, ProfundidadeMm: d.ProfundidadeMm, PesoG: d.PesoG}
}

type pedidoDeEtiquetaDTO struct {
	EmbalagemID   string `json:"embalagem_id" binding:"required,uuid"`
	PesoConteudoG int32  `json:"peso_conteudo_g"`
}

// ---------- Configuração (RN-176) ----------

// Configuracao atende GET /admin/configuracao.
func (h *EnvioHandler) Configuracao(c *gin.Context) {
	r, err := h.servico.Remetente(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Configuração da loja", paraConfiguracao(r))
}

// SalvarConfiguracao atende PUT /admin/configuracao: o remetente, salvo inteiro.
func (h *EnvioHandler) SalvarConfiguracao(c *gin.Context) {
	var dto configuracaoDTO
	if !LerJSON(c, &dto) {
		return
	}
	d := dto.Remetente
	r, err := h.servico.SalvarRemetente(c.Request.Context(), domain.RemetenteDaLoja{
		Nome: d.Nome, CPF: d.CPF, Telefone: d.Telefone, Email: d.Email, CEP: d.CEP, Logradouro: d.Logradouro,
		Numero: d.Numero, Complemento: d.Complemento, Bairro: d.Bairro, Cidade: d.Cidade, UF: d.UF,
	}, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Configuração salva", paraConfiguracao(r))
}

// ---------- Embalagens (RN-177) ----------

// Embalagens atende GET /admin/embalagens.
func (h *EnvioHandler) Embalagens(c *gin.Context) {
	embalagens, err := h.servico.Embalagens(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]embalagemResposta, 0, len(embalagens))
	for _, e := range embalagens {
		itens = append(itens, paraEmbalagem(e))
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Embalagens", itens)
}

// CriarEmbalagem atende POST /admin/embalagens.
func (h *EnvioHandler) CriarEmbalagem(c *gin.Context) {
	var dto embalagemDTO
	if !LerJSON(c, &dto) {
		return
	}
	e, err := h.servico.CriarEmbalagem(c.Request.Context(), dto.dominio(uuid.Nil), autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Embalagem cadastrada", paraEmbalagem(e))
}

// AtualizarEmbalagem atende PUT /admin/embalagens/:id.
func (h *EnvioHandler) AtualizarEmbalagem(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto embalagemDTO
	if !LerJSON(c, &dto) {
		return
	}
	e, err := h.servico.AtualizarEmbalagem(c.Request.Context(), dto.dominio(id), autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Embalagem salva", paraEmbalagem(e))
}

// ExcluirEmbalagem atende DELETE /admin/embalagens/:id.
func (h *EnvioHandler) ExcluirEmbalagem(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirEmbalagem(c.Request.Context(), id, autorDaEscrita(c)); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Embalagem excluída", nil)
}

// ---------- Etiqueta (RN-162) ----------

// Etiqueta atende GET /admin/pedidos/:id/etiqueta: a etiqueta, se já existe, e o peso de
// referência dos itens.
func (h *EnvioHandler) Etiqueta(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	d, err := h.servico.Etiqueta(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Etiqueta", paraDadosDaEtiqueta(d))
}

// GerarEtiqueta atende POST /admin/pedidos/:id/etiqueta: compra e gera a etiqueta, e devolve o
// pedido em AGUARDANDO_POSTAGEM.
func (h *EnvioHandler) GerarEtiqueta(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	var dto pedidoDeEtiquetaDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.GerarEtiqueta(c.Request.Context(), id, envio.PedidoDeEtiqueta{
		EmbalagemID: uuid.MustParse(dto.EmbalagemID), PesoConteudoG: dto.PesoConteudoG,
	}, autorDaEscrita(c))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Etiqueta gerada", paraPedidoDoAdmin(p))
}

// ImpressaoDaEtiqueta atende GET /admin/pedidos/:id/etiqueta/impressao: o link do PDF.
func (h *EnvioHandler) ImpressaoDaEtiqueta(c *gin.Context) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrPedidoNaoEncontrado)
		return
	}
	link, err := h.servico.LinkDaEtiqueta(c.Request.Context(), id)
	if err != nil {
		Erro(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, "Link da etiqueta", gin.H{"url": link})
}
