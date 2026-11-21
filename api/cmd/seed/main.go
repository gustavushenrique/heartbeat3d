// Comando seed: põe no banco o catálogo inicial (PT-020), a partir de db/seed/*.json.
//
//	seed
//
// Pode rodar quantas vezes for preciso: só cria o que ainda não existe, pelo slug, e nunca
// sobrescreve o que o admin editou. No ambiente local o Compose roda o seed sozinho, depois
// das migrações.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/db/seed"
	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
)

func main() {
	if err := executar(); err != nil {
		fmt.Fprintln(os.Stderr, "seed:", err)
		os.Exit(1)
	}
}

func executar() error {
	cfg, err := config.Carregar()
	if err != nil {
		return err
	}
	ctx, cancelar := context.WithTimeout(context.Background(), time.Minute)
	defer cancelar()

	// Conecta como hb3d_app, como a API: o seed só inclui linhas, e o papel da aplicação
	// tem exatamente essa permissão.
	pool, err := postgres.Conectar(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	resumo, err := seed.Aplicar(ctx, pool)
	if err != nil {
		return err
	}
	slog.Info("seed aplicado",
		"materiais", resumo.Materiais, "cores", resumo.Cores, "paletas", resumo.Paletas,
		"formatos", resumo.Formatos, "acabamentos", resumo.Acabamentos, "frases", resumo.Frases,
		"montador", resumo.Montador, "categorias", resumo.Categorias, "profissoes", resumo.Profissoes,
		"produtos", resumo.Produtos, "kits", resumo.Kits, "banners", resumo.Banners)
	return nil
}
