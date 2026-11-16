// Package token emite e valida o token de acesso: um JWT curto, que diz quem é a pessoa e de
// qual sessão ele saiu. O papel não vai nele: é lido do banco a cada requisição (RN-014).
package token

import (
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

var (
	// ErrExpirado é o token bem formado e assinado que passou da validade: o cliente renova.
	ErrExpirado = errors.New("token: expirado")
	// ErrInvalido é todo o resto: assinatura errada, algoritmo trocado, campo faltando.
	ErrInvalido = errors.New("token: inválido")
)

// Declaracoes é o que o token carrega (RN-011).
type Declaracoes struct {
	UsuarioID uuid.UUID
	SessaoID  uuid.UUID
	// Fingerprint é o resumo do cookie que amarra o token ao navegador. Token copiado sem o
	// cookie não serve.
	Fingerprint string
}

type declaracoesJWT struct {
	SessaoID    string `json:"sid"`
	Fingerprint string `json:"fgp"`
	jwt.RegisteredClaims
}

// Emissor assina e confere tokens com o segredo do servidor.
type Emissor struct {
	segredo  []byte
	validade time.Duration
}

// NewEmissor recebe o segredo e a validade já conferidos pela configuração.
func NewEmissor(segredo string, validade time.Duration) *Emissor {
	return &Emissor{segredo: []byte(segredo), validade: validade}
}

// Validade é quanto tempo o token vale. O front usa para renovar antes do vencimento.
func (e *Emissor) Validade() time.Duration { return e.validade }

// Emitir assina um token que vence em `Validade` a partir de `agora`.
func (e *Emissor) Emitir(d Declaracoes, agora time.Time) (string, error) {
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, declaracoesJWT{
		SessaoID:    d.SessaoID.String(),
		Fingerprint: d.Fingerprint,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   d.UsuarioID.String(),
			IssuedAt:  jwt.NewNumericDate(agora),
			ExpiresAt: jwt.NewNumericDate(agora.Add(e.validade)),
		},
	})
	assinado, err := token.SignedString(e.segredo)
	if err != nil {
		return "", fmt.Errorf("assinar o token: %w", err)
	}
	return assinado, nil
}

// Validar confere a assinatura e a validade. Só aceita HS256: sem fixar o algoritmo, um token
// com "alg: none" ou assinado com outra família passaria.
func (e *Emissor) Validar(texto string, agora time.Time) (Declaracoes, error) {
	var lidas declaracoesJWT
	_, err := jwt.ParseWithClaims(texto, &lidas,
		func(*jwt.Token) (any, error) { return e.segredo, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithExpirationRequired(),
		jwt.WithTimeFunc(func() time.Time { return agora }),
	)
	if err != nil {
		if errors.Is(err, jwt.ErrTokenExpired) {
			return Declaracoes{}, ErrExpirado
		}
		return Declaracoes{}, ErrInvalido
	}

	usuarioID, err := uuid.Parse(lidas.Subject)
	if err != nil {
		return Declaracoes{}, ErrInvalido
	}
	sessaoID, err := uuid.Parse(lidas.SessaoID)
	if err != nil || lidas.Fingerprint == "" {
		return Declaracoes{}, ErrInvalido
	}
	return Declaracoes{UsuarioID: usuarioID, SessaoID: sessaoID, Fingerprint: lidas.Fingerprint}, nil
}
