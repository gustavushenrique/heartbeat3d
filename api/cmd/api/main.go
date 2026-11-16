// Comando api: o servidor HTTP da loja.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/armazenamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/middleware"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
)

// Tempo para as requisições em andamento terminarem depois do sinal de parada.
const prazoDeEncerramento = 20 * time.Second

func main() {
	if err := executar(); err != nil {
		slog.Error("a api parou com erro", "erro", err)
		os.Exit(1)
	}
}

func executar() error {
	cfg, err := config.Carregar()
	if err != nil {
		return err
	}
	configurarLog(cfg)

	// O contexto é cancelado no SIGINT e no SIGTERM, que é o que o Docker manda ao parar.
	ctx, parar := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer parar()

	pool, err := postgres.Conectar(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	arquivos := armazenamento.NewS3(armazenamento.ConfigS3{
		Endpoint:  cfg.S3.Endpoint,
		Regiao:    cfg.S3.Regiao,
		Bucket:    cfg.S3.Bucket,
		AccessKey: cfg.S3.AccessKey,
		SecretKey: cfg.S3.SecretKey,
	})

	roteador, err := novoRoteador(ctx, cfg, dependencias{
		saude: handler.NewSaudeHandler(
			handler.Dependencia{Nome: "banco", Verificador: postgres.NewSaude(pool)},
			handler.Dependencia{Nome: "armazenamento", Verificador: arquivos},
		),
	})
	if err != nil {
		return fmt.Errorf("montar as rotas: %w", err)
	}

	servidor := &http.Server{
		Addr:    fmt.Sprintf(":%d", cfg.Porta),
		Handler: roteador,
		// Sem prazos, uma conexão lenta de propósito ocupa o servidor indefinidamente.
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	erroDoServidor := make(chan error, 1)
	go func() {
		slog.Info("api no ar", "porta", cfg.Porta, "ambiente", cfg.Ambiente)
		if err := servidor.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			erroDoServidor <- err
		}
	}()

	select {
	case err := <-erroDoServidor:
		return fmt.Errorf("servidor http: %w", err)
	case <-ctx.Done():
	}

	slog.Info("encerrando a api")
	ctxEncerrar, cancelar := context.WithTimeout(context.Background(), prazoDeEncerramento)
	defer cancelar()
	if err := servidor.Shutdown(ctxEncerrar); err != nil {
		return fmt.Errorf("encerrar o servidor http: %w", err)
	}
	return nil
}

// configurarLog define o log padrão do processo: JSON em produção, texto no desenvolvimento,
// sempre com o request_id das requisições.
func configurarLog(cfg config.Config) {
	var nivel slog.Level
	// O valor já foi validado na configuração.
	_ = nivel.UnmarshalText([]byte(cfg.NivelLog))
	opcoes := &slog.HandlerOptions{Level: nivel}

	var manipulador slog.Handler = slog.NewTextHandler(os.Stdout, opcoes)
	if cfg.EmProducao() {
		manipulador = slog.NewJSONHandler(os.Stdout, opcoes)
	}
	slog.SetDefault(slog.New(middleware.ComRequestID(manipulador)))
}
