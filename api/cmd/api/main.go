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

	"github.com/jackc/pgx/v5"

	"github.com/gustavushenrique/heartbeat3d/api/internal/armazenamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/cep"
	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/frete"
	"github.com/gustavushenrique/heartbeat3d/api/internal/handler"
	"github.com/gustavushenrique/heartbeat3d/api/internal/middleware"
	"github.com/gustavushenrique/heartbeat3d/api/internal/pagamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/acesso"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/banners"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/carrinho"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/catalogo"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/clientes"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/cupons"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/envio"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pagamentos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidosadmin"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/personalizacao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/producao"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/produtos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/token"
	"github.com/gustavushenrique/heartbeat3d/api/internal/verificacaohumana"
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

	servicoDeAcesso, err := acesso.New(acesso.Dependencias{
		// O serviço recebe o repositório já preso à transação: tudo o que ele grava numa
		// operação, inclusive o e-mail da fila, é confirmado junto.
		Transacao: func(ctx context.Context, operacao func(acesso.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewAcessoRepo(tx))
			})
		},
		Leitura: postgres.NewAcessoRepo(pool),
		Cofre:   credencial.NewCofre(cfg.PasswordPepper),
		Emissor: token.NewEmissor(cfg.JWTSecret, cfg.ValidadeDoToken),
		Humano:  verificacaohumana.NewTurnstile(cfg.Turnstile.Segredo, verificacaohumana.EnderecoDoCloudflare, cfg.Turnstile.Hostnames),
		AppURL:  cfg.AppURL,
	})
	if err != nil {
		return fmt.Errorf("montar o serviço de acesso: %w", err)
	}
	cookies := handler.NewCookies(cfg.EmProducao())

	servicoDeClientes := clientes.New(
		func(ctx context.Context, operacao func(clientes.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewClientesRepo(tx))
			})
		},
		postgres.NewClientesRepo(pool),
	)

	servicoDeCatalogo := catalogo.New(postgres.NewCatalogoRepo(pool), postgres.NewCuponsRepo(pool))
	// Uma consulta de CEP só, com um cache só: a do formulário de endereço e a da cotação.
	consultaDeCEP := cep.NewComCache(cep.NewViaCEP(cfg.ViaCEPURL))
	if cfg.Frete.Token == "" {
		slog.Warn("MELHORENVIO_TOKEN vazio: a cotação de frete vai responder serviço indisponível")
	}
	cotador := frete.NewMelhorEnvio(frete.ConfigMelhorEnvio{
		Endereco: cfg.Frete.URL, Token: cfg.Frete.Token, UserAgent: cfg.Frete.UserAgent,
		Servicos: cfg.Frete.Servicos,
	})

	servicoDeCarrinho := carrinho.New(servicoDeCatalogo, postgres.NewCarrinhoRepo(pool), cotador, consultaDeCEP, postgres.NewCuponsRepo(pool))
	servicoDePedidos, err := pedidos.New(pedidos.Dependencias{
		// O pedido, a conta automática, o histórico e o e-mail de confirmação são gravados juntos.
		Transacao: func(ctx context.Context, operacao func(pedidos.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewPedidosRepo(tx))
			})
		},
		Leitura:                 postgres.NewPedidosRepo(pool),
		Carrinho:                servicoDeCarrinho,
		SegredoDoAcompanhamento: []byte(cfg.JWTSecret),
		AppURL:                  cfg.AppURL,
	})
	if err != nil {
		return fmt.Errorf("montar o serviço de pedidos: %w", err)
	}

	if cfg.Pagamento.Token == "" {
		slog.Warn("MERCADOPAGO_ACCESS_TOKEN vazio: a cobrança vai responder serviço indisponível")
	}
	gateway := pagamento.NewMercadoPago(pagamento.ConfigMercadoPago{
		Endereco: cfg.Pagamento.URL, Token: cfg.Pagamento.Token, SegredoDoAviso: cfg.Pagamento.SegredoDoAviso,
	})
	servicoDePagamentos := pagamentos.New(pagamentos.Dependencias{
		// O pagamento muda o pedido, o histórico, o cupom e a fila de e-mails juntos.
		Transacao: func(ctx context.Context, operacao func(pagamentos.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewPagamentosRepo(tx))
			})
		},
		Leitura: postgres.NewPagamentosRepo(pool),
		Gateway: gateway,
		Pedidos: servicoDePedidos,
	})

	servicoDePedidosDoAdmin := pedidosadmin.New(pedidosadmin.Dependencias{
		Transacao: func(ctx context.Context, operacao func(pedidosadmin.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewPedidosAdminRepo(tx))
			})
		},
		Leitura:      postgres.NewPedidosAdminRepo(pool),
		Cancelamento: servicoDePagamentos,
		Links:        servicoDePedidos,
	})
	servicoDeEnvio := envio.New(envio.Dependencias{
		Transacao: func(ctx context.Context, operacao func(envio.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewEnvioRepo(tx))
			})
		},
		Leitura:     postgres.NewEnvioRepo(pool),
		Consultas:   postgres.NewEnvioRepo(pool),
		Etiquetador: cotador,
		Links:       servicoDePedidos,
		// O Melhor Envio gerou a etiqueta do sandbox em menos de 10 segundos (22/11/2026).
		EsperaDaGeracao: 2 * time.Second,
	})
	servicoDeProducao := producao.New(producao.Dependencias{
		Transacao: func(ctx context.Context, operacao func(producao.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewProducaoRepo(tx))
			})
		},
		Leitura: postgres.NewProducaoRepo(pool),
	})

	roteador, err := novoRoteador(ctx, cfg, dependencias{
		saude: handler.NewSaudeHandler(
			handler.Dependencia{Nome: "banco", Verificador: postgres.NewSaude(pool)},
			handler.Dependencia{Nome: "armazenamento", Verificador: arquivos},
		),
		acesso:       handler.NewAcessoHandler(servicoDeAcesso, cookies),
		clientes:     handler.NewClientesHandler(servicoDeClientes),
		cep:          handler.NewCEPHandler(consultaDeCEP),
		catalogo:     handler.NewCatalogoHandler(servicoDeCatalogo),
		carrinho:     handler.NewCarrinhoHandler(servicoDeCarrinho),
		pedidos:      handler.NewPedidosHandler(servicoDePedidos),
		pagamentos:   handler.NewPagamentosHandler(servicoDePagamentos),
		pedidosAdmin: handler.NewPedidosDoAdminHandler(servicoDePedidosDoAdmin),
		envio:        handler.NewEnvioHandler(servicoDeEnvio),
		producao:     handler.NewProducaoHandler(servicoDeProducao),
		cupons: handler.NewCuponsHandler(cupons.New(
			func(ctx context.Context, operacao func(cupons.Repositorio) error) error {
				return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
					return operacao(postgres.NewCuponsRepo(tx))
				})
			},
			postgres.NewCuponsRepo(pool),
		)),
		banners: handler.NewBannersHandler(banners.New(
			func(ctx context.Context, operacao func(banners.Repositorio) error) error {
				return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
					return operacao(postgres.NewBannersRepo(tx))
				})
			},
			postgres.NewBannersRepo(pool),
			servicoDeCatalogo,
			arquivos,
		)),
		personaliza: handler.NewPersonalizacaoHandler(personalizacao.New(
			func(ctx context.Context, operacao func(personalizacao.Repositorio) error) error {
				return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
					return operacao(postgres.NewPersonalizacaoRepo(tx))
				})
			},
			postgres.NewPersonalizacaoRepo(pool),
		)),
		produtos: handler.NewProdutosHandler(produtos.New(
			func(ctx context.Context, operacao func(produtos.Repositorio) error) error {
				return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
					return operacao(postgres.NewProdutosRepo(tx))
				})
			},
			postgres.NewProdutosRepo(pool),
		)),
		autenticador: servicoDeAcesso,
		cookies:      cookies,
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
