package domain

import (
	"fmt"
	"time"

	"github.com/google/uuid"
)

// FinalidadeCodigo diz para que o código foi pedido. Os valores são os do CHECK de
// codigo_verificacao.finalidade.
type FinalidadeCodigo string

const (
	CodigoCadastro FinalidadeCodigo = "CADASTRO"
	// "Esqueci minha senha" e conta sem senha (RN-009).
	CodigoAcesso     FinalidadeCodigo = "ACESSO"
	CodigoTrocaEmail FinalidadeCodigo = "TROCA_EMAIL"
)

// RN-005: os números do código de verificação.
const (
	DigitosDoCodigo          = 6
	ValidadeDoCodigo         = 15 * time.Minute
	MaximoTentativasCodigo   = 5
	EsperaParaReenviarCodigo = 60 * time.Second
)

// CodigoVerificacao é um código enviado por e-mail. Só o HMAC dele é guardado.
type CodigoVerificacao struct {
	ID           uuid.UUID
	UsuarioID    uuid.UUID
	Finalidade   FinalidadeCodigo
	CodigoHash   string
	Tentativas   int
	ExpiraEm     time.Time
	UsadoEm      *time.Time
	InvalidadoEm *time.Time
	CriadoEm     time.Time
}

// Vivo diz se o código ainda pode ser conferido: não foi usado, não foi substituído nem morto
// por tentativas, e está dentro da validade.
func (c CodigoVerificacao) Vivo(agora time.Time) bool {
	return c.UsadoEm == nil && c.InvalidadoEm == nil && agora.Before(c.ExpiraEm)
}

// DepoisDeErro devolve a nova contagem e se o código morreu: a quinta tentativa errada o
// invalida (RN-005).
func (c CodigoVerificacao) DepoisDeErro() (tentativas int, morreu bool) {
	tentativas = c.Tentativas + 1
	if tentativas >= MaximoTentativasCodigo {
		return MaximoTentativasCodigo, true
	}
	return tentativas, false
}

// ErroReenvioCedoDemais é o pedido de código antes dos 60 segundos (RN-005). Leva quanto
// falta, que vira o Retry-After da resposta.
type ErroReenvioCedoDemais struct {
	Espera time.Duration
}

func (e *ErroReenvioCedoDemais) Error() string {
	return fmt.Sprintf("code requested too soon: retry in %s", e.Espera)
}
