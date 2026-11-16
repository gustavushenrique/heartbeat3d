package domain

import (
	"net/netip"

	"github.com/google/uuid"
)

// EventoAuditoria é uma linha da trilha (RN-141): quem, o quê e só os campos que mudaram.
type EventoAuditoria struct {
	Entidade   string
	EntidadeID uuid.UUID
	Acao       AcaoAuditoria
	// Alteracoes é `{ "campo": { "de": x, "para": y } }`, sem campo sensível (RN-143).
	Alteracoes map[string]Alteracao
	Origem     OrigemAuditoria
	UsuarioID  *uuid.UUID
	RequestID  string
	IP         *netip.Addr
}

// Alteracao é o valor anterior e o novo de um campo.
type Alteracao struct {
	De   any `json:"de"`
	Para any `json:"para"`
}

// AcaoAuditoria usa os valores do CHECK de evento_auditoria.acao.
type AcaoAuditoria string

const (
	AuditoriaCriar    AcaoAuditoria = "CRIAR"
	AuditoriaAlterar  AcaoAuditoria = "ALTERAR"
	AuditoriaExcluir  AcaoAuditoria = "EXCLUIR"
	AuditoriaStatus   AcaoAuditoria = "STATUS"
	AuditoriaEstornar AcaoAuditoria = "ESTORNAR"
)

// OrigemAuditoria usa os valores do CHECK de evento_auditoria.origem.
type OrigemAuditoria string

const (
	AuditoriaAdmin   OrigemAuditoria = "ADMIN"
	AuditoriaCliente OrigemAuditoria = "CLIENTE"
	AuditoriaSistema OrigemAuditoria = "SISTEMA"
	AuditoriaWebhook OrigemAuditoria = "WEBHOOK"
)
