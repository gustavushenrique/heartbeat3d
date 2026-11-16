package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Classe 08 do SQLSTATE: falha de conexão.
const classeFalhaDeConexao = "08"

// traduzir é o único lugar onde erro do pgx vira erro de domínio. Sem a tradução, uma
// situação que é 404 ou 409 chega ao cliente como 500 (docs/api/conventions.md §4). Cada
// módulo acrescenta aqui as violações de unicidade e de chave das tabelas dele.
func traduzir(err error) error {
	if err == nil {
		return nil
	}
	// Cancelamento e prazo são do chamador, e não do banco: sobem como vieram.
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("%w: %w", domain.ErrRegistroNaoEncontrado, err)
	}

	var erroPg *pgconn.PgError
	if errors.As(err, &erroPg) {
		if len(erroPg.Code) >= 2 && erroPg.Code[:2] == classeFalhaDeConexao {
			return fmt.Errorf("%w: %w", domain.ErrServicoIndisponivel, err)
		}
		return err
	}

	// Erro de rede antes de o banco responder: a conexão caiu ou nem abriu.
	var erroConexao *pgconn.ConnectError
	if errors.As(err, &erroConexao) {
		return fmt.Errorf("%w: %w", domain.ErrServicoIndisponivel, err)
	}
	return err
}
