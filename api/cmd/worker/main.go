// Comando worker: as rotinas que rodam sem ninguém pedir. É um binário próprio porque uma
// goroutine dentro da API faria cada réplica rodar as rotinas em dobro (docs/base/stack.md).
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/robfig/cron/v3"

	"github.com/gustavushenrique/heartbeat3d/api/internal/armazenamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
	"github.com/gustavushenrique/heartbeat3d/api/internal/frete"
	"github.com/gustavushenrique/heartbeat3d/api/internal/pagamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/acesso"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/banners"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/carrinho"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/envio"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pagamentos"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/pedidos"
)

// Teto de uma execução de rotina. O lote de e-mails tem 20 mensagens com 30 s de prazo cada.
const prazoDaRotina = 11 * time.Minute

// rotina é uma função comum com um horário: dá para testá-la sem esperar o agendador.
type rotina struct {
	nome     string
	agenda   string
	executar func(context.Context) error
}

func main() {
	if err := executar(); err != nil {
		slog.Error("o worker parou com erro", "erro", err)
		os.Exit(1)
	}
}

func executar() error {
	cfg, err := config.Carregar()
	if err != nil {
		return err
	}
	configurarLog(cfg)

	ctx, parar := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer parar()

	pool, err := postgres.Conectar(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	remetente, err := email.NewRemetenteSMTP(cfg.SMTP.Endereco, cfg.SMTP.Usuario, cfg.SMTP.Senha, cfg.SMTP.Remetente)
	if err != nil {
		return err
	}
	despachante := email.NewDespachante(postgres.NewEmailSaidaRepo(pool), remetente)

	faxina := acesso.NewFaxina(postgres.NewAcessoRepo(pool))
	faxinaDoFrete := carrinho.NewFaxina(postgres.NewCarrinhoRepo(pool))
	// A faxina das imagens apaga o arquivo no armazenamento junto com o registro (RN-172).
	arquivos := armazenamento.NewS3(armazenamento.ConfigS3{
		Endpoint: cfg.S3.Endpoint, Regiao: cfg.S3.Regiao, Bucket: cfg.S3.Bucket,
		AccessKey: cfg.S3.AccessKey, SecretKey: cfg.S3.SecretKey,
	})
	faxinaDasImagens := banners.NewFaxina(postgres.NewBannersRepo(pool), arquivos)

	// O serviço de pedidos entra só pelo link assinado dos e-mails (RN-078): o worker não cria
	// pedido, e por isso não precisa do carrinho.
	links, err := pedidos.New(pedidos.Dependencias{
		Leitura: postgres.NewPedidosRepo(pool), SegredoDoAcompanhamento: []byte(cfg.JWTSecret), AppURL: cfg.AppURL,
	})
	if err != nil {
		return err
	}
	servicoDePagamentos := pagamentos.New(pagamentos.Dependencias{
		Transacao: func(ctx context.Context, operacao func(pagamentos.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewPagamentosRepo(tx))
			})
		},
		Leitura: postgres.NewPagamentosRepo(pool),
		Gateway: pagamento.NewMercadoPago(pagamento.ConfigMercadoPago{
			Endereco: cfg.Pagamento.URL, Token: cfg.Pagamento.Token, SegredoDoAviso: cfg.Pagamento.SegredoDoAviso,
		}),
		Pedidos: links,
	})
	// O worker consulta o rastreio e termina a etiqueta que demorou a ser gerada (RN-162, RN-163).
	servicoDeEnvio := envio.New(envio.Dependencias{
		Transacao: func(ctx context.Context, operacao func(envio.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewEnvioRepo(tx))
			})
		},
		Leitura:   postgres.NewEnvioRepo(pool),
		Consultas: postgres.NewEnvioRepo(pool),
		Etiquetador: frete.NewMelhorEnvio(frete.ConfigMelhorEnvio{
			Endereco: cfg.Frete.URL, Token: cfg.Frete.Token, UserAgent: cfg.Frete.UserAgent, Servicos: cfg.Frete.Servicos,
		}),
		Links: links,
	})

	rotinas := []rotina{
		// RN-082: o Pix vence em 15 minutos; a rodada de 1 minuto cancela o pedido logo depois.
		{"cancelar pedidos com o prazo de pagamento vencido", "@every 1m", contando("pedidos vencidos cancelados", servicoDePagamentos.ExpirarVencidos)},
		// RN-081: a rede de segurança; a cobrança sem aviso há 2 minutos é conferida no gateway.
		{"conferir no gateway cobranças sem aviso", "@every 1m", contando("cobranças conferidas no gateway", servicoDePagamentos.ConferirSemAviso)},
		// RN-081: o aviso que falhou (o gateway fora do ar, a cobrança ainda não gravada) é tratado de novo.
		{"tratar de novo avisos do gateway", "@every 1m", contando("avisos do gateway tratados de novo", servicoDePagamentos.ReprocessarAvisos)},
		{"enviar e-mails pendentes", "@every 10s", despachante.EnviarPendentes},
		{"devolver e-mails presos", "@every 1m", despachante.DevolverPresos},
		{"limpar e-mails enviados", "@every 1h", despachante.LimparEnviados},
		{"limpar códigos de verificação", "@every 1h", faxina.LimparCodigos},
		{"limpar sessões encerradas", "@every 6h", faxina.LimparSessoes},
		{"apagar cadastros pendentes", "@every 6h", faxina.ApagarCadastrosPendentes},
		{"limpar cotações de frete vencidas", "@every 6h", faxinaDoFrete.LimparCotacoes},
		{"apagar imagens de banner órfãs", "@every 6h", faxinaDasImagens.LimparImagensOrfas},
		// RN-163: o rastreio do Melhor Envio é consultado de 3 em 3 horas; o webhook fica para depois (PT-064).
		{"consultar o rastreio dos envios", "@every 3h", contando("envios com novidade no rastreio", servicoDeEnvio.ConsultarEnvios)},
		// RN-162: a etiqueta paga ganha o código quando o Melhor Envio termina a geração, que é uma fila deles.
		{"terminar etiquetas pagas", "@every 2m", contando("etiquetas terminadas", servicoDeEnvio.TerminarEtiquetas)},
	}

	// O agendador trabalha em UTC, como o banco (RN-152).
	agendador := cron.New(cron.WithLocation(time.UTC))
	for _, r := range rotinas {
		if _, err := agendador.AddJob(r.agenda, cron.NewChain(
			// Rodada nova não começa enquanto a anterior da mesma rotina não terminou.
			cron.SkipIfStillRunning(cron.DiscardLogger),
		).Then(tarefa{ctx: ctx, rotina: r})); err != nil {
			return fmt.Errorf("agendar %q: %w", r.nome, err)
		}
	}

	agendador.Start()
	slog.Info("worker no ar", "rotinas", len(rotinas))

	<-ctx.Done()
	slog.Info("encerrando o worker")
	// Stop devolve um contexto que termina quando as rotinas em andamento acabam.
	<-agendador.Stop().Done()
	return nil
}

// tarefa adapta a rotina ao agendador: dá prazo, registra a falha e segura o pânico, para
// uma rotina com defeito não derrubar as outras.
type tarefa struct {
	ctx    context.Context
	rotina rotina
}

func (t tarefa) Run() {
	ctx, cancelar := context.WithTimeout(t.ctx, prazoDaRotina)
	defer cancelar()
	defer func() {
		if recuperado := recover(); recuperado != nil {
			slog.ErrorContext(ctx, "pânico na rotina", "rotina", t.rotina.nome, "panico", recuperado)
		}
	}()

	if err := t.rotina.executar(ctx); err != nil && !errors.Is(err, context.Canceled) {
		slog.ErrorContext(ctx, "rotina falhou", "rotina", t.rotina.nome, "erro", err)
	}
}

func configurarLog(cfg config.Config) {
	var nivel slog.Level
	// O valor já foi validado na configuração.
	_ = nivel.UnmarshalText([]byte(cfg.NivelLog))
	opcoes := &slog.HandlerOptions{Level: nivel}

	var manipulador slog.Handler = slog.NewTextHandler(os.Stdout, opcoes)
	if cfg.EmProducao() {
		manipulador = slog.NewJSONHandler(os.Stdout, opcoes)
	}
	slog.SetDefault(slog.New(manipulador))
}

// contando adapta a rotina que devolve quantos itens tratou: registra no log só quando houve
// algum, para a rodada vazia de cada minuto não encher o log.
func contando(rotulo string, rodar func(context.Context) (int, error)) func(context.Context) error {
	return func(ctx context.Context) error {
		n, err := rodar(ctx)
		if n > 0 {
			slog.InfoContext(ctx, rotulo, "quantidade", n)
		}
		return err
	}
}
