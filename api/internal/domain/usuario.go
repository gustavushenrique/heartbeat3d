package domain

import (
	"strings"
	"time"

	"github.com/google/uuid"
)

// Papel decide o que a pessoa alcança (RN-014). Os valores são os do CHECK de usuario.papel.
type Papel string

const (
	PapelCliente Papel = "CLIENTE"
	PapelAdmin   Papel = "ADMIN"
)

// StatusUsuario é o estado da conta. Os valores são os do CHECK de usuario.status.
type StatusUsuario string

const (
	// Cadastro feito, código ainda não informado (RN-004).
	UsuarioPendente StatusUsuario = "PENDENTE_VERIFICACAO"
	UsuarioAtivo    StatusUsuario = "ATIVO"
	// Ação do admin. Não é o bloqueio temporário do login por senha (SenhaBloqueadaAte).
	UsuarioBloqueado StatusUsuario = "BLOQUEADO"
)

// OrigemUsuario diz como a conta nasceu. Os valores são os do CHECK de usuario.origem.
type OrigemUsuario string

const (
	OrigemCadastro OrigemUsuario = "CADASTRO"
	OrigemCheckout OrigemUsuario = "CHECKOUT"
)

// RN-008: cinco senhas erradas seguidas bloqueiam o login por senha por 15 minutos.
const (
	MaximoSenhasErradas = 5
	BloqueioDaSenha     = 15 * time.Minute
)

// Usuario é a pessoa que entra na loja, cliente ou admin.
type Usuario struct {
	ID    uuid.UUID
	Nome  string
	Email string
	// CPF só com dígitos; vazio enquanto a pessoa não informa (RN-020).
	CPF string
	// SenhaHash vazio é estado válido: conta criada numa compra, ainda sem senha (RN-010).
	SenhaHash         string
	Papel             Papel
	Status            StatusUsuario
	Origem            OrigemUsuario
	EmailVerificadoEm *time.Time
	TentativasSenha   int
	SenhaBloqueadaAte *time.Time
}

// TemSenha diz se a conta já definiu uma senha.
func (u Usuario) TemSenha() bool { return u.SenhaHash != "" }

// SenhaBloqueada diz se o login por senha está no bloqueio temporário de RN-008.
func (u Usuario) SenhaBloqueada(agora time.Time) bool {
	return u.SenhaBloqueadaAte != nil && agora.Before(*u.SenhaBloqueadaAte)
}

// DepoisDeSenhaErrada devolve a nova contagem e, na quinta falha, até quando o login por
// senha fica bloqueado (RN-008). No bloqueio a contagem zera: quando ele termina, a pessoa
// tem as cinco tentativas de volta.
func (u Usuario) DepoisDeSenhaErrada(agora time.Time) (tentativas int, bloqueadaAte *time.Time) {
	tentativas = u.TentativasSenha + 1
	if tentativas >= MaximoSenhasErradas {
		ate := agora.Add(BloqueioDaSenha)
		return 0, &ate
	}
	return tentativas, nil
}

// NormalizarEmail tira os espaços das pontas (RN-001). A comparação sem diferenciar maiúscula
// é do banco (citext); o texto é guardado como a pessoa digitou.
func NormalizarEmail(email string) string {
	return strings.TrimSpace(email)
}

// NormalizarNome tira os espaços das pontas e os repetidos no meio.
func NormalizarNome(nome string) string {
	return strings.Join(strings.Fields(nome), " ")
}

// NomeCompleto confere que há nome e sobrenome (RN-020).
func NomeCompleto(nome string) bool {
	return len(strings.Fields(nome)) >= 2
}

// PrimeiroNome é como os e-mails chamam a pessoa.
func PrimeiroNome(nome string) string {
	partes := strings.Fields(nome)
	if len(partes) == 0 {
		return ""
	}
	return partes[0]
}
