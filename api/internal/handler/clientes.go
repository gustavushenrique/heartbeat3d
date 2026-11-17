package handler

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/clientes"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// ServicoDeClientes é o que os handlers de dados do cliente chamam. Quem implementa é
// service/clientes.Servico.
type ServicoDeClientes interface {
	ObterPerfil(ctx context.Context, atual sessao.Atual) (domain.Perfil, error)
	AtualizarPerfil(ctx context.Context, atual sessao.Atual, dados clientes.DadosDoPerfil) (domain.Perfil, error)
}

// ClientesHandler atende GET e PUT /sessao (docs/api/endpoints.md). Não existe id de usuário
// no caminho nem no corpo: o dono é sempre o da sessão (RN-016).
type ClientesHandler struct {
	servico ServicoDeClientes
}

// NewClientesHandler monta os handlers de dados do cliente.
func NewClientesHandler(servico ServicoDeClientes) *ClientesHandler {
	return &ClientesHandler{servico: servico}
}

// ---------- DTOs ----------

// As duas listas são obrigatórias, mesmo vazias: a edição substitui o que havia, e uma lista
// esquecida no corpo apagaria todos os telefones ou endereços da pessoa sem ela pedir.
type perfilDTO struct {
	Nome      string        `json:"nome" binding:"required,max=120"`
	CPF       *string       `json:"cpf" binding:"omitempty,max=11"`
	Telefones []telefoneDTO `json:"telefones" binding:"required,max=5,dive"`
	Enderecos []enderecoDTO `json:"enderecos" binding:"required,max=5,dive"`
}

type telefoneDTO struct {
	// Sem id, o telefone é novo.
	ID        string `json:"id" binding:"omitempty,uuid"`
	Numero    string `json:"numero" binding:"required,max=11"`
	Rotulo    string `json:"rotulo" binding:"required,max=30"`
	WhatsApp  bool   `json:"whatsapp"`
	Principal bool   `json:"principal"`
}

type enderecoDTO struct {
	ID           string  `json:"id" binding:"omitempty,uuid"`
	Rotulo       string  `json:"rotulo" binding:"required,max=30"`
	Destinatario string  `json:"destinatario" binding:"required,max=120"`
	CEP          string  `json:"cep" binding:"required,max=8"`
	Logradouro   string  `json:"logradouro" binding:"required,max=160"`
	Numero       string  `json:"numero" binding:"required,max=20"`
	Complemento  *string `json:"complemento" binding:"omitempty,max=80"`
	Bairro       string  `json:"bairro" binding:"required,max=80"`
	Cidade       string  `json:"cidade" binding:"required,max=80"`
	UF           string  `json:"uf" binding:"required,len=2"`
	Principal    bool    `json:"principal"`
}

type telefoneResposta struct {
	ID        string `json:"id"`
	Numero    string `json:"numero"`
	Rotulo    string `json:"rotulo"`
	WhatsApp  bool   `json:"whatsapp"`
	Principal bool   `json:"principal"`
}

type enderecoResposta struct {
	ID           string  `json:"id"`
	Rotulo       string  `json:"rotulo"`
	Destinatario string  `json:"destinatario"`
	CEP          string  `json:"cep"`
	Logradouro   string  `json:"logradouro"`
	Numero       string  `json:"numero"`
	Complemento  *string `json:"complemento"`
	Bairro       string  `json:"bairro"`
	Cidade       string  `json:"cidade"`
	UF           string  `json:"uf"`
	Principal    bool    `json:"principal"`
}

type perfilResposta struct {
	usuarioResposta
	CPF       *string            `json:"cpf"`
	Telefones []telefoneResposta `json:"telefones"`
	Enderecos []enderecoResposta `json:"enderecos"`
}

// ---------- handlers ----------

// Obter atende GET /sessao.
func (h *ClientesHandler) Obter(c *gin.Context) {
	atual, ok := sessao.DoContexto(c.Request.Context())
	if !ok {
		Erro(c, domain.ErrNaoAutenticado)
		return
	}
	perfil, err := h.servico.ObterPerfil(c.Request.Context(), atual)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Dados da conta", perfilParaResposta(perfil))
}

// Atualizar atende PUT /sessao. As listas de telefones e endereços substituem as atuais.
func (h *ClientesHandler) Atualizar(c *gin.Context) {
	atual, ok := sessao.DoContexto(c.Request.Context())
	if !ok {
		Erro(c, domain.ErrNaoAutenticado)
		return
	}
	var dto perfilDTO
	if !LerJSON(c, &dto) {
		return
	}

	dados := clientes.DadosDoPerfil{Nome: dto.Nome, CPF: textoOuVazio(dto.CPF)}
	for _, t := range dto.Telefones {
		dados.Telefones = append(dados.Telefones, domain.Telefone{
			ID: idOuNulo(t.ID), Numero: t.Numero, Rotulo: t.Rotulo, WhatsApp: t.WhatsApp, Principal: t.Principal,
		})
	}
	for _, e := range dto.Enderecos {
		dados.Enderecos = append(dados.Enderecos, domain.Endereco{
			ID: idOuNulo(e.ID), Rotulo: e.Rotulo, Destinatario: e.Destinatario, CEP: e.CEP, Logradouro: e.Logradouro,
			Numero: e.Numero, Complemento: textoOuVazio(e.Complemento), Bairro: e.Bairro, Cidade: e.Cidade, UF: e.UF,
			Principal: e.Principal,
		})
	}

	perfil, err := h.servico.AtualizarPerfil(c.Request.Context(), atual, dados)
	if err != nil {
		Erro(c, err)
		return
	}
	Sucesso(c, http.StatusOK, "Dados salvos", perfilParaResposta(perfil))
}

func perfilParaResposta(p domain.Perfil) perfilResposta {
	resposta := perfilResposta{
		usuarioResposta: usuarioParaResposta(p.Usuario),
		CPF:             ponteiroOuNulo(p.Usuario.CPF),
		// Listas vazias saem como [], e não null: o cliente itera sem conferir.
		Telefones: make([]telefoneResposta, 0, len(p.Telefones)),
		Enderecos: make([]enderecoResposta, 0, len(p.Enderecos)),
	}
	for _, t := range p.Telefones {
		resposta.Telefones = append(resposta.Telefones, telefoneResposta{
			ID: t.ID.String(), Numero: t.Numero, Rotulo: t.Rotulo, WhatsApp: t.WhatsApp, Principal: t.Principal,
		})
	}
	for _, e := range p.Enderecos {
		resposta.Enderecos = append(resposta.Enderecos, enderecoResposta{
			ID: e.ID.String(), Rotulo: e.Rotulo, Destinatario: e.Destinatario, CEP: e.CEP, Logradouro: e.Logradouro,
			Numero: e.Numero, Complemento: ponteiroOuNulo(e.Complemento), Bairro: e.Bairro, Cidade: e.Cidade, UF: e.UF,
			Principal: e.Principal,
		})
	}
	return resposta
}

// idOuNulo converte o id já validado pelo binding. Vazio é item novo.
func idOuNulo(texto string) uuid.UUID {
	id, err := uuid.Parse(texto)
	if err != nil {
		return uuid.Nil
	}
	return id
}

func textoOuVazio(valor *string) string {
	if valor == nil {
		return ""
	}
	return *valor
}

// ponteiroOuNulo faz o campo opcional sair como null quando não há valor.
func ponteiroOuNulo(valor string) *string {
	if valor == "" {
		return nil
	}
	return &valor
}
