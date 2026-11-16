package token

import (
	"encoding/base64"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const segredoDeTeste = "segredo-de-teste-com-32-caracteres-ou-mais"

func declaracoesDeTeste() Declaracoes {
	return Declaracoes{UsuarioID: uuid.Must(uuid.NewV7()), SessaoID: uuid.Must(uuid.NewV7()), Fingerprint: "resumo-do-fingerprint"}
}

func TestTokenVaiEVolta(t *testing.T) {
	emissor := NewEmissor(segredoDeTeste, 15*time.Minute)
	agora := time.Date(2026, 11, 16, 12, 0, 0, 0, time.UTC)
	d := declaracoesDeTeste()

	texto, err := emissor.Emitir(d, agora)
	require.NoError(t, err)

	lidas, err := emissor.Validar(texto, agora.Add(14*time.Minute))
	require.NoError(t, err)
	assert.Equal(t, d, lidas)
}

// RN-014: o papel é lido do banco a cada requisição, e por isso não pode estar no token.
func TestTokenNaoLevaPapelNemDadoPessoal(t *testing.T) {
	texto, err := NewEmissor(segredoDeTeste, 15*time.Minute).Emitir(declaracoesDeTeste(), time.Now())
	require.NoError(t, err)

	corpo, err := base64.RawURLEncoding.DecodeString(strings.Split(texto, ".")[1])
	require.NoError(t, err)
	for _, proibido := range []string{"papel", "role", "ADMIN", "CLIENTE", "email", "nome"} {
		assert.NotContains(t, string(corpo), proibido)
	}
}

func TestTokenVencido(t *testing.T) {
	emissor := NewEmissor(segredoDeTeste, 15*time.Minute)
	agora := time.Date(2026, 11, 16, 12, 0, 0, 0, time.UTC)
	texto, err := emissor.Emitir(declaracoesDeTeste(), agora)
	require.NoError(t, err)

	_, err = emissor.Validar(texto, agora.Add(15*time.Minute+time.Second))
	assert.ErrorIs(t, err, ErrExpirado)
}

func TestTokenInvalido(t *testing.T) {
	emissor := NewEmissor(segredoDeTeste, 15*time.Minute)
	agora := time.Now()
	d := declaracoesDeTeste()

	deOutroSegredo, err := NewEmissor("outro-segredo-com-32-caracteres-ou-mais!!", time.Minute).Emitir(d, agora)
	require.NoError(t, err)

	// "alg: none": o ataque clássico de quem tira a assinatura do token.
	semAssinatura, err := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{
		"sub": d.UsuarioID.String(), "sid": d.SessaoID.String(), "fgp": "x", "exp": agora.Add(time.Hour).Unix(),
	}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	require.NoError(t, err)

	semValidade, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": d.UsuarioID.String(), "sid": d.SessaoID.String(), "fgp": "x",
	}).SignedString([]byte(segredoDeTeste))
	require.NoError(t, err)

	semSessao, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": d.UsuarioID.String(), "fgp": "x", "exp": agora.Add(time.Hour).Unix(),
	}).SignedString([]byte(segredoDeTeste))
	require.NoError(t, err)

	for nome, texto := range map[string]string{
		"vazio": "", "lixo": "a.b.c", "outro segredo": deOutroSegredo,
		"sem assinatura": semAssinatura, "sem validade": semValidade, "sem sessão": semSessao,
	} {
		_, err := emissor.Validar(texto, agora)
		assert.ErrorIs(t, err, ErrInvalido, nome)
	}
}
