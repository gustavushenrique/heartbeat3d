package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// EmailSaidaRepo é a fila de saída de e-mails (RN-156).
type EmailSaidaRepo struct {
	q *sqlc.Queries
}

// NewEmailSaidaRepo recebe o pool ou uma transação. Para o e-mail entrar na fila junto com a
// operação que o origina, o serviço cria o repositório sobre a transação dele.
func NewEmailSaidaRepo(db sqlc.DBTX) *EmailSaidaRepo {
	return &EmailSaidaRepo{q: sqlc.New(db)}
}

// Enfileirar grava o e-mail como pendente, para o worker enviar depois.
func (r *EmailSaidaRepo) Enfileirar(ctx context.Context, email domain.Email) error {
	parametros := sqlc.EnfileirarEmailParams{
		ID:           email.ID,
		Tipo:         string(email.Tipo),
		Destinatario: email.Destinatario,
		Assunto:      email.Assunto,
		CorpoTexto:   email.CorpoTexto,
		CorpoHtml:    email.CorpoHTML,
	}
	if email.Referencia != nil {
		parametros.ReferenciaTipo = pgtype.Text{String: email.Referencia.Tipo, Valid: true}
		parametros.ReferenciaID = uuid.NullUUID{UUID: email.Referencia.ID, Valid: true}
	}
	if err := r.q.EnfileirarEmail(ctx, parametros); err != nil {
		return fmt.Errorf("enfileirar e-mail: %w", traduzir(err))
	}
	return nil
}

// Reservar marca até `limite` e-mails vencidos como ENVIANDO e os devolve. A instrução é
// uma só, e por isso uma transação curta: a trava de linha não fica presa enquanto o SMTP
// responde (docs/features/emails.md).
func (r *EmailSaidaRepo) Reservar(ctx context.Context, limite int) ([]domain.Email, error) {
	linhas, err := r.q.ReservarEmails(ctx, int32(limite))
	if err != nil {
		return nil, fmt.Errorf("reservar e-mails: %w", traduzir(err))
	}
	emails := make([]domain.Email, 0, len(linhas))
	for _, l := range linhas {
		emails = append(emails, domain.Email{
			ID:           l.ID,
			Tipo:         domain.TipoEmail(l.Tipo),
			Destinatario: l.Destinatario,
			Assunto:      l.Assunto,
			CorpoTexto:   l.CorpoTexto,
			CorpoHTML:    l.CorpoHtml,
			Tentativas:   int(l.Tentativas),
		})
	}
	return emails, nil
}

// MarcarEnviado encerra o e-mail reservado.
func (r *EmailSaidaRepo) MarcarEnviado(ctx context.Context, id uuid.UUID) error {
	if err := r.q.MarcarEmailEnviado(ctx, id); err != nil {
		return fmt.Errorf("marcar e-mail enviado: %w", traduzir(err))
	}
	return nil
}

// MarcarFalha registra a tentativa que não deu certo. A situação e a data da próxima
// tentativa já vêm decididas pela regra de domínio.
func (r *EmailSaidaRepo) MarcarFalha(ctx context.Context, id uuid.UUID, tentativas int, situacao domain.SituacaoEmail, proximaTentativaEm time.Time, erro string) error {
	err := r.q.MarcarEmailFalha(ctx, sqlc.MarcarEmailFalhaParams{
		ID:                 id,
		Situacao:           string(situacao),
		Tentativas:         int32(tentativas),
		ProximaTentativaEm: proximaTentativaEm,
		UltimoErro:         pgtype.Text{String: erro, Valid: erro != ""},
	})
	if err != nil {
		return fmt.Errorf("marcar falha do e-mail: %w", traduzir(err))
	}
	return nil
}

// DevolverPresos põe de volta na fila o que ficou em ENVIANDO desde antes de `paradosDesde`.
func (r *EmailSaidaRepo) DevolverPresos(ctx context.Context, paradosDesde time.Time) (int64, error) {
	quantos, err := r.q.DevolverEmailsPresos(ctx, paradosDesde)
	if err != nil {
		return 0, fmt.Errorf("devolver e-mails presos: %w", traduzir(err))
	}
	return quantos, nil
}

// ApagarEnviados remove os e-mails de código enviados antes de `codigosAntesDe` e os demais
// enviados antes de `demaisAntesDe`.
func (r *EmailSaidaRepo) ApagarEnviados(ctx context.Context, codigosAntesDe, demaisAntesDe time.Time) (int64, error) {
	quantos, err := r.q.ApagarEmailsEnviados(ctx, sqlc.ApagarEmailsEnviadosParams{
		CodigosAntesDe: pgtype.Timestamptz{Time: codigosAntesDe, Valid: true},
		DemaisAntesDe:  pgtype.Timestamptz{Time: demaisAntesDe, Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("apagar e-mails enviados: %w", traduzir(err))
	}
	return quantos, nil
}
