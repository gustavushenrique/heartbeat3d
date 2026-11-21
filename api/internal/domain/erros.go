// Package domain guarda as entidades, as regras puras e os erros do negócio. Não importa
// nenhum outro pacote do projeto: tudo o que está aqui roda igual na API e no worker.
package domain

import "errors"

// Erros de domínio. O texto é técnico e em inglês, para log. A mensagem para a pessoa e o
// código ERR_* saem do tradutor do handler (docs/api/conventions.md §3 e §4).
var (
	ErrRegistroNaoEncontrado = errors.New("record not found")
	ErrServicoIndisponivel   = errors.New("dependency unavailable")
)

// Erros do acesso (docs/api/conventions.md §3.1).
var (
	// RN-007: e-mail inexistente, senha errada, usuário bloqueado e login bloqueado são o
	// mesmo erro, para a resposta não contar qual foi.
	ErrCredenciaisInvalidas = errors.New("invalid credentials")
	ErrContaSemSenha        = errors.New("account has no password")
	ErrEmailNaoVerificado   = errors.New("email not verified")
	ErrNaoAutenticado       = errors.New("not authenticated")
	ErrSessaoExpirada       = errors.New("session expired")
	ErrSessaoRevogada       = errors.New("session revoked")
	ErrSemPermissao         = errors.New("forbidden")
	ErrEmailEmUso           = errors.New("email already in use")
	ErrSenhaAtualIncorreta  = errors.New("current password is wrong")
	ErrCodigoInvalido       = errors.New("invalid verification code")
	ErrCodigoExpirado       = errors.New("verification code expired")
	ErrVerificacaoHumana    = errors.New("human verification failed")
)

// Erros dos dados do cliente e da consulta de CEP.
var (
	// RN-020: CPF reprovado no dígito verificador.
	ErrDocumentoInvalido = errors.New("invalid document")
	// RN-020 (PN-031): o CPF já está em outra conta.
	ErrCPFEmUso = errors.New("cpf already in use")
	// RN-020: a conta já tem pedido pago, e o CPF só muda pelo suporte.
	ErrCPFTravado = errors.New("cpf locked after a paid order")
	// RN-025: o serviço de CEP não conhece o CEP. Não impede salvar o endereço.
	ErrCEPNaoEncontrado = errors.New("postal code not found")
)

// Erros do catálogo (docs/api/conventions.md §3).
var (
	// RN-030: inexistente, excluído, rascunho ou inativo são o mesmo 404 para a loja.
	ErrProdutoNaoEncontrado = errors.New("product not found")
	// RN-051: kit com item fora de venda também é 404.
	ErrKitNaoEncontrado = errors.New("kit not found")
)

// Erros do cadastro de personalização (módulo 4).
var (
	// RN-048: o nome gera um slug que já existe em outro item do mesmo cadastro.
	ErrSlugEmUso = errors.New("slug already in use")
)

// Erros do cadastro de produtos e kits (módulo 5).
var (
	// RN-034: outro produto já usa o endereço.
	ErrSlugDoProdutoEmUso = errors.New("product slug already in use")
	// RN-048: outro kit já usa o slug tirado do título.
	ErrSlugDoKitEmUso = errors.New("kit slug already in use")
)

// ErroEmUso é a exclusão recusada porque o item está em uso (RN-041, RN-049). A mensagem diz
// onde, para o admin saber o que fazer.
type ErroEmUso struct {
	Mensagem string
}

func (e *ErroEmUso) Error() string { return "in use" }

// ErroDeValidacao é a regra de campo que só o serviço consegue conferir. Vira ERR_VALIDACAO,
// com a mensagem em cada campo, no mesmo formato do erro de binding.
type ErroDeValidacao struct {
	// Campos liga o nome público do campo à mensagem para a pessoa.
	Campos map[string]string
}

func (e *ErroDeValidacao) Error() string { return "validation failed" }
