package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// EmTransacao roda `operacao` numa transação: commit quando ela devolve nil, rollback quando
// devolve erro ou entra em pânico. O serviço cria os repositórios sobre a transação recebida,
// e assim a escrita, o e-mail na fila e a auditoria existem juntos ou não existem.
func EmTransacao(ctx context.Context, pool *pgxpool.Pool, operacao func(tx pgx.Tx) error) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("abrir a transação: %w", traduzir(err))
	}
	// Depois do commit o rollback não faz nada. O contexto novo garante que ele acontece mesmo
	// quando o da requisição já foi cancelado.
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()

	if err := operacao(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
		return fmt.Errorf("confirmar a transação: %w", traduzir(err))
	}
	return nil
}
