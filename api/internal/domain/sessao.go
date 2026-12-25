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
	// RN-012: o refresh anterior que reaparece até 30 segundos depois da troca, no mesmo
	// navegador, não é tratado como roubo. A troca pode ter sido feita sem a resposta chegar
	// (recarga, aba fechada, rede que caiu), e o navegador manda o cookie antigo de boa-fé.
	ToleranciaDoRefreshAnterior = 30 * time.Second
)

// Sessao é um login em um navegador. Refresh e fingerprint só existem aqui como hash.
type Sessao struct {
	ID                  uuid.UUID
	UsuarioID           uuid.UUID
	RefreshHash         string
	RefreshAnteriorHash string
	// RefreshTrocadoEm é a hora da última troca do refresh; nil enquanto ele não foi trocado.
	RefreshTrocadoEm  *time.Time
	FingerprintHash   string
	AbertaPorCodigoEm *time.Time
	ExpiraEm          time.Time
	RevogadaEm        *time.Time
	IP                *netip.Addr
	UserAgent         string
	CriadaEm          time.Time
}

// Revogada diz se a sessão foi encerrada por logout, troca de senha, reuso de refresh ou admin.
func (s Sessao) Revogada() bool { return s.RevogadaEm != nil }

// Vencida diz se passaram os 30 dias sem uso (RN-012).
func (s Sessao) Vencida(agora time.Time) bool { return !agora.Before(s.ExpiraEm) }

// RefreshAnteriorTolerado diz se o refresh anterior ainda está na janela de tolerância de
// RN-012. Quem chama confere antes que o fingerprint é o do mesmo navegador.
func (s Sessao) RefreshAnteriorTolerado(agora time.Time) bool {
	return s.RefreshTrocadoEm != nil && agora.Before(s.RefreshTrocadoEm.Add(ToleranciaDoRefreshAnterior))
}

// PodeTrocarSenhaSemAtual diz se a sessão ainda está na janela de RN-009.
func (s Sessao) PodeTrocarSenhaSemAtual(agora time.Time) bool {
	return s.AbertaPorCodigoEm != nil && agora.Before(s.AbertaPorCodigoEm.Add(JanelaDeTrocaSemSenhaAtual))
}
