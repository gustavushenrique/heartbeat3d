package domain

import (
	"net/netip"
	"time"

	"github.com/google/uuid"
)

// MotivoRevogacao diz por que a sessão foi encerrada. Os valores são os do CHECK de
// sessao.motivo_revogacao.
type MotivoRevogacao string

const (
	RevogadaPorLogout          MotivoRevogacao = "LOGOUT"
	RevogadaPorSenhaAlterada   MotivoRevogacao = "SENHA_ALTERADA"
	RevogadaPorSenhaRedefinida MotivoRevogacao = "SENHA_REDEFINIDA"
	RevogadaPorReusoDeRefresh  MotivoRevogacao = "REUSO_DE_REFRESH"
	RevogadaPeloAdmin          MotivoRevogacao = "ADMIN"
)

const (
	// RN-012: a sessão vale 30 dias a partir do último uso.
	ValidadeDaSessao = 30 * 24 * time.Hour
	// RN-009: depois de entrar com código, a senha pode ser trocada sem a atual por 15 minutos.
	JanelaDeTrocaSemSenhaAtual = 15 * time.Minute
)

// Sessao é um login em um navegador. Refresh e fingerprint só existem aqui como hash.
type Sessao struct {
	ID                  uuid.UUID
	UsuarioID           uuid.UUID
	RefreshHash         string
	RefreshAnteriorHash string
	FingerprintHash     string
	AbertaPorCodigoEm   *time.Time
	ExpiraEm            time.Time
	RevogadaEm          *time.Time
	IP                  *netip.Addr
	UserAgent           string
}

// Revogada diz se a sessão foi encerrada por logout, troca de senha, reuso de refresh ou admin.
func (s Sessao) Revogada() bool { return s.RevogadaEm != nil }

// Vencida diz se passaram os 30 dias sem uso (RN-012).
func (s Sessao) Vencida(agora time.Time) bool { return !agora.Before(s.ExpiraEm) }

// PodeTrocarSenhaSemAtual diz se a sessão ainda está na janela de RN-009.
func (s Sessao) PodeTrocarSenhaSemAtual(agora time.Time) bool {
	return s.AbertaPorCodigoEm != nil && agora.Before(s.AbertaPorCodigoEm.Add(JanelaDeTrocaSemSenhaAtual))
}
