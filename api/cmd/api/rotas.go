package main

import (
	"context"

	"github.com/gin-gonic/gin"

	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/middleware"
)

// Cabeçalhos de onde sai o IP do visitante, em ordem. Na produção a requisição chega pelo
// túnel do Cloudflare, que informa o IP real no CF-Connecting-IP. O Gin só lê esses
// cabeçalhos quando a conexão vem de uma rede de TRUSTED_PROXIES; de qualquer outro lugar,
// vale o IP da conexão, e o cabeçalho forjado é ignorado.
var cabecalhosDeIP = []string{"CF-Connecting-IP", "X-Forwarded-For"}

// dependencias é o que as rotas precisam para existir. Cresce a cada módulo.
type dependencias struct {
	saude *handler.SaudeHandler
}

// novoRoteador monta os middlewares e registra as rotas. Toda rota registrada aqui precisa
// estar em openapi.yaml: um teste confere.
func novoRoteador(ctx context.Context, cfg config.Config, deps dependencias) (*gin.Engine, error) {
	if cfg.EmProducao() {
		gin.SetMode(gin.ReleaseMode)
	}
	handler.ConfigurarValidacao()

	roteador := gin.New()
	roteador.RemoteIPHeaders = cabecalhosDeIP
	if err := roteador.SetTrustedProxies(cfg.TrustedProxies); err != nil {
		return nil, err
	}
	roteador.NoRoute(handler.RotaNaoEncontrada)

	// A ordem importa. O log fica por fora da recuperação para registrar o 500 de um pânico,
	// e os limites vêm antes de qualquer trabalho.
	roteador.Use(
		middleware.RequestID(),
		middleware.Log(),
		middleware.Recuperacao(),
		middleware.CORS(cfg.AppURL),
		middleware.NewLimitadorPorIP(ctx, cfg.LimitePorMinuto).Middleware(),
		middleware.LimiteDeCorpo(middleware.LimiteCorpoJSON),
	)

	// Infraestrutura, fora de /api/v1.
	roteador.GET("/health", deps.saude.Health)
	roteador.GET("/ready", deps.saude.Ready)

	return roteador, nil
}
