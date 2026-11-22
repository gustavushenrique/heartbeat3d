package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// BannersRepo lê e grava os banners da home (docs/features/banners.md). O serviço usa a mesma
// struct sobre a transação, para a trava, a contagem de ativos e a escrita andarem juntas.
type BannersRepo struct {
	q      *sqlc.Queries
	acesso *AcessoRepo
}

// NewBannersRepo recebe o pool ou uma transação.
func NewBannersRepo(db sqlc.DBTX) *BannersRepo {
	return &BannersRepo{q: sqlc.New(db), acesso: NewAcessoRepo(db)}
}

func botaoNulo(rotulo, destino, ref pgtype.Text) *domain.BotaoDoBanner {
	if !destino.Valid {
		return nil
	}
	return &domain.BotaoDoBanner{Rotulo: rotulo.String, Destino: destino.String, Ref: ref.String}
}

func ponteiroDeID(id uuid.NullUUID) *uuid.UUID {
	if !id.Valid {
		return nil
	}
	return &id.UUID
}

func ponteiroDeData(d pgtype.Date) *pgtype.Date {
	if !d.Valid {
		return nil
	}
	return &d
}

func bannerDaLinha(l sqlc.ListarBannersRow) domain.Banner {
	b := domain.Banner{
		ID: l.ID, Titulo: l.Titulo, Chamada: l.Chamada.String, Texto: l.Texto.String, Fundo: l.Fundo,
		Botao:     domain.BotaoDoBanner{Rotulo: l.BotaoRotulo, Destino: l.BotaoDestino, Ref: l.BotaoRef.String},
		Botao2:    botaoNulo(l.Botao2Rotulo, l.Botao2Destino, l.Botao2Ref),
		ProdutoID: ponteiroDeID(l.ProdutoID), LinhasPrevia: l.LinhasPrevia, Legenda: l.Legenda.String,
		CupomID: ponteiroDeID(l.CupomID), ImagemID: ponteiroDeID(l.ImagemID), ValidoDe: l.ValidoDe.Time, Ativo: l.Ativo, Ordem: int(l.Ordem),
	}
	if l.ImagemID.Valid {
		b.Imagem = &domain.ImagemDoBanner{ID: l.ImagemID.UUID, Largura: int(l.ImagemLargura), Altura: int(l.ImagemAltura)}
	}
	if d := ponteiroDeData(l.ValidoAte); d != nil {
		b.ValidoAte = &d.Time
	}
	if l.CupomID.Valid {
		c := &domain.CupomDoBanner{
			Codigo: l.CupomCodigo, Tipo: l.CupomTipo.String, PercentualCentesimos: l.CupomPercentualCentesimos,
			ValorCentavos: l.CupomValorCentavos.Int64, DescontoMaximoCentavos: l.CupomDescontoMaximoCentavos.Int64,
			Aplicacao: l.CupomAplicacao.String, Ativo: l.CupomAtivo.Bool, Excluido: l.CupomExcluido, ValidoDe: l.CupomValidoDe.Time,
		}
		if d := ponteiroDeData(l.CupomValidoAte); d != nil {
			c.ValidoAte = &d.Time
		}
		b.Cupom = c
	}
	return b
}

// Listar devolve todos os banners não excluídos, na ordem do carrossel, com o cupom de cada um.
func (r *BannersRepo) Listar(ctx context.Context) ([]domain.Banner, error) {
	linhas, err := r.q.ListarBanners(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar banners: %w", traduzir(err))
	}
	banners := make([]domain.Banner, 0, len(linhas))
	for _, l := range linhas {
		banners = append(banners, bannerDaLinha(l))
	}
	return banners, nil
}

// Buscar devolve um banner; inexistente ou excluído é ErrBannerNaoEncontrado. A lista inteira é
// pequena (poucos banners), e ler dela mantém uma consulta só para os dois casos.
func (r *BannersRepo) Buscar(ctx context.Context, id uuid.UUID) (domain.Banner, error) {
	banners, err := r.Listar(ctx)
	if err != nil {
		return domain.Banner{}, err
	}
	for _, b := range banners {
		if b.ID == id {
			return b, nil
		}
	}
	return domain.Banner{}, fmt.Errorf("buscar banner: %w", domain.ErrBannerNaoEncontrado)
}

// Travar trava o cadastro de banners até o fim da transação (RN-170).
func (r *BannersRepo) Travar(ctx context.Context) error {
	if err := r.q.TravarCadastroDeBanners(ctx); err != nil {
		return fmt.Errorf("travar banners: %w", traduzir(err))
	}
	return nil
}

// OutrosAtivos conta os banners ativos além do informado (uuid.Nil conta todos).
func (r *BannersRepo) OutrosAtivos(ctx context.Context, id uuid.UUID) (int, error) {
	n, err := r.q.ContarOutrosBannersAtivos(ctx, id)
	if err != nil {
		return 0, fmt.Errorf("contar banners ativos: %w", traduzir(err))
	}
	return int(n), nil
}

// ProximaOrdem é a posição logo depois do último banner.
func (r *BannersRepo) ProximaOrdem(ctx context.Context) (int, error) {
	n, err := r.q.ProximaOrdemDeBanner(ctx)
	if err != nil {
		return 0, fmt.Errorf("próxima ordem de banner: %w", traduzir(err))
	}
	return int(n), nil
}

type colunasDoBanner struct {
	chamada, texto, botaoRef, botao2Rotulo, botao2Destino, botao2Ref, legenda pgtype.Text
	produto, cupom, imagem                                                    uuid.NullUUID
	linhas                                                                    []string
	ate                                                                       pgtype.Date
}

func colunas(b domain.Banner) colunasDoBanner {
	c := colunasDoBanner{
		chamada: texto(b.Chamada), texto: texto(b.Texto), botaoRef: texto(b.Botao.Ref), legenda: texto(b.Legenda),
		produto: idNulo(b.ProdutoID), cupom: idNulo(b.CupomID), imagem: idNulo(b.ImagemID), ate: dataNula(b.ValidoAte),
	}
	if len(b.LinhasPrevia) > 0 {
		c.linhas = b.LinhasPrevia
	}
	if b.Botao2 != nil {
		c.botao2Rotulo, c.botao2Destino, c.botao2Ref = texto(b.Botao2.Rotulo), texto(b.Botao2.Destino), texto(b.Botao2.Ref)
	}
	return c
}

// Criar grava o banner na posição informada.
func (r *BannersRepo) Criar(ctx context.Context, b domain.Banner) error {
	c := colunas(b)
	err := r.q.CriarBanner(ctx, sqlc.CriarBannerParams{
		ID: b.ID, Titulo: b.Titulo, Chamada: c.chamada, Texto: c.texto, Fundo: b.Fundo,
		BotaoRotulo: b.Botao.Rotulo, BotaoDestino: b.Botao.Destino, BotaoRef: c.botaoRef,
		Botao2Rotulo: c.botao2Rotulo, Botao2Destino: c.botao2Destino, Botao2Ref: c.botao2Ref,
		ProdutoID: c.produto, LinhasPrevia: c.linhas, Legenda: c.legenda, CupomID: c.cupom,
		ValidoDe: pgtype.Date{Time: b.ValidoDe, Valid: true}, ValidoAte: c.ate, Ativo: b.Ativo, Ordem: int32(b.Ordem),
		ImagemID: c.imagem,
	})
	if err != nil {
		return fmt.Errorf("criar banner: %w", traduzir(err))
	}
	return nil
}

// Atualizar grava a edição inteira; a ordem muda só pela rota de ordem.
func (r *BannersRepo) Atualizar(ctx context.Context, b domain.Banner) error {
	c := colunas(b)
	err := r.q.AtualizarBanner(ctx, sqlc.AtualizarBannerParams{
		ID: b.ID, Titulo: b.Titulo, Chamada: c.chamada, Texto: c.texto, Fundo: b.Fundo,
		BotaoRotulo: b.Botao.Rotulo, BotaoDestino: b.Botao.Destino, BotaoRef: c.botaoRef,
		Botao2Rotulo: c.botao2Rotulo, Botao2Destino: c.botao2Destino, Botao2Ref: c.botao2Ref,
		ProdutoID: c.produto, LinhasPrevia: c.linhas, Legenda: c.legenda, CupomID: c.cupom,
		ValidoDe: pgtype.Date{Time: b.ValidoDe, Valid: true}, ValidoAte: c.ate, Ativo: b.Ativo,
		ImagemID: c.imagem,
	})
	if err != nil {
		return fmt.Errorf("atualizar banner: %w", traduzir(err))
	}
	return nil
}

// Excluir faz a exclusão lógica (RN-153).
func (r *BannersRepo) Excluir(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirBanner(ctx, id)
	if err != nil {
		return fmt.Errorf("excluir banner: %w", traduzir(err))
	}
	if n == 0 {
		return fmt.Errorf("excluir banner: %w", domain.ErrBannerNaoEncontrado)
	}
	return nil
}

// DefinirOrdem grava a posição de um banner.
func (r *BannersRepo) DefinirOrdem(ctx context.Context, id uuid.UUID, ordem int) error {
	if err := r.q.DefinirOrdemDoBanner(ctx, sqlc.DefinirOrdemDoBannerParams{ID: id, Ordem: int32(ordem)}); err != nil {
		return fmt.Errorf("ordenar banner: %w", traduzir(err))
	}
	return nil
}

// AplicacaoDoCupom devolve se o cupom é por código ou automático; inexistente ou excluído é
// ErrRegistroNaoEncontrado.
func (r *BannersRepo) AplicacaoDoCupom(ctx context.Context, id uuid.UUID) (string, error) {
	aplicacao, err := r.q.BuscarAplicacaoDoCupom(ctx, id)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return "", err
		}
		return "", fmt.Errorf("buscar cupom do banner: %w", err)
	}
	return aplicacao, nil
}

// RegistrarAuditoria grava a escrita do admin na mesma transação (RN-140).
func (r *BannersRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	return r.acesso.RegistrarAuditoria(ctx, e)
}

// CriarImagem registra a imagem de fundo já gravada no armazenamento (RN-172).
func (r *BannersRepo) CriarImagem(ctx context.Context, i domain.ImagemDoBanner) error {
	err := r.q.CriarImagemDeBanner(ctx, sqlc.CriarImagemDeBannerParams{
		ID: i.ID, Chave: i.Chave, Tipo: i.Tipo, Largura: int32(i.Largura), Altura: int32(i.Altura), TamanhoBytes: int32(i.TamanhoBytes),
	})
	if err != nil {
		return fmt.Errorf("criar imagem de banner: %w", traduzir(err))
	}
	return nil
}

// BuscarImagem devolve a imagem pelo id; inexistente é ErrImagemNaoEncontrada.
func (r *BannersRepo) BuscarImagem(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, error) {
	l, err := r.q.BuscarImagemDeBanner(ctx, id)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.ImagemDoBanner{}, fmt.Errorf("buscar imagem de banner: %w", domain.ErrImagemNaoEncontrada)
		}
		return domain.ImagemDoBanner{}, fmt.Errorf("buscar imagem de banner: %w", err)
	}
	return domain.ImagemDoBanner{
		ID: l.ID, Chave: l.Chave, Tipo: l.Tipo, Largura: int(l.Largura), Altura: int(l.Altura), TamanhoBytes: int64(l.TamanhoBytes),
	}, nil
}

// ImagensOrfas lista as imagens que nenhum banner usa, criadas antes do instante informado.
func (r *BannersRepo) ImagensOrfas(ctx context.Context, antesDe time.Time) ([]domain.ImagemDoBanner, error) {
	linhas, err := r.q.ListarImagensDeBannerOrfas(ctx, antesDe)
	if err != nil {
		return nil, fmt.Errorf("listar imagens órfãs: %w", traduzir(err))
	}
	imagens := make([]domain.ImagemDoBanner, 0, len(linhas))
	for _, l := range linhas {
		imagens = append(imagens, domain.ImagemDoBanner{ID: l.ID, Chave: l.Chave})
	}
	return imagens, nil
}

// ApagarImagem apaga o registro da imagem se ela continua órfã. Devolve false quando um banner
// passou a usá-la: aí o arquivo fica.
func (r *BannersRepo) ApagarImagem(ctx context.Context, id uuid.UUID) (bool, error) {
	n, err := r.q.ApagarImagemDeBanner(ctx, id)
	if err != nil {
		return false, fmt.Errorf("apagar imagem de banner: %w", traduzir(err))
	}
	return n > 0, nil
}
