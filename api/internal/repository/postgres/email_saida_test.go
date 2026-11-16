package postgres

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

func emailDeTeste(tipo domain.TipoEmail) domain.Email {
	return domain.Email{
		ID:           domain.NovoID(),
		Tipo:         tipo,
		Destinatario: "ana@exemplo.com.br",
		Assunto:      "Seu código de acesso",
		CorpoTexto:   "Seu código é 123456.",
		CorpoHTML:    "<p>Seu código é <strong>123456</strong>.</p>",
	}
}

type linhaDaFila struct {
	Situacao   string
	Tentativas int
	Proxima    time.Time
	UltimoErro *string
	EnviadoEm  *time.Time
}

func lerDaFila(t *testing.T, id uuid.UUID) linhaDaFila {
	t.Helper()
	var l linhaDaFila
	err := banco.Dono.QueryRow(context.Background(), `
		SELECT situacao, tentativas, proxima_tentativa_em, ultimo_erro, enviado_em
		FROM email_saida WHERE id = $1`, id).
		Scan(&l.Situacao, &l.Tentativas, &l.Proxima, &l.UltimoErro, &l.EnviadoEm)
	require.NoError(t, err)
	return l
}

func TestEnfileirarEReservarEmail(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	email := emailDeTeste(domain.EmailPedidoConfirmado)
	email.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: domain.NovoID()}
	require.NoError(t, repo.Enfileirar(ctx, email))
	assert.Equal(t, "PENDENTE", lerDaFila(t, email.ID).Situacao)

	reservados, err := repo.Reservar(ctx, 20)
	require.NoError(t, err)
	require.Len(t, reservados, 1)
	assert.Equal(t, email.ID, reservados[0].ID)
	assert.Equal(t, email.Tipo, reservados[0].Tipo)
	assert.Equal(t, email.CorpoHTML, reservados[0].CorpoHTML)
	assert.Equal(t, "ENVIANDO", lerDaFila(t, email.ID).Situacao)

	// Reservado não é reservado de novo.
	denovo, err := repo.Reservar(ctx, 20)
	require.NoError(t, err)
	assert.Empty(t, denovo)

	require.NoError(t, repo.MarcarEnviado(ctx, email.ID))
	enviado := lerDaFila(t, email.ID)
	assert.Equal(t, "ENVIADO", enviado.Situacao)
	assert.NotNil(t, enviado.EnviadoEm)
}

// RN-156: o e-mail entra na fila na mesma transação da operação que o origina. Se a operação
// é desfeita, o e-mail não existe.
func TestEmailEnfileiradoSomeComORollbackDaTransacao(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")

	tx, err := banco.App.Begin(ctx)
	require.NoError(t, err)
	require.NoError(t, NewEmailSaidaRepo(tx).Enfileirar(ctx, emailDeTeste(domain.EmailCodigoCadastro)))
	require.NoError(t, tx.Rollback(ctx))

	reservados, err := NewEmailSaidaRepo(banco.App).Reservar(ctx, 20)
	require.NoError(t, err)
	assert.Empty(t, reservados)
}

func TestReservarRespeitaOLimiteEADataDaProximaTentativa(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	for i := 0; i < 3; i++ {
		require.NoError(t, repo.Enfileirar(ctx, emailDeTeste(domain.EmailCodigoAcesso)))
	}
	futuro := emailDeTeste(domain.EmailCodigoAcesso)
	require.NoError(t, repo.Enfileirar(ctx, futuro))
	_, err := banco.Dono.Exec(ctx, `UPDATE email_saida SET proxima_tentativa_em = now() + interval '5 minutes' WHERE id = $1`, futuro.ID)
	require.NoError(t, err)

	primeiros, err := repo.Reservar(ctx, 2)
	require.NoError(t, err)
	assert.Len(t, primeiros, 2)

	restante, err := repo.Reservar(ctx, 20)
	require.NoError(t, err)
	require.Len(t, restante, 1, "o que ainda não venceu fica na fila")
	assert.NotEqual(t, futuro.ID, restante[0].ID)
}

// O SKIP LOCKED deixa dois workers rodarem ao mesmo tempo sem enviar o mesmo e-mail duas vezes.
func TestDoisWorkersNaoReservamOMesmoEmail(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	const total = 60
	for i := 0; i < total; i++ {
		require.NoError(t, repo.Enfileirar(ctx, emailDeTeste(domain.EmailPedidoEnviado)))
	}

	var (
		mu       sync.Mutex
		vistos   = map[uuid.UUID]int{}
		trabalho sync.WaitGroup
	)
	for worker := 0; worker < 6; worker++ {
		trabalho.Add(1)
		go func() {
			defer trabalho.Done()
			for {
				lote, err := repo.Reservar(ctx, 7)
				if !assert.NoError(t, err) || len(lote) == 0 {
					return
				}
				mu.Lock()
				for _, e := range lote {
					vistos[e.ID]++
				}
				mu.Unlock()
			}
		}()
	}
	trabalho.Wait()

	assert.Len(t, vistos, total, "todos os e-mails foram reservados")
	for id, vezes := range vistos {
		assert.Equalf(t, 1, vezes, "e-mail %s reservado mais de uma vez", id)
	}
}

func TestFalhaDeEnvioVoltaParaAFilaAteOLimite(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	email := emailDeTeste(domain.EmailChamadoRespondido)
	require.NoError(t, repo.Enfileirar(ctx, email))
	_, err := repo.Reservar(ctx, 1)
	require.NoError(t, err)

	proxima := time.Now().Add(5 * time.Minute).UTC().Truncate(time.Millisecond)
	require.NoError(t, repo.MarcarFalha(ctx, email.ID, 2, domain.EmailPendente, proxima, "conexão recusada"))

	pendente := lerDaFila(t, email.ID)
	assert.Equal(t, "PENDENTE", pendente.Situacao)
	assert.Equal(t, 2, pendente.Tentativas)
	assert.WithinDuration(t, proxima, pendente.Proxima, time.Millisecond)
	require.NotNil(t, pendente.UltimoErro)
	assert.Equal(t, "conexão recusada", *pendente.UltimoErro)

	// Ainda não venceu: não é reservado.
	reservados, err := repo.Reservar(ctx, 1)
	require.NoError(t, err)
	assert.Empty(t, reservados)

	// Última tentativa: o e-mail sai da fila como FALHOU e fica visível para o admin.
	_, err = banco.Dono.Exec(ctx, `UPDATE email_saida SET situacao = 'ENVIANDO' WHERE id = $1`, email.ID)
	require.NoError(t, err)
	require.NoError(t, repo.MarcarFalha(ctx, email.ID, domain.MaximoTentativasEmail, domain.EmailFalhou, time.Now(), "caixa inexistente"))
	assert.Equal(t, "FALHOU", lerDaFila(t, email.ID).Situacao)

	// O banco recusa passar do teto, mesmo que o código erre a conta.
	_, err = banco.Dono.Exec(ctx, `UPDATE email_saida SET tentativas = 6 WHERE id = $1`, email.ID)
	assert.Error(t, err)
}

func TestDevolverEmailsPresos(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	preso, recente := emailDeTeste(domain.EmailCodigoAcesso), emailDeTeste(domain.EmailCodigoAcesso)
	require.NoError(t, repo.Enfileirar(ctx, preso))
	require.NoError(t, repo.Enfileirar(ctx, recente))
	_, err := repo.Reservar(ctx, 20)
	require.NoError(t, err)
	_, err = banco.Dono.Exec(ctx, `UPDATE email_saida SET atualizado_em = now() - interval '11 minutes' WHERE id = $1`, preso.ID)
	require.NoError(t, err)

	devolvidos, err := repo.DevolverPresos(ctx, time.Now().Add(-10*time.Minute))
	require.NoError(t, err)
	assert.EqualValues(t, 1, devolvidos)
	assert.Equal(t, "PENDENTE", lerDaFila(t, preso.ID).Situacao)
	assert.Equal(t, "ENVIANDO", lerDaFila(t, recente.ID).Situacao)
}

func TestApagarEmailsEnviados(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	repo := NewEmailSaidaRepo(banco.App)

	enviadoHa := func(tipo domain.TipoEmail, idade string) uuid.UUID {
		email := emailDeTeste(tipo)
		require.NoError(t, repo.Enfileirar(ctx, email))
		_, err := banco.Dono.Exec(ctx, `
			UPDATE email_saida SET situacao = 'ENVIADO', enviado_em = now() - $2::interval WHERE id = $1`, email.ID, idade)
		require.NoError(t, err)
		return email.ID
	}
	codigoAntigo := enviadoHa(domain.EmailCodigoCadastro, "25 hours")
	codigoNovo := enviadoHa(domain.EmailCodigoAcesso, "2 hours")
	pedidoDeOntem := enviadoHa(domain.EmailPedidoConfirmado, "25 hours")
	pedidoAntigo := enviadoHa(domain.EmailPedidoConfirmado, "91 days")

	// E-mail que falhou fica, por mais antigo que seja: é o que o admin precisa ver.
	falhou := emailDeTeste(domain.EmailCodigoCadastro)
	require.NoError(t, repo.Enfileirar(ctx, falhou))
	_, err := banco.Dono.Exec(ctx, `UPDATE email_saida SET situacao = 'FALHOU', tentativas = 5, criado_em = now() - interval '200 days' WHERE id = $1`, falhou.ID)
	require.NoError(t, err)

	agora := time.Now()
	apagados, err := repo.ApagarEnviados(ctx, agora.Add(-24*time.Hour), agora.Add(-90*24*time.Hour))
	require.NoError(t, err)
	assert.EqualValues(t, 2, apagados)

	var restantes []uuid.UUID
	linhas, err := banco.Dono.Query(ctx, `SELECT id FROM email_saida`)
	require.NoError(t, err)
	defer linhas.Close()
	for linhas.Next() {
		var id uuid.UUID
		require.NoError(t, linhas.Scan(&id))
		restantes = append(restantes, id)
	}
	assert.ElementsMatch(t, []uuid.UUID{codigoNovo, pedidoDeOntem, falhou.ID}, restantes)
	assert.NotContains(t, restantes, codigoAntigo)
	assert.NotContains(t, restantes, pedidoAntigo)
}

func TestBancoRecusaEmailForaDoModelo(t *testing.T) {
	ctx := context.Background()
	repo := NewEmailSaidaRepo(banco.App)

	tipoDesconhecido := emailDeTeste("PROMOCAO")
	assert.Error(t, repo.Enfileirar(ctx, tipoDesconhecido), "o CHECK do tipo acompanha as constantes do domínio")

	for _, tipo := range []domain.TipoEmail{
		domain.EmailCodigoCadastro, domain.EmailCodigoAcesso, domain.EmailSessaoSuspeita,
		domain.EmailPedidoConfirmado, domain.EmailPedidoEnviado, domain.EmailPagamentoExpirado,
		domain.EmailChamadoRespondido, domain.EmailProdutoDisponivel,
		domain.EmailOrcamentoNovo, domain.EmailOrcamentoRecebido,
	} {
		assert.NoErrorf(t, repo.Enfileirar(ctx, emailDeTeste(tipo)), "tipo %s", tipo)
	}
}
