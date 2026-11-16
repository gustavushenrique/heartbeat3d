// Package sessao leva, no contexto da requisição, quem está autenticado. O middleware de
// autenticação escreve; handlers e serviços leem. Fica num pacote próprio para o serviço não
// depender do Gin nem do middleware.
package sessao

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Atual é a sessão conferida no banco nesta requisição (RN-011). O papel vem do banco, e não
// do token: rebaixar alguém vale na requisição seguinte (RN-014).
type Atual struct {
	SessaoID          uuid.UUID
	UsuarioID         uuid.UUID
	Papel             domain.Papel
	AbertaPorCodigoEm *time.Time
}

// EhAdmin diz se a pessoa alcança as rotas /admin.
func (a Atual) EhAdmin() bool { return a.Papel == domain.PapelAdmin }

type chave struct{}

// NoContexto devolve um contexto que carrega a sessão.
func NoContexto(ctx context.Context, atual Atual) context.Context {
	return context.WithValue(ctx, chave{}, atual)
}

// DoContexto devolve a sessão da requisição. O segundo valor é false em rota sem autenticação.
func DoContexto(ctx context.Context) (Atual, bool) {
	atual, ok := ctx.Value(chave{}).(Atual)
	return atual, ok
}
