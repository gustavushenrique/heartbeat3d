package credencial

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const pepperDeTeste = "pepper-de-teste-com-32-caracteres-ou-mais"

// Parâmetros baixos, para os testes que não são sobre o custo.
var leves = Parametros{MemoriaKiB: 64, Iteracoes: 1, Paralelismo: 1, TamanhoSalt: 16, TamanhoHash: 32}

func TestHashDeSenhaUsaOsParametrosMinimosDeRN003(t *testing.T) {
	hash, err := NewCofre(pepperDeTeste).HashSenha("Senha@Forte1")
	require.NoError(t, err)

	assert.True(t, strings.HasPrefix(hash, "$argon2id$v=19$m=65536,t=3,p=2$"), "formato PHC com 64 MiB, 3 iterações e paralelismo 2: %s", hash)
	p, salt, resumo, err := lerPHC(hash)
	require.NoError(t, err)
	assert.Equal(t, uint32(64*1024), p.MemoriaKiB)
	assert.Len(t, salt, 16)
	assert.Len(t, resumo, 32)
}

func TestConferirSenha(t *testing.T) {
	cofre := NewCofre(pepperDeTeste).ComParametros(leves)
	hash, err := cofre.HashSenha("Senha@Forte1")
	require.NoError(t, err)

	confere, refazer, err := cofre.ConferirSenha(hash, "Senha@Forte1")
	require.NoError(t, err)
	assert.True(t, confere)
	assert.False(t, refazer)

	confere, _, err = cofre.ConferirSenha(hash, "Senha@Forte2")
	require.NoError(t, err)
	assert.False(t, confere)

	outro, err := cofre.HashSenha("Senha@Forte1")
	require.NoError(t, err)
	assert.NotEqual(t, hash, outro, "o salt é sorteado a cada hash")
}

func TestSenhaNaoConfereComOutroPepper(t *testing.T) {
	hash, err := NewCofre(pepperDeTeste).ComParametros(leves).HashSenha("Senha@Forte1")
	require.NoError(t, err)

	confere, _, err := NewCofre("outro-pepper-com-32-caracteres-ou-mais!!").ComParametros(leves).ConferirSenha(hash, "Senha@Forte1")
	require.NoError(t, err)
	assert.False(t, confere, "sem o pepper, o hash do banco não basta para conferir a senha")
}

// RN-003: hash com parâmetros abaixo do atual é refeito no próximo login que acertar.
func TestHashAntigoPedeParaSerRefeito(t *testing.T) {
	antigo := NewCofre(pepperDeTeste).ComParametros(leves)
	hash, err := antigo.HashSenha("Senha@Forte1")
	require.NoError(t, err)

	mais := leves
	mais.Iteracoes = 2
	confere, refazer, err := NewCofre(pepperDeTeste).ComParametros(mais).ConferirSenha(hash, "Senha@Forte1")
	require.NoError(t, err)
	assert.True(t, confere)
	assert.True(t, refazer)
}

func TestHashEmFormatoDesconhecidoEhErro(t *testing.T) {
	cofre := NewCofre(pepperDeTeste)
	for _, hash := range []string{"", "senha-em-claro", "$2a$10$abcdefghijklmnopqrstuv", "$argon2id$v=19$m=0,t=0,p=0$c2FsdA$aGFzaA"} {
		_, _, err := cofre.ConferirSenha(hash, "qualquer")
		assert.ErrorIs(t, err, ErrHashInvalido, hash)
	}
}

func TestResumoDependeDoPepper(t *testing.T) {
	cofre := NewCofre(pepperDeTeste)
	resumo := cofre.Resumo("123456")

	assert.Len(t, resumo, 64)
	assert.NotContains(t, resumo, "123456")
	assert.True(t, cofre.ResumoConfere(resumo, "123456"))
	assert.False(t, cofre.ResumoConfere(resumo, "123457"))
	assert.NotEqual(t, resumo, NewCofre("outro-pepper-com-32-caracteres-ou-mais!!").Resumo("123456"))
}

func TestNovoCodigoTemSeisDigitos(t *testing.T) {
	vistos := map[string]bool{}
	for i := 0; i < 200; i++ {
		codigo, err := NovoCodigo(6)
		require.NoError(t, err)
		require.Regexp(t, `^[0-9]{6}$`, codigo)
		vistos[codigo] = true
	}
	assert.Greater(t, len(vistos), 190, "os códigos são sorteados, e não sequenciais")
}

func TestNovoSegredoNaoSeRepete(t *testing.T) {
	a, err := NovoSegredo()
	require.NoError(t, err)
	b, err := NovoSegredo()
	require.NoError(t, err)
	assert.NotEqual(t, a, b)
	assert.GreaterOrEqual(t, len(a), 43)
}
