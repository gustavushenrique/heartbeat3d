package domain

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestProximaTentativaEmail(t *testing.T) {
	casos := []struct {
		falhasAnteriores int
		tentativas       int
		situacao         SituacaoEmail
		espera           time.Duration
	}{
		{0, 1, EmailPendente, time.Minute},
		{1, 2, EmailPendente, 5 * time.Minute},
		{2, 3, EmailPendente, 15 * time.Minute},
		{3, 4, EmailPendente, 60 * time.Minute},
		{4, 5, EmailFalhou, 0},
		// Contagem acima do teto não estoura o CHECK da coluna.
		{9, 5, EmailFalhou, 0},
	}
	for _, c := range casos {
		tentativas, situacao, espera := ProximaTentativaEmail(c.falhasAnteriores)
		assert.Equal(t, c.tentativas, tentativas, "falhas anteriores: %d", c.falhasAnteriores)
		assert.Equal(t, c.situacao, situacao, "falhas anteriores: %d", c.falhasAnteriores)
		assert.Equal(t, c.espera, espera, "falhas anteriores: %d", c.falhasAnteriores)
	}
}

func TestNovoIDEhUUIDv7(t *testing.T) {
	// Com google/uuid abaixo da 1.6 o código compila e gera v4: a ordenação por tempo some
	// sem erro nenhum (docs/base/stack.md).
	assert.EqualValues(t, 7, NovoID().Version())
}
