package armazenamento

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const (
	bucketDeTeste = "arquivos-de-teste"
	chaveDeAcesso = "chave-de-teste"
	segredo       = "segredo-de-teste-do-armazenamento"
)

// subirS3 sobe o mesmo servidor S3 do ambiente local (Versity Gateway sobre uma pasta). No
// backend posix cada pasta da raiz é um bucket: criar a pasta cria o bucket.
func subirS3(t *testing.T) ConfigS3 {
	t.Helper()
	ctx := context.Background()
	servidor, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
		ContainerRequest: testcontainers.ContainerRequest{
			Image:        "versity/versitygw:v1.11.0",
			ExposedPorts: []string{"7070/tcp"},
			Env: map[string]string{
				"ROOT_ACCESS_KEY": chaveDeAcesso,
				"ROOT_SECRET_KEY": segredo,
			},
			Entrypoint: []string{"sh", "-c", "mkdir -p /dados/" + bucketDeTeste + " && exec versitygw posix /dados"},
			WaitingFor: wait.ForListeningPort("7070/tcp"),
		},
		Started: true,
	})
	testcontainers.CleanupContainer(t, servidor)
	require.NoError(t, err)

	endereco, err := servidor.PortEndpoint(ctx, "7070/tcp", "http")
	require.NoError(t, err)
	return ConfigS3{
		Endpoint:  endereco,
		Regiao:    "us-east-1",
		Bucket:    bucketDeTeste,
		AccessKey: chaveDeAcesso,
		SecretKey: segredo,
	}
}

func baixar(t *testing.T, url string) (int, []byte, string) {
	t.Helper()
	resposta, err := http.Get(url) //nolint:gosec // endereço do container do próprio teste
	require.NoError(t, err)
	defer resposta.Body.Close()
	corpo, err := io.ReadAll(resposta.Body)
	require.NoError(t, err)
	return resposta.StatusCode, corpo, resposta.Header.Get("Content-Type")
}

func TestS3SalvaEntregaPorLinkTemporarioERemove(t *testing.T) {
	ctx := context.Background()
	cfg := subirS3(t)
	arquivos := NewS3(cfg)

	require.NoError(t, arquivos.Verificar(ctx))

	conteudo := []byte("foto do chamado, em bytes")
	chave := "chamados/0003/foto-1.jpg"
	require.NoError(t, arquivos.Salvar(ctx, chave, bytes.NewReader(conteudo), int64(len(conteudo)), "image/jpeg"))

	link, err := arquivos.URLTemporaria(ctx, chave, time.Minute)
	require.NoError(t, err)
	status, recebido, tipo := baixar(t, link)
	assert.Equal(t, http.StatusOK, status)
	assert.Equal(t, conteudo, recebido)
	assert.Equal(t, "image/jpeg", tipo)

	// O arquivo nunca é público: sem a assinatura do link, o servidor recusa.
	semAssinatura, _, _ := baixar(t, cfg.Endpoint+"/"+bucketDeTeste+"/"+chave)
	assert.Equal(t, http.StatusForbidden, semAssinatura)

	// A API lê o arquivo para entregar ela mesma (imagem de banner, RN-172).
	leitor, err := arquivos.Abrir(ctx, chave)
	require.NoError(t, err)
	lido, err := io.ReadAll(leitor)
	require.NoError(t, leitor.Close())
	require.NoError(t, err)
	assert.Equal(t, conteudo, lido)

	require.NoError(t, arquivos.Remover(ctx, chave))
	depois, _, _ := baixar(t, link)
	assert.Equal(t, http.StatusNotFound, depois)
	_, err = arquivos.Abrir(ctx, chave)
	assert.ErrorIs(t, err, domain.ErrRegistroNaoEncontrado)

	// Remover o que já não existe não é erro.
	assert.NoError(t, arquivos.Remover(ctx, chave))
}

func TestS3ComProblemaViraServicoIndisponivel(t *testing.T) {
	ctx := context.Background()
	cfg := subirS3(t)

	semBucket := cfg
	semBucket.Bucket = "bucket-que-nao-existe"
	assert.ErrorIs(t, NewS3(semBucket).Verificar(ctx), domain.ErrServicoIndisponivel)

	comSegredoErrado := cfg
	comSegredoErrado.SecretKey = "outro-segredo"
	assert.ErrorIs(t, NewS3(comSegredoErrado).Verificar(ctx), domain.ErrServicoIndisponivel)

	foraDoAr := cfg
	foraDoAr.Endpoint = "http://127.0.0.1:1"
	ctxCurto, cancelar := context.WithTimeout(ctx, 5*time.Second)
	defer cancelar()
	assert.ErrorIs(t, NewS3(foraDoAr).Verificar(ctxCurto), domain.ErrServicoIndisponivel)
}
