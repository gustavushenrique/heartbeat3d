package email

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/gustavushenrique/heartbeat3d/api/internal/bancoteste"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
)

var banco *bancoteste.Banco

func TestMain(m *testing.M) {
	ctx := context.Background()
	var err error
	if banco, err = bancoteste.Subir(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "banco de teste:", err)
		os.Exit(1)
	}
	codigo := m.Run()
	if err := banco.Encerrar(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "encerrar o banco de teste:", err)
	}
	os.Exit(codigo)
}

// remetenteFalso guarda o que foi enviado e falha quando o teste manda.
type remetenteFalso struct {
	mu       sync.Mutex
	enviados []domain.Email
	erro     error
}

func (r *remetenteFalso) Enviar(_ context.Context, email domain.Email) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.erro != nil {
		return r.erro
	}
	r.enviados = append(r.enviados, email)
	return nil
}

func novoEmail(tipo domain.TipoEmail) domain.Email {
	return domain.Email{
		ID:           domain.NovoID(),
		Tipo:         tipo,
		Destinatario: "marina@exemplo.com.br",
		Assunto:      "Seu código de acesso",
		CorpoTexto:   "Seu código é 123456. Ele vale por 15 minutos.",
		CorpoHTML:    "<p>Seu código é <strong>123456</strong>. Ele vale por 15 minutos.</p>",
	}
}

type situacaoNaFila struct {
	Situacao   string
	Tentativas int
	Proxima    time.Time
	UltimoErro *string
}

func naFila(t *testing.T, id uuid.UUID) situacaoNaFila {
	t.Helper()
	var s situacaoNaFila
	err := banco.Dono.QueryRow(context.Background(),
		`SELECT situacao, tentativas, proxima_tentativa_em, ultimo_erro FROM email_saida WHERE id = $1`, id).
		Scan(&s.Situacao, &s.Tentativas, &s.Proxima, &s.UltimoErro)
	require.NoError(t, err)
	return s
}

func TestDespachanteEnviaOQueEstaPendente(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	fila := postgres.NewEmailSaidaRepo(banco.App)
	remetente := &remetenteFalso{}

	email := novoEmail(domain.EmailCodigoCadastro)
	require.NoError(t, fila.Enfileirar(ctx, email))

	require.NoError(t, NewDespachante(fila, remetente).EnviarPendentes(ctx))

	require.Len(t, remetente.enviados, 1)
	assert.Equal(t, email.ID, remetente.enviados[0].ID)
	assert.Equal(t, email.CorpoTexto, remetente.enviados[0].CorpoTexto)
	assert.Equal(t, "ENVIADO", naFila(t, email.ID).Situacao)

	// Rodada seguinte: nada a fazer, nada é enviado de novo.
	require.NoError(t, NewDespachante(fila, remetente).EnviarPendentes(ctx))
	assert.Len(t, remetente.enviados, 1)
}

// RN-156: até 5 tentativas, com espera de 1, 5, 15 e 60 minutos. A falha não se perde: fica
// registrada, e o que esgota as tentativas termina como FALHOU.
func TestDespachanteTentaDeNovoComEsperaCrescenteEDesiste(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	fila := postgres.NewEmailSaidaRepo(banco.App)
	remetente := &remetenteFalso{erro: errors.New("550 caixa de marina@exemplo.com.br\r\n  indisponível")}

	email := novoEmail(domain.EmailPedidoConfirmado)
	require.NoError(t, fila.Enfileirar(ctx, email))

	var agora time.Time
	require.NoError(t, banco.Dono.QueryRow(ctx, `SELECT now()`).Scan(&agora))
	despachante := NewDespachante(fila, remetente)
	despachante.agora = func() time.Time { return agora }

	for tentativa, espera := range []time.Duration{time.Minute, 5 * time.Minute, 15 * time.Minute, 60 * time.Minute} {
		require.NoError(t, despachante.EnviarPendentes(ctx))

		estado := naFila(t, email.ID)
		assert.Equal(t, "PENDENTE", estado.Situacao)
		assert.Equal(t, tentativa+1, estado.Tentativas)
		assert.WithinDuration(t, agora.Add(espera), estado.Proxima, time.Millisecond)
		require.NotNil(t, estado.UltimoErro)
		assert.Equal(t, "550 caixa de [destinatário] indisponível", *estado.UltimoErro, "o erro é gravado sem o e-mail da pessoa")

		// Antes da hora o e-mail não é tentado.
		require.NoError(t, despachante.EnviarPendentes(ctx))
		assert.Equal(t, tentativa+1, naFila(t, email.ID).Tentativas)

		// O teste adianta a data no banco em vez de esperar.
		_, err := banco.Dono.Exec(ctx, `UPDATE email_saida SET proxima_tentativa_em = now() WHERE id = $1`, email.ID)
		require.NoError(t, err)
	}

	require.NoError(t, despachante.EnviarPendentes(ctx))
	final := naFila(t, email.ID)
	assert.Equal(t, "FALHOU", final.Situacao)
	assert.Equal(t, 5, final.Tentativas)

	// Desistido não volta à fila.
	remetente.erro = nil
	require.NoError(t, despachante.EnviarPendentes(ctx))
	assert.Empty(t, remetente.enviados)
}

func TestDespachanteRecuperaEmailDeWorkerQueMorreu(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	fila := postgres.NewEmailSaidaRepo(banco.App)
	remetente := &remetenteFalso{}
	despachante := NewDespachante(fila, remetente)

	email := novoEmail(domain.EmailCodigoAcesso)
	require.NoError(t, fila.Enfileirar(ctx, email))
	// Um worker reservou o e-mail e morreu antes de enviar.
	_, err := fila.Reservar(ctx, 1)
	require.NoError(t, err)

	require.NoError(t, despachante.DevolverPresos(ctx))
	assert.Equal(t, "ENVIANDO", naFila(t, email.ID).Situacao, "antes de 10 minutos ainda pode estar sendo enviado")

	_, err = banco.Dono.Exec(ctx, `UPDATE email_saida SET atualizado_em = now() - interval '11 minutes' WHERE id = $1`, email.ID)
	require.NoError(t, err)
	require.NoError(t, despachante.DevolverPresos(ctx))
	require.NoError(t, despachante.EnviarPendentes(ctx))

	assert.Len(t, remetente.enviados, 1)
	assert.Equal(t, "ENVIADO", naFila(t, email.ID).Situacao)
}

func TestDespachanteApagaCodigoUmDiaDepoisDeEnviado(t *testing.T) {
	ctx := context.Background()
	banco.Limpar(t, "email_saida")
	fila := postgres.NewEmailSaidaRepo(banco.App)
	despachante := NewDespachante(fila, &remetenteFalso{})

	codigo, pedido := novoEmail(domain.EmailCodigoCadastro), novoEmail(domain.EmailPedidoConfirmado)
	require.NoError(t, fila.Enfileirar(ctx, codigo))
	require.NoError(t, fila.Enfileirar(ctx, pedido))
	require.NoError(t, despachante.EnviarPendentes(ctx))
	_, err := banco.Dono.Exec(ctx, `UPDATE email_saida SET enviado_em = now() - interval '25 hours'`)
	require.NoError(t, err)

	require.NoError(t, despachante.LimparEnviados(ctx))

	var restantes []string
	require.NoError(t, banco.Dono.QueryRow(ctx, `SELECT array_agg(tipo) FROM email_saida`).Scan(&restantes))
	assert.Equal(t, []string{"PEDIDO_CONFIRMADO"}, restantes, "o corpo com o código em claro não fica no banco")
}

func TestSemDadoPessoal(t *testing.T) {
	assert.Equal(t, "550 [destinatário] não existe",
		semDadoPessoal("550 ana@exemplo.com.br\r\nnão existe", "ana@exemplo.com.br"))
	assert.Len(t, []rune(semDadoPessoal(strings.Repeat("ã", 1000), "")), tamanhoMaximoDoErro)
}

func TestRemetenteSMTPRecusaConfiguracaoEMensagemInvalidas(t *testing.T) {
	_, err := NewRemetenteSMTP("sem-porta", "", "", "Loja <loja@exemplo.com.br>")
	assert.Error(t, err)
	_, err = NewRemetenteSMTP("localhost:1025", "", "", "não é endereço")
	assert.Error(t, err)

	remetente, err := NewRemetenteSMTP("localhost:1025", "", "", "Loja <loja@exemplo.com.br>")
	require.NoError(t, err)

	// Quebra de linha no assunto ou no destinatário injetaria cabeçalho na mensagem.
	comAssuntoForjado := novoEmail(domain.EmailCodigoAcesso)
	comAssuntoForjado.Assunto = "Oi\r\nBcc: outro@exemplo.com.br"
	assert.Error(t, remetente.Enviar(context.Background(), comAssuntoForjado))

	comDestinatarioForjado := novoEmail(domain.EmailCodigoAcesso)
	comDestinatarioForjado.Destinatario = "ana@exemplo.com.br\r\nBcc: outro@exemplo.com.br"
	assert.Error(t, remetente.Enviar(context.Background(), comDestinatarioForjado))
}

// O envio de verdade, contra o Mailpit, que é o servidor do ambiente local.
func TestRemetenteSMTPEntregaNoMailpit(t *testing.T) {
	ctx := context.Background()
	mailpit, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{
			Image:        "axllent/mailpit:v1.29",
			ExposedPorts: []string{"1025/tcp", "8025/tcp"},
			WaitingFor:   wait.ForHTTP("/readyz").WithPort("8025/tcp"),
		},
		Started: true,
	})
	testcontainers.CleanupContainer(t, mailpit)
	require.NoError(t, err)

	host, err := mailpit.Host(ctx)
	require.NoError(t, err)
	portaSMTP, err := mailpit.MappedPort(ctx, "1025/tcp")
	require.NoError(t, err)
	portaHTTP, err := mailpit.MappedPort(ctx, "8025/tcp")
	require.NoError(t, err)

	remetente, err := NewRemetenteSMTP(host+":"+portaSMTP.Port(), "", "", "Loja de Teste <loja@exemplo.com.br>")
	require.NoError(t, err)

	email := novoEmail(domain.EmailCodigoCadastro)
	email.Assunto = "Seu código de verificação: ação necessária"
	require.NoError(t, remetente.Enviar(ctx, email))

	var caixa struct {
		Messages []struct {
			ID      string
			Subject string
			From    struct{ Name, Address string }
			To      []struct{ Address string }
		} `json:"messages"`
	}
	lerJSON(t, fmt.Sprintf("http://%s:%s/api/v1/messages", host, portaHTTP.Port()), &caixa)
	require.Len(t, caixa.Messages, 1)
	recebida := caixa.Messages[0]
	assert.Equal(t, email.Assunto, recebida.Subject, "acentos do assunto chegam inteiros")
	assert.Equal(t, "Loja de Teste", recebida.From.Name)
	assert.Equal(t, "loja@exemplo.com.br", recebida.From.Address)
	require.Len(t, recebida.To, 1)
	assert.Equal(t, email.Destinatario, recebida.To[0].Address)

	var mensagem struct {
		Text, HTML, MessageID string
	}
	lerJSON(t, fmt.Sprintf("http://%s:%s/api/v1/message/%s", host, portaHTTP.Port(), recebida.ID), &mensagem)
	assert.Equal(t, email.CorpoTexto, strings.TrimSpace(mensagem.Text))
	assert.Equal(t, email.CorpoHTML, strings.TrimSpace(mensagem.HTML))
	assert.Equal(t, email.ID.String()+"@exemplo.com.br", mensagem.MessageID)
}

func lerJSON(t *testing.T, url string, destino any) {
	t.Helper()
	resposta, err := http.Get(url) //nolint:gosec // endereço do container do próprio teste
	require.NoError(t, err)
	defer resposta.Body.Close()
	require.Equal(t, http.StatusOK, resposta.StatusCode)
	require.NoError(t, json.NewDecoder(resposta.Body).Decode(destino))
}
