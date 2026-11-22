package banners

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	// Os formatos aceitos (RN-172) registram o leitor de cabeçalho no pacote image.
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/google/uuid"
	_ "golang.org/x/image/webp"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Arquivos é o que o serviço precisa do armazenamento. Quem implementa é armazenamento.S3.
type Arquivos interface {
	Salvar(ctx context.Context, chave string, conteudo io.Reader, tamanho int64, tipoConteudo string) error
	Abrir(ctx context.Context, chave string) (io.ReadCloser, error)
	Remover(ctx context.Context, chave string) error
}

// formatoDoTipo liga o tipo detectado no conteúdo ao nome que o pacote image dá ao formato. Os dois
// precisam concordar: um arquivo que começa como PNG e não tem cabeçalho de PNG é recusado.
var formatoDoTipo = map[string]string{"image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp"}

// lerImagem confere o arquivo pelo conteúdo, nunca pelo nome nem pelo tipo que o navegador declarou
// (RN-172). Lê só o cabeçalho para as dimensões: a imagem inteira não é decodificada, e um arquivo
// pequeno que se diz enorme não consome memória.
func lerImagem(conteudo []byte) (tipo string, largura, altura int) {
	tipo = http.DetectContentType(conteudo)
	formato, aceito := formatoDoTipo[tipo]
	if !aceito {
		return "", 0, 0
	}
	cfg, nome, err := image.DecodeConfig(bytes.NewReader(conteudo))
	if err != nil || nome != formato {
		return "", 0, 0
	}
	return tipo, cfg.Width, cfg.Height
}

// EnviarImagem confere a imagem de fundo, grava no armazenamento e registra. O banner a usa
// quando for salvo com o id devolvido; até lá ela é órfã, e a faxina apaga se ninguém a usar.
func (s *Servico) EnviarImagem(ctx context.Context, conteudo io.Reader) (domain.ImagemDoBanner, error) {
	// Um byte além do limite basta para saber que passou, sem ler o resto.
	dados, err := io.ReadAll(io.LimitReader(conteudo, domain.MaxBytesDaImagemDeBanner+1))
	if err != nil {
		return domain.ImagemDoBanner{}, fmt.Errorf("ler imagem enviada: %w", err)
	}
	tipo, largura, altura := lerImagem(dados)
	if err := domain.ConferirImagemDeBanner(tipo, largura, altura, int64(len(dados))); err != nil {
		return domain.ImagemDoBanner{}, err
	}
	imagem := domain.ImagemDoBanner{ID: domain.NovoID(), Tipo: tipo, Largura: largura, Altura: altura, TamanhoBytes: int64(len(dados))}
	// O id entra na chave: cada envio é um arquivo novo, e o que já foi entregue nunca muda.
	imagem.Chave = fmt.Sprintf("banners/%s.%s", imagem.ID, domain.TiposDaImagemDeBanner[tipo])
	if err := s.arquivos.Salvar(ctx, imagem.Chave, bytes.NewReader(dados), imagem.TamanhoBytes, tipo); err != nil {
		return domain.ImagemDoBanner{}, err
	}
	if err := s.leitura.CriarImagem(ctx, imagem); err != nil {
		// Sem o registro, a faxina nunca acharia o arquivo: apaga agora, no melhor esforço.
		if errRemover := s.arquivos.Remover(ctx, imagem.Chave); errRemover != nil {
			slog.WarnContext(ctx, "arquivo de imagem de banner ficou sem registro", "chave", imagem.Chave, "erro", errRemover)
		}
		return domain.ImagemDoBanner{}, err
	}
	return imagem, nil
}

// abrirImagem devolve a imagem com o conteúdo. Arquivo que sumiu do armazenamento é o mesmo 404.
func (s *Servico) abrirImagem(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, io.ReadCloser, error) {
	imagem, err := s.leitura.BuscarImagem(ctx, id)
	if err != nil {
		return domain.ImagemDoBanner{}, nil, err
	}
	conteudo, err := s.arquivos.Abrir(ctx, imagem.Chave)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.ImagemDoBanner{}, nil, fmt.Errorf("abrir imagem de banner: %w", domain.ErrImagemNaoEncontrada)
	}
	if err != nil {
		return domain.ImagemDoBanner{}, nil, err
	}
	return imagem, conteudo, nil
}

// ImagemNoAr entrega a imagem só se um banner no ar a usa (RN-172): a de banner agendado, inativo
// ou excluído não sai em público.
func (s *Servico) ImagemNoAr(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, io.ReadCloser, error) {
	noAr, err := s.NoAr(ctx)
	if err != nil {
		return domain.ImagemDoBanner{}, nil, err
	}
	for _, b := range noAr {
		if b.ImagemID != nil && *b.ImagemID == id {
			return s.abrirImagem(ctx, id)
		}
	}
	return domain.ImagemDoBanner{}, nil, fmt.Errorf("imagem fora do ar: %w", domain.ErrImagemNaoEncontrada)
}

// ImagemDoAdmin entrega qualquer imagem, para a prévia do editor.
func (s *Servico) ImagemDoAdmin(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, io.ReadCloser, error) {
	return s.abrirImagem(ctx, id)
}

// guardaDaImagemOrfa é o tempo que a imagem enviada espera o banner ser salvo antes de ser apagada.
const guardaDaImagemOrfa = 24 * time.Hour

// RepositorioDaFaxina é o que a faxina precisa do banco. Quem implementa é postgres.BannersRepo.
type RepositorioDaFaxina interface {
	ImagensOrfas(ctx context.Context, antesDe time.Time) ([]domain.ImagemDoBanner, error)
	ApagarImagem(ctx context.Context, id uuid.UUID) (bool, error)
}

// Faxina é a rotina do worker que apaga a imagem que nenhum banner usa.
type Faxina struct {
	repositorio RepositorioDaFaxina
	arquivos    Arquivos
	agora       func() time.Time
}

// NewFaxina monta a rotina.
func NewFaxina(repositorio RepositorioDaFaxina, arquivos Arquivos) *Faxina {
	return &Faxina{repositorio: repositorio, arquivos: arquivos, agora: time.Now}
}

// ComRelogio troca o relógio da faxina: os testes passam do prazo de guarda sem esperar um dia.
func (f *Faxina) ComRelogio(agora func() time.Time) *Faxina {
	f.agora = agora
	return f
}

// LimparImagensOrfas apaga as imagens enviadas há mais de um dia que nenhum banner usa: as que
// nunca foram salvas num banner e as que foram trocadas. O registro sai antes do arquivo: se um
// banner passou a usar a imagem nesse meio tempo, o banco recusa, e o arquivo fica.
func (f *Faxina) LimparImagensOrfas(ctx context.Context) error {
	orfas, err := f.repositorio.ImagensOrfas(ctx, f.agora().Add(-guardaDaImagemOrfa))
	if err != nil {
		return err
	}
	apagadas := 0
	for _, imagem := range orfas {
		apagou, err := f.repositorio.ApagarImagem(ctx, imagem.ID)
		if err != nil {
			return err
		}
		if !apagou {
			continue
		}
		// O registro já saiu: um arquivo que não sai agora fica perdido no depósito, mas não quebra
		// nada. Fica no log para quem cuida do armazenamento.
		if err := f.arquivos.Remover(ctx, imagem.Chave); err != nil {
			slog.WarnContext(ctx, "arquivo de imagem órfã não foi apagado", "chave", imagem.Chave, "erro", err)
			continue
		}
		apagadas++
	}
	if apagadas > 0 {
		slog.InfoContext(ctx, "imagens de banner órfãs apagadas", "quantidade", apagadas)
	}
	return nil
}
