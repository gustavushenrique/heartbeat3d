package handler

import (
	"context"
	"net/http"
	"net/netip"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/personalizacao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// ServicoDePersonalizacao é o que os handlers do cadastro chamam. Quem implementa é
// service/personalizacao.Servico.
type ServicoDePersonalizacao interface {
	Cores(ctx context.Context) ([]domain.CorDoAdmin, error)
	CriarCor(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaCor) (domain.CorDoAdmin, error)
	AtualizarCor(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaCor) (domain.CorDoAdmin, error)
	ExcluirCor(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Formatos(ctx context.Context) ([]domain.FormatoDoAdmin, error)
	CriarFormato(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoFormato) (domain.FormatoDoAdmin, error)
	AtualizarFormato(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoFormato) (domain.FormatoDoAdmin, error)
	ExcluirFormato(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Acabamentos(ctx context.Context) ([]domain.AcabamentoDoAdmin, error)
	CriarAcabamento(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoAcabamento) (domain.AcabamentoDoAdmin, error)
	AtualizarAcabamento(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoAcabamento) (domain.AcabamentoDoAdmin, error)
	ExcluirAcabamento(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Paletas(ctx context.Context) ([]domain.PaletaDoAdmin, error)
	CriarPaleta(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaPaleta) (domain.PaletaDoAdmin, error)
	AtualizarPaleta(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaPaleta) (domain.PaletaDoAdmin, error)
	ExcluirPaleta(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error

	Montador(ctx context.Context) (personalizacao.MontadorDoAdmin, error)
	SalvarMontador(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoMontador) (personalizacao.MontadorDoAdmin, error)
}

// PersonalizacaoHandler atende o cadastro de personalização do admin
// (docs/api/endpoints.md#admin-personalização). O papel ADMIN é exigido no grupo de rotas.
type PersonalizacaoHandler struct {
	servico ServicoDePersonalizacao
}

// NewPersonalizacaoHandler monta os handlers do cadastro.
func NewPersonalizacaoHandler(servico ServicoDePersonalizacao) *PersonalizacaoHandler {
	return &PersonalizacaoHandler{servico: servico}
}

// autorDaEscrita junta quem está no admin, o request id e o IP, para a trilha (RN-141).
func autorDaEscrita(c *gin.Context) domain.AutorDaEscrita {
	atual, _ := sessao.DoContexto(c.Request.Context())
	autor := domain.AutorDaEscrita{UsuarioID: atual.UsuarioID, RequestID: c.Writer.Header().Get("X-Request-Id")}
	if ip, err := netip.ParseAddr(c.ClientIP()); err == nil {
		autor.IP = &ip
	}
	return autor
}

// idDoCaminho lê o :id. Fora do formato, o item não existe: mesma resposta do inexistente.
func idDoCaminho(c *gin.Context) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		Erro(c, domain.ErrRegistroNaoEncontrado)
		return uuid.Nil, false
	}
	return id, true
}

// ---------- DTOs ----------

// itemEmUsoResposta é um produto ou kit pelo nome, com o id para o link do editor.
type itemEmUsoResposta struct {
	ID     string `json:"id"`
	Titulo string `json:"titulo"`
}

func itensEmUso(itens []domain.ItemEmUso) []itemEmUsoResposta {
	saida := make([]itemEmUsoResposta, 0, len(itens))
	for _, i := range itens {
		saida = append(saida, itemEmUsoResposta{ID: i.ID.String(), Titulo: i.Titulo})
	}
	return saida
}

type usoResposta struct {
	Paletas       []string            `json:"paletas"`
	Produtos      int                 `json:"produtos"`
	Kits          int                 `json:"kits"`
	Montador      bool                `json:"montador"`
	ProdutosEmUso []itemEmUsoResposta `json:"produtos_em_uso"`
	KitsEmUso     []itemEmUsoResposta `json:"kits_em_uso"`
}

func usoResp(u domain.UsoNoCatalogo) usoResposta {
	return usoResposta{
		Paletas: listaOuVazia(u.Paletas), Produtos: u.Produtos, Kits: u.Kits, Montador: u.Montador,
		ProdutosEmUso: itensEmUso(u.ProdutosEmUso), KitsEmUso: itensEmUso(u.KitsEmUso),
	}
}

// Os DTOs do cadastro não marcam campo como "required": quem confere vazio e faixa é o domínio,
// que devolve todos os campos errados de uma vez. O binding pararia no primeiro e esconderia os
// outros. Aqui fica só o teto de tamanho, contra corpo abusivo.
type corDTO struct {
	Nome       string   `json:"nome" binding:"max=40"`
	Hex        string   `json:"hex" binding:"max=7"`
	Materiais  []string `json:"materiais" binding:"required,max=10,dive,max=40"`
	Disponivel bool     `json:"disponivel"`
}

type corDoAdminResposta struct {
	ID         string      `json:"id"`
	Slug       string      `json:"slug"`
	Nome       string      `json:"nome"`
	Hex        string      `json:"hex"`
	Materiais  []string    `json:"materiais"`
	Disponivel bool        `json:"disponivel"`
	Uso        usoResposta `json:"uso"`
}

func corResp(c domain.CorDoAdmin) corDoAdminResposta {
	return corDoAdminResposta{ID: c.ID.String(), Slug: c.Slug, Nome: c.Nome, Hex: c.Hex, Materiais: listaOuVazia(c.Materiais), Disponivel: c.Disponivel, Uso: usoResp(c.Uso)}
}

type formatoDTO struct {
	Nome               string `json:"nome" binding:"max=40"`
	LarguraMm          int32  `json:"largura_mm"`
	AlturaMm           int32  `json:"altura_mm"`
	Arredondado        bool   `json:"arredondado"`
	MaxLinhas          int32  `json:"max_linhas"`
	MaxCaracteresLinha int32  `json:"max_caracteres_linha"`
	AcrescimoCentavos  int64  `json:"acrescimo_centavos"`
	Disponivel         bool   `json:"disponivel"`
}

type formatoDoAdminResposta struct {
	formatoResposta
	ID         string      `json:"id"`
	Disponivel bool        `json:"disponivel"`
	Uso        usoResposta `json:"uso"`
}

func formatoDoAdminResp(f domain.FormatoDoAdmin) formatoDoAdminResposta {
	return formatoDoAdminResposta{
		ID: f.ID.String(), Disponivel: f.Disponivel, Uso: usoResp(f.Uso),
		formatoResposta: formatoResposta{
			Slug: f.Slug, Nome: f.Nome, LarguraMm: f.LarguraMm, AlturaMm: f.AlturaMm, Arredondado: f.Arredondado,
			MaxLinhas: f.MaxLinhas, MaxCaracteresLinha: f.MaxCaracteresLinha, AcrescimoCentavos: f.AcrescimoCentavos,
		},
	}
}

type acabamentoDTO struct {
	Nome              string `json:"nome" binding:"max=60"`
	Dica              string `json:"dica" binding:"max=200"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	Disponivel        bool   `json:"disponivel"`
}

type acabamentoDoAdminResposta struct {
	acabamentoResposta
	ID         string      `json:"id"`
	Disponivel bool        `json:"disponivel"`
	Uso        usoResposta `json:"uso"`
}

func acabamentoDoAdminResp(a domain.AcabamentoDoAdmin) acabamentoDoAdminResposta {
	return acabamentoDoAdminResposta{
		ID: a.ID.String(), Disponivel: a.Disponivel, Uso: usoResp(a.Uso),
		acabamentoResposta: acabamentoResposta{Slug: a.Slug, Nome: a.Nome, Dica: a.Dica, AcrescimoCentavos: a.AcrescimoCentavos},
	}
}

type paletaDTO struct {
	Nome             string `json:"nome" binding:"max=40"`
	CorBase          string `json:"cor_base" binding:"max=80"`
	CorTexto         string `json:"cor_texto" binding:"max=80"`
	CorDestaque      string `json:"cor_destaque" binding:"max=80"`
	CorRealce        string `json:"cor_realce" binding:"max=80"`
	PermitidaEmPorta bool   `json:"permitida_em_porta"`
}

type paletaDoAdminResposta struct {
	ID               string      `json:"id"`
	Slug             string      `json:"slug"`
	Nome             string      `json:"nome"`
	CorBase          string      `json:"cor_base"`
	CorTexto         string      `json:"cor_texto"`
	CorDestaque      string      `json:"cor_destaque"`
	CorRealce        string      `json:"cor_realce"`
	PermitidaEmPorta bool        `json:"permitida_em_porta"`
	Uso              usoResposta `json:"uso"`
}

func paletaDoAdminResp(p domain.PaletaDoAdmin) paletaDoAdminResposta {
	return paletaDoAdminResposta{
		ID: p.ID.String(), Slug: p.Slug, Nome: p.Nome, CorBase: p.CorBase, CorTexto: p.CorTexto,
		CorDestaque: p.CorDestaque, CorRealce: p.CorRealce, PermitidaEmPorta: p.PermitidaEmPorta, Uso: usoResp(p.Uso),
	}
}

type montadorDTO struct {
	PrecoBaseCentavos int64 `json:"preco_base_centavos"`
	DiasProducao      int32 `json:"dias_producao"`
	FrasePropria      struct {
		MaxLinhas     int32 `json:"max_linhas"`
		MaxCaracteres int32 `json:"max_caracteres"`
	} `json:"frase_propria" binding:"required"`
	Padroes struct {
		Formato     string `json:"formato" binding:"max=80"`
		Acabamento  string `json:"acabamento" binding:"max=80"`
		Material    string `json:"material" binding:"max=80"`
		CorBase     string `json:"cor_base" binding:"max=80"`
		CorTexto    string `json:"cor_texto" binding:"max=80"`
		CorDestaque string `json:"cor_destaque" binding:"max=80"`
		Frase       string `json:"frase" binding:"max=80"`
	} `json:"padroes" binding:"required"`
	Materiais []struct {
		Material          string `json:"material" binding:"max=80"`
		Rotulo            string `json:"rotulo" binding:"max=60"`
		Dica              string `json:"dica" binding:"max=200"`
		AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	} `json:"materiais" binding:"required,max=10,dive"`
	Frases []struct {
		ID     string   `json:"id" binding:"omitempty,uuid"`
		Grupo  string   `json:"grupo" binding:"max=30"`
		Linhas []string `json:"linhas" binding:"required,max=6,dive,max=40"`
	} `json:"frases" binding:"required,max=100,dive"`
}

type fraseDoAdminResposta struct {
	ID     string   `json:"id"`
	Slug   string   `json:"slug"`
	Grupo  string   `json:"grupo"`
	Linhas []string `json:"linhas"`
}

type montadorDoAdminResposta struct {
	PrecoBaseCentavos int64                        `json:"preco_base_centavos"`
	DiasProducao      int32                        `json:"dias_producao"`
	FrasePropria      frasePropriaResposta         `json:"frase_propria"`
	Padroes           padroesResposta              `json:"padroes"`
	Materiais         []materialDoMontadorResposta `json:"materiais"`
	Frases            []fraseDoAdminResposta       `json:"frases"`
}

func montadorDoAdminResp(m personalizacao.MontadorDoAdmin) montadorDoAdminResposta {
	r := montadorDoAdminResposta{
		PrecoBaseCentavos: m.PrecoBaseCentavos, DiasProducao: m.DiasProducao,
		FrasePropria: frasePropriaResposta{MaxLinhas: m.FrasePropriaMaxLinhas, MaxCaracteres: m.FrasePropriaMaxCaracteres},
		Padroes: padroesResposta{
			Formato: m.Padroes.Formato, Acabamento: m.Padroes.Acabamento, Material: m.Padroes.Material,
			CorBase: m.Padroes.CorBase, CorTexto: m.Padroes.CorTexto, CorDestaque: m.Padroes.CorDestaque, Frase: m.Padroes.Frase,
		},
		Materiais: make([]materialDoMontadorResposta, 0, len(m.Materiais)),
		Frases:    make([]fraseDoAdminResposta, 0, len(m.FrasesDoAdmin)),
	}
	for _, mt := range m.Materiais {
		r.Materiais = append(r.Materiais, materialDoMontadorResposta{Slug: mt.Slug, Nome: mt.Nome, Rotulo: mt.Rotulo, Dica: mt.Dica, AcrescimoCentavos: mt.AcrescimoCentavos})
	}
	for _, f := range m.FrasesDoAdmin {
		r.Frases = append(r.Frases, fraseDoAdminResposta{ID: f.ID.String(), Slug: f.Slug, Grupo: f.Grupo, Linhas: f.Linhas})
	}
	return r
}

// ---------- Cores ----------

// Cores atende GET /admin/cores.
func (h *PersonalizacaoHandler) Cores(c *gin.Context) {
	cores, err := h.servico.Cores(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]corDoAdminResposta, 0, len(cores))
	for _, cor := range cores {
		itens = append(itens, corResp(cor))
	}
	Sucesso(c, http.StatusOK, "Cores listadas", listaResposta[corDoAdminResposta]{Itens: itens})
}

func dadosDaCor(d corDTO) domain.DadosDaCor {
	return domain.DadosDaCor{Nome: d.Nome, Hex: d.Hex, Materiais: d.Materiais, Disponivel: d.Disponivel}
}

// CriarCor atende POST /admin/cores.
func (h *PersonalizacaoHandler) CriarCor(c *gin.Context) {
	var dto corDTO
	if !LerJSON(c, &dto) {
		return
	}
	cor, err := h.servico.CriarCor(c.Request.Context(), autorDaEscrita(c), dadosDaCor(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Cor cadastrada", corResp(cor))
}

// AtualizarCor atende PUT /admin/cores/:id.
func (h *PersonalizacaoHandler) AtualizarCor(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto corDTO
	if !LerJSON(c, &dto) {
		return
	}
	cor, err := h.servico.AtualizarCor(c.Request.Context(), autorDaEscrita(c), id, dadosDaCor(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cor salva", corResp(cor))
}

// ExcluirCor atende DELETE /admin/cores/:id.
func (h *PersonalizacaoHandler) ExcluirCor(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirCor(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Cor excluída", nil)
}

// ---------- Formatos ----------

// Formatos atende GET /admin/formatos.
func (h *PersonalizacaoHandler) Formatos(c *gin.Context) {
	formatos, err := h.servico.Formatos(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]formatoDoAdminResposta, 0, len(formatos))
	for _, f := range formatos {
		itens = append(itens, formatoDoAdminResp(f))
	}
	Sucesso(c, http.StatusOK, "Formatos listados", listaResposta[formatoDoAdminResposta]{Itens: itens})
}

func dadosDoFormato(d formatoDTO) domain.DadosDoFormato {
	return domain.DadosDoFormato{
		Nome: d.Nome, LarguraMm: d.LarguraMm, AlturaMm: d.AlturaMm, Arredondado: d.Arredondado,
		MaxLinhas: d.MaxLinhas, MaxCaracteresLinha: d.MaxCaracteresLinha, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel,
	}
}

// CriarFormato atende POST /admin/formatos.
func (h *PersonalizacaoHandler) CriarFormato(c *gin.Context) {
	var dto formatoDTO
	if !LerJSON(c, &dto) {
		return
	}
	f, err := h.servico.CriarFormato(c.Request.Context(), autorDaEscrita(c), dadosDoFormato(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Formato cadastrado", formatoDoAdminResp(f))
}

// AtualizarFormato atende PUT /admin/formatos/:id.
func (h *PersonalizacaoHandler) AtualizarFormato(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto formatoDTO
	if !LerJSON(c, &dto) {
		return
	}
	f, err := h.servico.AtualizarFormato(c.Request.Context(), autorDaEscrita(c), id, dadosDoFormato(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Formato salvo", formatoDoAdminResp(f))
}

// ExcluirFormato atende DELETE /admin/formatos/:id.
func (h *PersonalizacaoHandler) ExcluirFormato(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirFormato(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Formato excluído", nil)
}

// ---------- Acabamentos ----------

// Acabamentos atende GET /admin/acabamentos.
func (h *PersonalizacaoHandler) Acabamentos(c *gin.Context) {
	acabamentos, err := h.servico.Acabamentos(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]acabamentoDoAdminResposta, 0, len(acabamentos))
	for _, a := range acabamentos {
		itens = append(itens, acabamentoDoAdminResp(a))
	}
	Sucesso(c, http.StatusOK, "Acabamentos listados", listaResposta[acabamentoDoAdminResposta]{Itens: itens})
}

func dadosDoAcabamento(d acabamentoDTO) domain.DadosDoAcabamento {
	return domain.DadosDoAcabamento{Nome: d.Nome, Dica: d.Dica, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel}
}

// CriarAcabamento atende POST /admin/acabamentos.
func (h *PersonalizacaoHandler) CriarAcabamento(c *gin.Context) {
	var dto acabamentoDTO
	if !LerJSON(c, &dto) {
		return
	}
	a, err := h.servico.CriarAcabamento(c.Request.Context(), autorDaEscrita(c), dadosDoAcabamento(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Acabamento cadastrado", acabamentoDoAdminResp(a))
}

// AtualizarAcabamento atende PUT /admin/acabamentos/:id.
func (h *PersonalizacaoHandler) AtualizarAcabamento(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto acabamentoDTO
	if !LerJSON(c, &dto) {
		return
	}
	a, err := h.servico.AtualizarAcabamento(c.Request.Context(), autorDaEscrita(c), id, dadosDoAcabamento(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Acabamento salvo", acabamentoDoAdminResp(a))
}

// ExcluirAcabamento atende DELETE /admin/acabamentos/:id.
func (h *PersonalizacaoHandler) ExcluirAcabamento(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirAcabamento(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Acabamento excluído", nil)
}

// ---------- Paletas ----------

// Paletas atende GET /admin/paletas.
func (h *PersonalizacaoHandler) Paletas(c *gin.Context) {
	paletas, err := h.servico.Paletas(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	itens := make([]paletaDoAdminResposta, 0, len(paletas))
	for _, p := range paletas {
		itens = append(itens, paletaDoAdminResp(p))
	}
	Sucesso(c, http.StatusOK, "Paletas listadas", listaResposta[paletaDoAdminResposta]{Itens: itens})
}

func dadosDaPaleta(d paletaDTO) domain.DadosDaPaleta {
	return domain.DadosDaPaleta{
		Nome: d.Nome, CorBase: d.CorBase, CorTexto: d.CorTexto, CorDestaque: d.CorDestaque, CorRealce: d.CorRealce, PermitidaEmPorta: d.PermitidaEmPorta,
	}
}

// CriarPaleta atende POST /admin/paletas.
func (h *PersonalizacaoHandler) CriarPaleta(c *gin.Context) {
	var dto paletaDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.CriarPaleta(c.Request.Context(), autorDaEscrita(c), dadosDaPaleta(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusCreated, "Paleta cadastrada", paletaDoAdminResp(p))
}

// AtualizarPaleta atende PUT /admin/paletas/:id.
func (h *PersonalizacaoHandler) AtualizarPaleta(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	var dto paletaDTO
	if !LerJSON(c, &dto) {
		return
	}
	p, err := h.servico.AtualizarPaleta(c.Request.Context(), autorDaEscrita(c), id, dadosDaPaleta(dto))
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Paleta salva", paletaDoAdminResp(p))
}

// ExcluirPaleta atende DELETE /admin/paletas/:id.
func (h *PersonalizacaoHandler) ExcluirPaleta(c *gin.Context) {
	id, ok := idDoCaminho(c)
	if !ok {
		return
	}
	if err := h.servico.ExcluirPaleta(c.Request.Context(), autorDaEscrita(c), id); err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Paleta excluída", nil)
}

// ---------- Montador ----------

// Montador atende GET /admin/montador.
func (h *PersonalizacaoHandler) Montador(c *gin.Context) {
	m, err := h.servico.Montador(c.Request.Context())
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Montador", montadorDoAdminResp(m))
}

// SalvarMontador atende PUT /admin/montador. Materiais e frases substituem as listas atuais.
func (h *PersonalizacaoHandler) SalvarMontador(c *gin.Context) {
	var dto montadorDTO
	if !LerJSON(c, &dto) {
		return
	}
	dados := domain.DadosDoMontador{
		PrecoBaseCentavos: dto.PrecoBaseCentavos, DiasProducao: dto.DiasProducao,
		FrasePropriaMaxLinhas: dto.FrasePropria.MaxLinhas, FrasePropriaMaxCaracteres: dto.FrasePropria.MaxCaracteres,
		Padroes: domain.PadroesDoMontador{
			Formato: dto.Padroes.Formato, Acabamento: dto.Padroes.Acabamento, Material: dto.Padroes.Material,
			CorBase: dto.Padroes.CorBase, CorTexto: dto.Padroes.CorTexto, CorDestaque: dto.Padroes.CorDestaque, Frase: dto.Padroes.Frase,
		},
	}
	for _, m := range dto.Materiais {
		dados.Materiais = append(dados.Materiais, domain.MaterialDoMontadorEdicao{Material: m.Material, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos})
	}
	for _, f := range dto.Frases {
		frase := domain.FraseDaEdicao{Grupo: f.Grupo, Linhas: f.Linhas}
		if f.ID != "" {
			frase.ID = uuid.MustParse(f.ID)
		}
		dados.Frases = append(dados.Frases, frase)
	}
	m, err := h.servico.SalvarMontador(c.Request.Context(), autorDaEscrita(c), dados)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Montador salvo", montadorDoAdminResp(m))
}
