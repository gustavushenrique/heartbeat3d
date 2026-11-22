// Package armazenamento guarda arquivos fora do disco do container: fotos de chamado, anexo
// de orçamento e imagem de produto. Disco local some no próximo deploy.
package armazenamento

import (
	"context"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Armazenamento é o que a aplicação precisa de um depósito de arquivos. Quem usa fala com a
// interface: o serviço é o mesmo com o servidor S3 local no desenvolvimento e o Object Storage na produção.
type Armazenamento interface {
	// Salvar grava o conteúdo na chave, substituindo o que houver.
	Salvar(ctx context.Context, chave string, conteudo io.Reader, tamanho int64, tipoConteudo string) error
	// Abrir devolve o conteúdo do arquivo, para a API entregar sem expor o depósito. Quem chama
	// fecha o leitor. Chave que não existe é domain.ErrRegistroNaoEncontrado.
	Abrir(ctx context.Context, chave string) (io.ReadCloser, error)
	// URLTemporaria devolve um link de leitura que vence sozinho. O arquivo nunca é público.
	URLTemporaria(ctx context.Context, chave string, validade time.Duration) (string, error)
	// Remover apaga o arquivo. Chave que não existe não é erro.
	Remover(ctx context.Context, chave string) error
	// Verificar confere que o depósito responde. É o que o /ready chama.
	Verificar(ctx context.Context) error
}

// ConfigS3 são os dados de acesso a um armazenamento compatível com S3.
type ConfigS3 struct {
	Endpoint  string
	Regiao    string
	Bucket    string
	AccessKey string
	SecretKey string
}

// S3 implementa Armazenamento sobre a API do S3.
type S3 struct {
	cliente   *s3.Client
	assinante *s3.PresignClient
	bucket    string
}

var _ Armazenamento = (*S3)(nil)

// NewS3 monta o cliente. Não faz chamada de rede: quem confere a conexão é o Verificar.
func NewS3(cfg ConfigS3) *S3 {
	cliente := s3.New(s3.Options{
		Region:       cfg.Regiao,
		BaseEndpoint: aws.String(cfg.Endpoint),
		Credentials:  credentials.NewStaticCredentialsProvider(cfg.AccessKey, cfg.SecretKey, ""),
		// O servidor S3 local e o Object Storage da OCI atendem o bucket no caminho, e não no subdomínio.
		UsePathStyle: true,
	})
	return &S3{cliente: cliente, assinante: s3.NewPresignClient(cliente), bucket: cfg.Bucket}
}

func (a *S3) Salvar(ctx context.Context, chave string, conteudo io.Reader, tamanho int64, tipoConteudo string) error {
	_, err := a.cliente.PutObject(ctx, &s3.PutObjectInput{
		Bucket:        aws.String(a.bucket),
		Key:           aws.String(chave),
		Body:          conteudo,
		ContentLength: aws.Int64(tamanho),
		ContentType:   aws.String(tipoConteudo),
	})
	if err != nil {
		return fmt.Errorf("salvar arquivo: %w: %w", domain.ErrServicoIndisponivel, err)
	}
	return nil
}

func (a *S3) Abrir(ctx context.Context, chave string) (io.ReadCloser, error) {
	saida, err := a.cliente.GetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(a.bucket),
		Key:    aws.String(chave),
	})
	if err != nil {
		var semChave *types.NoSuchKey
		if errors.As(err, &semChave) {
			return nil, fmt.Errorf("abrir arquivo: %w", domain.ErrRegistroNaoEncontrado)
		}
		return nil, fmt.Errorf("abrir arquivo: %w: %w", domain.ErrServicoIndisponivel, err)
	}
	return saida.Body, nil
}

func (a *S3) URLTemporaria(ctx context.Context, chave string, validade time.Duration) (string, error) {
	requisicao, err := a.assinante.PresignGetObject(ctx, &s3.GetObjectInput{
		Bucket: aws.String(a.bucket),
		Key:    aws.String(chave),
	}, s3.WithPresignExpires(validade))
	if err != nil {
		return "", fmt.Errorf("assinar link do arquivo: %w", err)
	}
	return requisicao.URL, nil
}

func (a *S3) Remover(ctx context.Context, chave string) error {
	_, err := a.cliente.DeleteObject(ctx, &s3.DeleteObjectInput{
		Bucket: aws.String(a.bucket),
		Key:    aws.String(chave),
	})
	if err != nil {
		return fmt.Errorf("remover arquivo: %w: %w", domain.ErrServicoIndisponivel, err)
	}
	return nil
}

func (a *S3) Verificar(ctx context.Context) error {
	if _, err := a.cliente.HeadBucket(ctx, &s3.HeadBucketInput{Bucket: aws.String(a.bucket)}); err != nil {
		return fmt.Errorf("conferir o armazenamento: %w: %w", domain.ErrServicoIndisponivel, err)
	}
	return nil
}
