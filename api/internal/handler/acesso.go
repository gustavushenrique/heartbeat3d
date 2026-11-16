package handler

import (
	"context"
	"net/http"
	"net/netip"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/acesso"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// ServicoDeAcesso é o que os handlers de acesso chamam. Quem implementa é
// service/acesso.Servico.
type ServicoDeAcesso interface {
	Cadastrar(ctx context.Context, dados acesso.DadosDoCadastro, origem acesso.Origem) (acesso.EnvioDeCodigo, error)
	ReenviarCodigoDeCadastro(ctx context.Context, email, tokenHumano string, origem acesso.Origem) (acesso.EnvioDeCodigo, error)
	VerificarCadastro(ctx context.Context, email, codigo string, origem acesso.Origem) (acesso.SessaoAberta, error)
	Entrar(ctx context.Context, email, senha, tokenHumano string, origem acesso.Origem) (acesso.SessaoAberta, error)
	PedirCodigo(ctx context.Context, email, tokenHumano string, origem acesso.Origem) (acesso.EnvioDeCodigo, error)
	EntrarComCodigo(ctx context.Context, email, codigo string, origem acesso.Origem) (acesso.SessaoAberta, error)
	Renovar(ctx context.Context, refresh, fingerprint string, origem acesso.Origem) (acesso.SessaoAberta, error)
	Sair(ctx context.Context, refresh string) error
	TrocarSenha(ctx context.Context, atual sessao.Atual, senhaAtual, novaSenha string) (domain.Usuario, error)
	UsuarioDaSessao(ctx context.Context, atual sessao.Atual) (domain.Usuario, error)
}

// AcessoHandler atende o grupo /auth e a troca de senha (docs/api/endpoints.md).
type AcessoHandler struct {
	servico ServicoDeAcesso
	cookies Cookies
}

// NewAcessoHandler monta os handlers de acesso.
func NewAcessoHandler(servico ServicoDeAcesso, cookies Cookies) *AcessoHandler {
	return &AcessoHandler{servico: servico, cookies: cookies}
}

// ---------- DTOs ----------

// O binding confere só a forma. A política da senha (RN-002) é do domínio, e o teto de 1024
// aqui existe para o servidor não gastar Argon2id com um texto gigante.
type cadastroDTO struct {
	Nome           string `json:"nome" binding:"required,max=120"`
	Email          string `json:"email" binding:"required,email,max=254"`
	Senha          string `json:"senha" binding:"required,max=1024"`
	TurnstileToken string `json:"turnstile_token"`
}

type pedidoDeCodigoDTO struct {
	Email          string `json:"email" binding:"required,email,max=254"`
	TurnstileToken string `json:"turnstile_token"`
}

type verificarCodigoDTO struct {
	Email  string `json:"email" binding:"required,email,max=254"`
	Codigo string `json:"codigo" binding:"required,len=6,numeric"`
}

type loginDTO struct {
	Email          string `json:"email" binding:"required,email,max=254"`
	Senha          string `json:"senha" binding:"required,max=1024"`
	TurnstileToken string `json:"turnstile_token"`
}

type trocarSenhaDTO struct {
	SenhaAtual string `json:"senha_atual" binding:"max=1024"`
	NovaSenha  string `json:"nova_senha" binding:"required,max=1024"`
}

type usuarioResposta struct {
	ID       string `json:"id"`
	Nome     string `json:"nome"`
	Email    string `json:"email"`
	Papel    string `json:"papel"`
	TemSenha bool   `json:"tem_senha"`
}

type sessaoResposta struct {
	AccessToken      string          `json:"access_token"`
	ExpiraEmSegundos int             `json:"expira_em_segundos"`
	Usuario          usuarioResposta `json:"usuario"`
}

type envioDeCodigoResposta struct {
	ReenvioEmSegundos int `json:"reenvio_em_segundos"`
	ValidadeEmMinutos int `json:"validade_em_minutos"`
}

func usuarioParaResposta(u domain.Usuario) usuarioResposta {
	return usuarioResposta{ID: u.ID.String(), Nome: u.Nome, Email: u.Email, Papel: string(u.Papel), TemSenha: u.TemSenha()}
}

// ---------- handlers ----------

// Cadastrar atende POST /auth/cadastro. Responde 202 igual, exista ou não o e-mail (RN-006).
func (h *AcessoHandler) Cadastrar(c *gin.Context) {
	var dto cadastroDTO
	if !LerJSON(c, &dto) {
		return
	}
	envio, err := h.servico.Cadastrar(c.Request.Context(), acesso.DadosDoCadastro{
		Nome: dto.Nome, Email: dto.Email, Senha: dto.Senha, TokenHumano: dto.TurnstileToken,
	}, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	responderEnvioDeCodigo(c, envio)
}

// ReenviarCodigoDeCadastro atende POST /auth/cadastro/reenviar-codigo.
func (h *AcessoHandler) ReenviarCodigoDeCadastro(c *gin.Context) {
	var dto pedidoDeCodigoDTO
	if !LerJSON(c, &dto) {
		return
	}
	envio, err := h.servico.ReenviarCodigoDeCadastro(c.Request.Context(), dto.Email, dto.TurnstileToken, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	responderEnvioDeCodigo(c, envio)
}

// VerificarCadastro atende POST /auth/cadastro/verificar: o código certo já abre a sessão.
func (h *AcessoHandler) VerificarCadastro(c *gin.Context) {
	var dto verificarCodigoDTO
	if !LerJSON(c, &dto) {
		return
	}
	aberta, err := h.servico.VerificarCadastro(c.Request.Context(), dto.Email, dto.Codigo, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	h.responderSessao(c, "Conta criada", aberta)
}

// Entrar atende POST /auth/login.
func (h *AcessoHandler) Entrar(c *gin.Context) {
	var dto loginDTO
	if !LerJSON(c, &dto) {
		return
	}
	aberta, err := h.servico.Entrar(c.Request.Context(), dto.Email, dto.Senha, dto.TurnstileToken, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	h.responderSessao(c, "Sessão aberta", aberta)
}

// PedirCodigo atende POST /auth/codigo: "esqueci minha senha" e conta sem senha (RN-009).
func (h *AcessoHandler) PedirCodigo(c *gin.Context) {
	var dto pedidoDeCodigoDTO
	if !LerJSON(c, &dto) {
		return
	}
	envio, err := h.servico.PedirCodigo(c.Request.Context(), dto.Email, dto.TurnstileToken, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	responderEnvioDeCodigo(c, envio)
}

// EntrarComCodigo atende POST /auth/codigo/verificar.
func (h *AcessoHandler) EntrarComCodigo(c *gin.Context) {
	var dto verificarCodigoDTO
	if !LerJSON(c, &dto) {
		return
	}
	aberta, err := h.servico.EntrarComCodigo(c.Request.Context(), dto.Email, dto.Codigo, origemDaRequisicao(c))
	if err != nil {
		Erro(c, err)
		return
	}
	h.responderSessao(c, "Sessão aberta", aberta)
}

// Renovar atende POST /auth/refresh. Não tem corpo: as credenciais são os dois cookies.
func (h *AcessoHandler) Renovar(c *gin.Context) {
	aberta, err := h.servico.Renovar(c.Request.Context(), h.cookies.Refresh(c), h.cookies.Fingerprint(c), origemDaRequisicao(c))
	if err != nil {
		// Cookie que não serve mais sai do navegador, para ele parar de mandar.
		h.cookies.Apagar(c)
		Erro(c, err)
		return
	}
	h.responderSessao(c, "Sessão renovada", aberta)
}

// Sair atende POST /auth/logout. É idempotente e não exige token: quem identifica a sessão é
// o cookie de refresh, e assim dá para sair mesmo com o token de acesso vencido.
func (h *AcessoHandler) Sair(c *gin.Context) {
	if err := h.servico.Sair(c.Request.Context(), h.cookies.Refresh(c)); err != nil {
		Erro(c, err)
		return
	}
	h.cookies.Apagar(c)
	Sucesso(c, http.StatusOK, "Sessão encerrada", nil)
}

// TrocarSenha atende PUT /sessao/senha.
func (h *AcessoHandler) TrocarSenha(c *gin.Context) {
	atual, ok := sessao.DoContexto(c.Request.Context())
	if !ok {
		Erro(c, domain.ErrNaoAutenticado)
		return
	}
	var dto trocarSenhaDTO
	if !LerJSON(c, &dto) {
		return
	}
	usuario, err := h.servico.TrocarSenha(c.Request.Context(), atual, dto.SenhaAtual, dto.NovaSenha)
	if err != nil {
		ErroDeSenha(c, err, "nova_senha")
		return
	}
	Sucesso(c, http.StatusOK, "Senha alterada", usuarioParaResposta(usuario))
}

// SessaoDoAdmin atende GET /admin/sessao. O painel chama a cada tela para conferir que a
// pessoa continua admin: o papel é lido do banco nesta requisição (RN-014).
func (h *AcessoHandler) SessaoDoAdmin(c *gin.Context) {
	atual, ok := sessao.DoContexto(c.Request.Context())
	if !ok {
		Erro(c, domain.ErrNaoAutenticado)
		return
	}
	usuario, err := h.servico.UsuarioDaSessao(c.Request.Context(), atual)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Sessão de admin", usuarioParaResposta(usuario))
}

func (h *AcessoHandler) responderSessao(c *gin.Context, mensagem string, aberta acesso.SessaoAberta) {
	h.cookies.Gravar(c, aberta.Refresh, aberta.Fingerprint)
	// A resposta leva o token de acesso: nenhum cache intermediário pode guardá-la.
	c.Header("Cache-Control", "no-store")
	Sucesso(c, http.StatusOK, mensagem, sessaoResposta{
		AccessToken:      aberta.AccessToken,
		ExpiraEmSegundos: aberta.ExpiraEmSegundos,
		Usuario:          usuarioParaResposta(aberta.Usuario),
	})
}

func responderEnvioDeCodigo(c *gin.Context, envio acesso.EnvioDeCodigo) {
	Sucesso(c, http.StatusAccepted, "Se o e-mail puder receber um código, ele chega em instantes", envioDeCodigoResposta{
		ReenvioEmSegundos: envio.ReenvioEmSegundos,
		ValidadeEmMinutos: envio.ValidadeEmMinutos,
	})
}

// origemDaRequisicao junta o IP e o navegador. O IP é o que o Gin resolve a partir dos proxies
// confiáveis.
func origemDaRequisicao(c *gin.Context) acesso.Origem {
	origem := acesso.Origem{UserAgent: c.Request.UserAgent()}
	if ip, err := netip.ParseAddr(c.ClientIP()); err == nil {
		origem.IP = &ip
	}
	return origem
}
