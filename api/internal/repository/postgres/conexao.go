// Package postgres é o acesso ao banco. Todo SQL é gerado pelo sqlc a partir de db/queries, e
// todo erro do driver é traduzido para erro de domínio aqui, antes de subir.
package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Conectar abre o pool e confere que o banco responde. O banco fora do ar derruba o processo
// na subida, em vez de aparecer como erro 500 na primeira requisição.
func Conectar(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("ler a URL do banco: %w", err)
	}
	// RN-152: a sessão trabalha em UTC, qualquer que seja o padrão do servidor.
	cfg.ConnConfig.RuntimeParams["timezone"] = "UTC"
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("abrir o pool do banco: %w", err)
	}

	ctxPing, cancelar := context.WithTimeout(ctx, 5*time.Second)
	defer cancelar()
	if err := pool.Ping(ctxPing); err != nil {
		pool.Close()
		return nil, fmt.Errorf("conferir o banco: %w", err)
	}
	return pool, nil
}

// Saude responde se o banco está aceitando consultas. É o que o /ready chama.
type Saude struct {
	pool *pgxpool.Pool
}

// NewSaude cria a checagem de saúde sobre o pool.
func NewSaude(pool *pgxpool.Pool) *Saude {
	return &Saude{pool: pool}
}

// Verificar faz um ping no banco.
func (s *Saude) Verificar(ctx context.Context) error {
	if err := s.pool.Ping(ctx); err != nil {
		return traduzir(err)
	}
	return nil
}
