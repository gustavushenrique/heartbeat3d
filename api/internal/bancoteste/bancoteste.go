// Package bancoteste sobe um Postgres real e descartável para os testes, montado do mesmo
// jeito que o do ambiente local: o script de inicialização cria o papel da aplicação e as
// migrações rodam como o dono. Unicidade parcial, CHECK, trava de linha e permissão de papel
// só existem no banco; SQL simulado responderia o que o teste mandasse (docs/base/stack.md).
package bancoteste

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/golang-migrate/migrate/v4"
	// Driver do banco e leitor de arquivos das migrações.
	_ "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	_ "github.com/golang-migrate/migrate/v4/source/file"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"
)

const (
	imagem    = "postgres:18"
	nomeBanco = "hb3d"
	dono      = "hb3d"
	senhaDono = "senha-do-dono-nos-testes"
	papelApp  = "hb3d_app"
	senhaApp  = "senha-da-aplicacao-nos-testes"
)

// Banco são as duas conexões que os testes usam.
type Banco struct {
	// Dono é quem roda as migrações. Os testes o usam para preparar e conferir dados.
	Dono *pgxpool.Pool
	// App é o papel com que a API e o worker conectam, com as permissões reais.
	App *pgxpool.Pool

	conteiner *postgres.PostgresContainer
}

// Subir cria o container, o papel da aplicação e o schema. É chamado uma vez por pacote, no
// TestMain; o Encerrar derruba tudo.
func Subir(ctx context.Context) (*Banco, error) {
	raiz := raizDaAPI()

	conteiner, err := postgres.Run(ctx, imagem,
		postgres.WithDatabase(nomeBanco),
		postgres.WithUsername(dono),
		postgres.WithPassword(senhaDono),
		postgres.WithInitScripts(filepath.Join(raiz, "db", "init", "01-papel-app.sql")),
		testcontainers.WithEnv(map[string]string{
			"HB3D_APP_PASSWORD": senhaApp,
			"TZ":                "UTC",
		}),
		postgres.BasicWaitStrategies(),
	)
	if err != nil {
		return nil, fmt.Errorf("subir o postgres: %w", err)
	}
	banco := &Banco{conteiner: conteiner}

	host, err := conteiner.Host(ctx)
	if err != nil {
		return nil, errors.Join(err, banco.Encerrar(ctx))
	}
	porta, err := conteiner.MappedPort(ctx, "5432/tcp")
	if err != nil {
		return nil, errors.Join(err, banco.Encerrar(ctx))
	}
	url := func(esquema, usuario, senha string) string {
		return fmt.Sprintf("%s://%s:%s@%s:%s/%s?sslmode=disable", esquema, usuario, senha, host, porta.Port(), nomeBanco)
	}

	migracoes, err := migrate.New("file://"+filepath.Join(raiz, "db", "migrations"), url("pgx5", dono, senhaDono))
	if err != nil {
		return nil, errors.Join(fmt.Errorf("abrir as migrações: %w", err), banco.Encerrar(ctx))
	}
	if err := migracoes.Up(); err != nil {
		return nil, errors.Join(fmt.Errorf("aplicar as migrações: %w", err), banco.Encerrar(ctx))
	}
	if erroFonte, erroBanco := migracoes.Close(); erroFonte != nil || erroBanco != nil {
		return nil, errors.Join(erroFonte, erroBanco, banco.Encerrar(ctx))
	}

	if banco.Dono, err = pgxpool.New(ctx, url("postgres", dono, senhaDono)); err != nil {
		return nil, errors.Join(err, banco.Encerrar(ctx))
	}
	if banco.App, err = pgxpool.New(ctx, url("postgres", papelApp, senhaApp)); err != nil {
		return nil, errors.Join(err, banco.Encerrar(ctx))
	}
	if err := banco.App.Ping(ctx); err != nil {
		return nil, errors.Join(fmt.Errorf("conectar como %s: %w", papelApp, err), banco.Encerrar(ctx))
	}
	return banco, nil
}

// Encerrar fecha as conexões e remove o container.
func (b *Banco) Encerrar(ctx context.Context) error {
	if b.Dono != nil {
		b.Dono.Close()
	}
	if b.App != nil {
		b.App.Close()
	}
	return testcontainers.TerminateContainer(b.conteiner)
}

// Limpar esvazia as tabelas indicadas, como dono, para um teste não ver os dados do outro.
func (b *Banco) Limpar(t *testing.T, tabelas ...string) {
	t.Helper()
	for _, tabela := range tabelas {
		// O nome da tabela vem do próprio teste, e TRUNCATE não aceita parâmetro.
		if _, err := b.Dono.Exec(context.Background(), "TRUNCATE TABLE "+tabela+" CASCADE"); err != nil {
			t.Fatalf("limpar %s: %v", tabela, err)
		}
	}
}

// raizDaAPI acha a pasta api/ a partir deste arquivo, para o teste funcionar de qualquer
// pacote.
func raizDaAPI() string {
	_, arquivo, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(arquivo), "..", "..")
}
