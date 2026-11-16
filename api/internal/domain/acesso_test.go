package domain

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// RN-002: a resposta lista tudo o que falta, não só o primeiro item.
func TestValidarSenha(t *testing.T) {
	casos := []struct {
		senha  string
		faltas []string
	}{
		{"Senha@Forte1", nil},
		{"Ab1!abcd", nil},
		// Especial é qualquer caractere que não seja letra nem número, inclusive o espaço.
		{"Senha Forte1", nil},
		{"Çenha@Forté1", nil},
		{"", []string{"pelo menos 8 caracteres", "letra maiúscula", "letra minúscula", "número", "caractere especial"}},
		{"abc", []string{"pelo menos 8 caracteres", "letra maiúscula", "número", "caractere especial"}},
		{"senhafraca", []string{"letra maiúscula", "número", "caractere especial"}},
		{"SENHA@FORTE1", []string{"letra minúscula"}},
		{"Senha@Forte", []string{"número"}},
		{"SenhaForte1", []string{"caractere especial"}},
		{"Ab1!" + strings.Repeat("a", 125), []string{"no máximo 128 caracteres"}},
	}
	for _, c := range casos {
		err := ValidarSenha(c.senha)
		if c.faltas == nil {
			assert.NoError(t, err, c.senha)
			continue
		}
		var fraca *ErroSenhaFraca
		require.ErrorAs(t, err, &fraca, c.senha)
		assert.Equal(t, c.faltas, fraca.Faltas, c.senha)
	}
}

func TestSenhaDe128CaracteresPassa(t *testing.T) {
	assert.NoError(t, ValidarSenha("Ab1!"+strings.Repeat("a", 124)))
}

func TestMensagemDaSenhaFraca(t *testing.T) {
	var fraca *ErroSenhaFraca
	require.ErrorAs(t, ValidarSenha("senhaforte1!"), &fraca)
	assert.Equal(t, "Falta: letra maiúscula", fraca.Mensagem())
}

// RN-008: a quinta senha errada bloqueia por 15 minutos.
func TestBloqueioDepoisDeCincoSenhasErradas(t *testing.T) {
	agora := time.Date(2026, 11, 16, 12, 0, 0, 0, time.UTC)

	tentativas, bloqueio := Usuario{TentativasSenha: 3}.DepoisDeSenhaErrada(agora)
	assert.Equal(t, 4, tentativas)
	assert.Nil(t, bloqueio)

	tentativas, bloqueio = Usuario{TentativasSenha: 4}.DepoisDeSenhaErrada(agora)
	assert.Zero(t, tentativas, "depois do bloqueio a pessoa tem as cinco tentativas de volta")
	require.NotNil(t, bloqueio)
	assert.Equal(t, agora.Add(15*time.Minute), *bloqueio)

	assert.True(t, Usuario{SenhaBloqueadaAte: bloqueio}.SenhaBloqueada(agora.Add(14*time.Minute)))
	assert.False(t, Usuario{SenhaBloqueadaAte: bloqueio}.SenhaBloqueada(agora.Add(15*time.Minute)))
}

// RN-005: cinco tentativas erradas invalidam o código.
func TestCodigoMorreNaQuintaTentativa(t *testing.T) {
	tentativas, morreu := CodigoVerificacao{Tentativas: 3}.DepoisDeErro()
	assert.Equal(t, 4, tentativas)
	assert.False(t, morreu)

	tentativas, morreu = CodigoVerificacao{Tentativas: 4}.DepoisDeErro()
	assert.Equal(t, 5, tentativas)
	assert.True(t, morreu)
}

func TestCodigoVivo(t *testing.T) {
	agora := time.Date(2026, 11, 16, 12, 0, 0, 0, time.UTC)
	vivo := CodigoVerificacao{ExpiraEm: agora.Add(time.Minute)}

	assert.True(t, vivo.Vivo(agora))
	assert.False(t, vivo.Vivo(agora.Add(time.Minute)), "vencido")

	usado := vivo
	usado.UsadoEm = &agora
	assert.False(t, usado.Vivo(agora))

	invalidado := vivo
	invalidado.InvalidadoEm = &agora
	assert.False(t, invalidado.Vivo(agora))
}

// RN-009: a troca de senha sem a atual vale 15 minutos depois de entrar com código.
func TestJanelaDeTrocaSemSenhaAtual(t *testing.T) {
	agora := time.Date(2026, 11, 16, 12, 0, 0, 0, time.UTC)

	assert.False(t, Sessao{}.PodeTrocarSenhaSemAtual(agora), "sessão aberta por senha")
	assert.True(t, Sessao{AbertaPorCodigoEm: &agora}.PodeTrocarSenhaSemAtual(agora.Add(14*time.Minute)))
	assert.False(t, Sessao{AbertaPorCodigoEm: &agora}.PodeTrocarSenhaSemAtual(agora.Add(15*time.Minute)))
}

func TestNomeEEmail(t *testing.T) {
	assert.Equal(t, "ana@exemplo.com", NormalizarEmail("  ana@exemplo.com "))
	assert.Equal(t, "Ana Souza", NormalizarNome("  Ana   Souza "))
	assert.True(t, NomeCompleto("Ana Souza"))
	assert.False(t, NomeCompleto("Ana"))
	assert.Equal(t, "Ana", PrimeiroNome("Ana Souza"))
}
