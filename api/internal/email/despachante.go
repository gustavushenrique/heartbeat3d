package email

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const (
	// Tamanho do lote reservado a cada rodada.
	tamanhoDoLote = 20
	// E-mail em ENVIANDO há mais que isso é de um worker que morreu no meio do envio.
	tempoParaConsiderarPreso = 10 * time.Minute
	// O e-mail de código leva o código em claro no corpo: sai um dia depois de enviado.
	guardaDosCodigos = 24 * time.Hour
	// Os demais ficam 90 dias.
	guardaDosDemais = 90 * 24 * time.Hour
	// Teto do texto de erro gravado na fila.
	tamanhoMaximoDoErro = 300
)

// Fila é o que o despachante precisa do banco. Quem implementa é o repositório.
type Fila interface {
	Reservar(ctx context.Context, limite int) ([]domain.Email, error)
	MarcarEnviado(ctx context.Context, id uuid.UUID) error
	MarcarFalha(ctx context.Context, id uuid.UUID, tentativas int, situacao domain.SituacaoEmail, proximaTentativaEm time.Time, erro string) error
	DevolverPresos(ctx context.Context, paradosDesde time.Time) (int64, error)
	ApagarEnviados(ctx context.Context, codigosAntesDe, demaisAntesDe time.Time) (int64, error)
}

// Despachante esvazia a fila de saída. Cada método é uma rotina do worker, chamada pelo
// agendador e testável sem esperar o horário.
type Despachante struct {
	fila      Fila
	remetente Remetente
	agora     func() time.Time
}

// NewDespachante monta o despachante com o relógio do sistema.
func NewDespachante(fila Fila, remetente Remetente) *Despachante {
	return &Despachante{fila: fila, remetente: remetente, agora: time.Now}
}

// EnviarPendentes reserva um lote e envia cada e-mail (RN-156). O envio acontece fora de
// qualquer transação: falha de SMTP não desfaz nada, só agenda a próxima tentativa.
func (d *Despachante) EnviarPendentes(ctx context.Context) error {
	emails, err := d.fila.Reservar(ctx, tamanhoDoLote)
	if err != nil {
		return err
	}
	for _, email := range emails {
		// O processo recebeu ordem de parar: o que sobrou do lote fica em ENVIANDO e volta
		// para a fila pela rotina dos presos.
		if ctx.Err() != nil {
			return ctx.Err()
		}
		d.enviar(ctx, email)
	}
	return nil
}

func (d *Despachante) enviar(ctx context.Context, email domain.Email) {
	erroDeEnvio := d.remetente.Enviar(ctx, email)
	if erroDeEnvio == nil {
		if err := d.fila.MarcarEnviado(ctx, email.ID); err != nil {
			// O e-mail saiu e a baixa falhou: ele volta pela rotina dos presos e pode chegar
			// duas vezes. É aceito: um código repetido é melhor que nenhum.
			slog.ErrorContext(ctx, "e-mail enviado, mas a baixa na fila falhou", "email_id", email.ID, "erro", err)
			return
		}
		slog.InfoContext(ctx, "e-mail enviado", "email_id", email.ID, "tipo", email.Tipo)
		return
	}

	tentativas, situacao, espera := domain.ProximaTentativaEmail(email.Tentativas)
	motivo := semDadoPessoal(erroDeEnvio.Error(), email.Destinatario)
	if err := d.fila.MarcarFalha(ctx, email.ID, tentativas, situacao, d.agora().Add(espera), motivo); err != nil {
		slog.ErrorContext(ctx, "falha ao registrar o erro de envio", "email_id", email.ID, "erro", err)
		return
	}
	if situacao == domain.EmailFalhou {
		slog.ErrorContext(ctx, "e-mail desistido depois da última tentativa", "email_id", email.ID, "tipo", email.Tipo, "erro", motivo)
		return
	}
	slog.WarnContext(ctx, "envio de e-mail falhou e será tentado de novo", "email_id", email.ID, "tipo", email.Tipo, "tentativas", tentativas, "erro", motivo)
}

// DevolverPresos põe de volta na fila o que ficou em ENVIANDO por tempo demais.
func (d *Despachante) DevolverPresos(ctx context.Context) error {
	quantos, err := d.fila.DevolverPresos(ctx, d.agora().Add(-tempoParaConsiderarPreso))
	if err != nil {
		return err
	}
	if quantos > 0 {
		slog.WarnContext(ctx, "e-mails presos devolvidos à fila", "quantidade", quantos)
	}
	return nil
}

// LimparEnviados apaga os e-mails já entregues que passaram do prazo de guarda.
func (d *Despachante) LimparEnviados(ctx context.Context) error {
	agora := d.agora()
	quantos, err := d.fila.ApagarEnviados(ctx, agora.Add(-guardaDosCodigos), agora.Add(-guardaDosDemais))
	if err != nil {
		return err
	}
	if quantos > 0 {
		slog.InfoContext(ctx, "e-mails enviados apagados da fila", "quantidade", quantos)
	}
	return nil
}

// semDadoPessoal prepara o erro para a coluna ultimo_erro e para o log. O servidor SMTP
// costuma repetir o endereço do destinatário na resposta, e e-mail é dado pessoal.
func semDadoPessoal(erro, destinatario string) string {
	if destinatario != "" {
		erro = strings.ReplaceAll(erro, destinatario, "[destinatário]")
	}
	erro = strings.Join(strings.Fields(erro), " ")
	if caracteres := []rune(erro); len(caracteres) > tamanhoMaximoDoErro {
		erro = string(caracteres[:tamanhoMaximoDoErro])
	}
	return erro
}
