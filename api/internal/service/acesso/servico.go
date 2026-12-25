// Package acesso tem as regras de cadastro, login, código, sessão e papel (RN-001 a RN-016).
// Cada operação abre a transação, e dentro dela ficam a escrita, o e-mail da fila e a
// auditoria: ou existem todos, ou nenhum.
package acesso

import (
	"context"
	"fmt"
	"net/netip"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/token"
)

// Nomes dos formulários, informados ao widget do Turnstile e conferidos na volta (RN-158).
const (
	AcaoCadastro = "cadastro"
	AcaoReenvio  = "reenvio"
	AcaoLogin    = "login"
	AcaoCodigo   = "codigo"
)

// Piso do tempo de resposta das rotas que não podem contar se o e-mail existe (RN-006). Com
// o piso, o caminho que grava código e e-mail e o caminho que não grava nada demoram o mesmo.
const pisoDeRespostaNeutra = 300 * time.Millisecond

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.AcessoRepo, sobre o pool ou sobre uma transação.
type Repositorio interface {
	BuscarUsuarioPorEmailParaAlterar(ctx context.Context, email string) (domain.Usuario, error)
	BuscarUsuarioPorID(ctx context.Context, id uuid.UUID) (domain.Usuario, error)
	CriarUsuario(ctx context.Context, u domain.Usuario) error
	RefazerCadastroPendente(ctx context.Context, id uuid.UUID, nome, senhaHash string) error
	AtivarUsuario(ctx context.Context, id uuid.UUID) error
	RegistrarSenhaErrada(ctx context.Context, id uuid.UUID, tentativas int, bloqueadaAte *time.Time) error
	RegistrarLoginPorSenha(ctx context.Context, id uuid.UUID, senhaHashNovo string) error
	RegistrarLoginPorCodigo(ctx context.Context, id uuid.UUID) error
	DefinirSenha(ctx context.Context, id uuid.UUID, senhaHash string) error
	DefinirPapel(ctx context.Context, id uuid.UUID, papel domain.Papel) error

	CriarCodigo(ctx context.Context, c domain.CodigoVerificacao) error
	BuscarCodigoMaisRecente(ctx context.Context, usuarioID uuid.UUID, finalidade domain.FinalidadeCodigo) (domain.CodigoVerificacao, error)
	RegistrarCodigoErrado(ctx context.Context, id uuid.UUID, tentativas int, morreuEm *time.Time) error
	MarcarCodigoUsado(ctx context.Context, id uuid.UUID) error

	CriarSessao(ctx context.Context, s domain.Sessao) error
	BuscarSessaoPorID(ctx context.Context, id uuid.UUID) (domain.Sessao, error)
	BuscarSessaoPorRefresh(ctx context.Context, refreshHash string) (domain.Sessao, error)
	BuscarSessaoPorRefreshAnterior(ctx context.Context, refreshHash string) (domain.Sessao, error)
	RodarRefresh(ctx context.Context, id uuid.UUID, refreshHashNovo string, trocadoEm, expiraEm time.Time) error
	RevogarSessao(ctx context.Context, id uuid.UUID, motivo domain.MotivoRevogacao) error
	RevogarOutrasSessoes(ctx context.Context, usuarioID, sessaoAtualID uuid.UUID, motivo domain.MotivoRevogacao) (int64, error)
	EncerrarJanelaDeCodigo(ctx context.Context, id uuid.UUID) error

	EnfileirarEmail(ctx context.Context, email domain.Email) error
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
}

// Transacao roda a operação com um Repositorio preso a uma transação: commit quando ela
// devolve nil, rollback quando devolve erro.
type Transacao func(ctx context.Context, operacao func(Repositorio) error) error

// VerificadorHumano confere o token do Turnstile (RN-158).
type VerificadorHumano interface {
	Verificar(ctx context.Context, token, acao, ip string) error
}

// Dependencias é o que o binário entrega ao serviço.
type Dependencias struct {
	Transacao Transacao
	// Leitura é o repositório sobre o pool, para a consulta de toda requisição autenticada,
	// que não precisa de transação.
	Leitura Repositorio
	Cofre   *credencial.Cofre
	Emissor *token.Emissor
	Humano  VerificadorHumano
	// AppURL é a origem do front, para os links dos e-mails.
	AppURL string
	// Agora é o relógio. Vazio usa o do sistema; os testes passam um que eles adiantam, para
	// não esperar os 60 segundos do reenvio nem os 15 minutos do token.
	Agora func() time.Time
	// PisoNeutro troca o piso de resposta de RN-006. Zero usa o padrão.
	PisoNeutro time.Duration
}

// Servico é o módulo de acesso.
type Servico struct {
	transacao Transacao
	leitura   Repositorio
	cofre     *credencial.Cofre
	emissor   *token.Emissor
	humano    VerificadorHumano
	appURL    string

	reenvios *janelaDeReenvio
	// hashFicticio é conferido quando o e-mail não existe, para o login gastar o mesmo tempo
	// nos dois casos (RN-006).
	hashFicticio string
	pisoNeutro   time.Duration
	agora        func() time.Time
}

// New monta o serviço. O hash fictício é calculado uma vez, na subida.
func New(d Dependencias) (*Servico, error) {
	segredo, err := credencial.NovoSegredo()
	if err != nil {
		return nil, err
	}
	hashFicticio, err := d.Cofre.HashSenha(segredo)
	if err != nil {
		return nil, fmt.Errorf("preparar o hash fictício do login: %w", err)
	}
	agora := d.Agora
	if agora == nil {
		agora = time.Now
	}
	piso := d.PisoNeutro
	if piso == 0 {
		piso = pisoDeRespostaNeutra
	}
	return &Servico{
		transacao:    d.Transacao,
		leitura:      d.Leitura,
		cofre:        d.Cofre,
		emissor:      d.Emissor,
		humano:       d.Humano,
		appURL:       d.AppURL,
		reenvios:     novaJanelaDeReenvio(domain.EsperaParaReenviarCodigo),
		hashFicticio: hashFicticio,
		pisoNeutro:   piso,
		agora:        agora,
	}, nil
}

// Origem são os dados da requisição que o serviço guarda ou repassa.
type Origem struct {
	IP        *netip.Addr
	UserAgent string
	RequestID string
}

func (o Origem) ipComoTexto() string {
	if o.IP == nil {
		return ""
	}
	return o.IP.String()
}

// SessaoAberta é o resultado de login, verificação de código e renovação. Refresh e
// Fingerprint vão para os cookies, e nunca para o corpo da resposta.
type SessaoAberta struct {
	AccessToken      string
	ExpiraEmSegundos int
	Refresh          string
	Fingerprint      string
	Usuario          domain.Usuario
}

// EnvioDeCodigo é a resposta das rotas que mandam código: os mesmos números, exista ou não o
// e-mail (RN-006).
type EnvioDeCodigo struct {
	ReenvioEmSegundos int
	ValidadeEmMinutos int
}

func envioPadrao() EnvioDeCodigo {
	return EnvioDeCodigo{
		ReenvioEmSegundos: int(domain.EsperaParaReenviarCodigo.Seconds()),
		ValidadeEmMinutos: int(domain.ValidadeDoCodigo.Minutes()),
	}
}

// esperarPiso segura a resposta até o piso, contado do início da operação.
func (s *Servico) esperarPiso(ctx context.Context, inicio time.Time) {
	falta := s.pisoNeutro - time.Since(inicio)
	if falta <= 0 {
		return
	}
	relogio := time.NewTimer(falta)
	defer relogio.Stop()
	select {
	case <-relogio.C:
	case <-ctx.Done():
	}
}
