// Package banners é o carrossel da home (entrega 7.3, RN-170 a RN-175): o cadastro no admin e a
// leitura pública, que devolve só os banners no ar, com o produto e o cupom já resolvidos.
package banners

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const entidadeBanner = "banner"

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.BannersRepo.
type Repositorio interface {
	Listar(ctx context.Context) ([]domain.Banner, error)
	Buscar(ctx context.Context, id uuid.UUID) (domain.Banner, error)
	Travar(ctx context.Context) error
	OutrosAtivos(ctx context.Context, id uuid.UUID) (int, error)
	ProximaOrdem(ctx context.Context) (int, error)
	Criar(ctx context.Context, b domain.Banner) error
	Atualizar(ctx context.Context, b domain.Banner) error
	Excluir(ctx context.Context, id uuid.UUID) error
	DefinirOrdem(ctx context.Context, id uuid.UUID, ordem int) error
	AplicacaoDoCupom(ctx context.Context, id uuid.UUID) (string, error)
	CriarImagem(ctx context.Context, i domain.ImagemDoBanner) error
	BuscarImagem(ctx context.Context, id uuid.UUID) (domain.ImagemDoBanner, error)
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
}

// Catalogo é a vitrine de hoje. Quem implementa é service/catalogo.Servico, que já aplica as
// regras de produto visível e de kit à venda (RN-031, RN-051): o banner não as repete.
type Catalogo interface {
	Produtos(ctx context.Context, filtro domain.FiltroDaVitrine) ([]domain.ProdutoResumo, error)
	Categorias(ctx context.Context) ([]domain.Categoria, error)
	Kits(ctx context.Context) ([]domain.Kit, error)
}

// Servico é o cadastro e a leitura dos banners.
type Servico struct {
	transacao func(ctx context.Context, operacao func(Repositorio) error) error
	leitura   Repositorio
	catalogo  Catalogo
	arquivos  Arquivos
	agora     func() time.Time
}

// New recebe a transação, o repositório de leitura (sobre o pool), o catálogo e o armazenamento
// das imagens de fundo.
func New(transacao func(ctx context.Context, operacao func(Repositorio) error) error, leitura Repositorio, catalogo Catalogo, arquivos Arquivos) *Servico {
	return &Servico{transacao: transacao, leitura: leitura, catalogo: catalogo, arquivos: arquivos, agora: time.Now}
}

// BannerDoAdmin é o banner com a situação de hoje, para a lista do admin.
type BannerDoAdmin struct {
	domain.Banner
	Situacao string
}

// BannerNoAr é o banner como a home o mostra: o produto do visual já resumido (RN-172).
type BannerNoAr struct {
	domain.Banner
	Produto *domain.ProdutoResumo
}

// vitrine monta o que está à venda hoje.
func (s *Servico) vitrine(ctx context.Context) (domain.VitrineDoBanner, error) {
	v := domain.VitrineDoBanner{
		Produtos: map[uuid.UUID]domain.ProdutoResumo{}, PorSlug: map[string]uuid.UUID{},
		Categorias: map[string]bool{}, Kits: map[string]bool{},
	}
	produtos, err := s.catalogo.Produtos(ctx, domain.FiltroDaVitrine{})
	if err != nil {
		return v, err
	}
	for _, p := range produtos {
		v.Produtos[p.ID] = p
		v.PorSlug[p.Slug] = p.ID
	}
	categorias, err := s.catalogo.Categorias(ctx)
	if err != nil {
		return v, err
	}
	for _, c := range categorias {
		v.Categorias[c.Slug] = true
	}
	kits, err := s.catalogo.Kits(ctx)
	if err != nil {
		return v, err
	}
	for _, k := range kits {
		v.Kits[k.Slug] = true
	}
	return v, nil
}

func (s *Servico) hoje() time.Time { return domain.HojeNaLoja(s.agora()) }

// NoAr devolve os banners que a home mostra agora, na ordem (RN-170 a RN-173). Banner cujo
// produto, destino ou cupom saiu de cena fica de fora, sem esperar o admin.
func (s *Servico) NoAr(ctx context.Context) ([]BannerNoAr, error) {
	banners, err := s.leitura.Listar(ctx)
	if err != nil {
		return nil, err
	}
	v, err := s.vitrine(ctx)
	if err != nil {
		return nil, err
	}
	hoje := s.hoje()
	noAr := make([]BannerNoAr, 0, len(banners))
	for _, b := range banners {
		if domain.SituacaoDoBanner(b, v, hoje) != domain.BannerNoAr {
			continue
		}
		item := BannerNoAr{Banner: b}
		if b.ProdutoID != nil {
			p := v.Produtos[*b.ProdutoID]
			item.Produto = &p
		}
		noAr = append(noAr, item)
		// RN-170: o limite vale também na leitura, se o cadastro algum dia passar dele.
		if len(noAr) == domain.MaxBannersAtivos {
			break
		}
	}
	return noAr, nil
}

// Listar devolve todos os banners do cadastro, na ordem, com a situação de hoje.
func (s *Servico) Listar(ctx context.Context) ([]BannerDoAdmin, error) {
	banners, err := s.leitura.Listar(ctx)
	if err != nil {
		return nil, err
	}
	v, err := s.vitrine(ctx)
	if err != nil {
		return nil, err
	}
	hoje := s.hoje()
	lista := make([]BannerDoAdmin, 0, len(banners))
	for _, b := range banners {
		lista = append(lista, BannerDoAdmin{Banner: b, Situacao: domain.SituacaoDoBanner(b, v, hoje)})
	}
	return lista, nil
}

// Obter devolve um banner com a situação de hoje.
func (s *Servico) Obter(ctx context.Context, id uuid.UUID) (BannerDoAdmin, error) {
	b, err := s.leitura.Buscar(ctx, id)
	if err != nil {
		return BannerDoAdmin{}, err
	}
	v, err := s.vitrine(ctx)
	if err != nil {
		return BannerDoAdmin{}, err
	}
	return BannerDoAdmin{Banner: b, Situacao: domain.SituacaoDoBanner(b, v, s.hoje())}, nil
}

// conferirNaVitrine confere o que depende do catálogo e do banco: destinos e produto à venda
// (RN-171, RN-172), imagem enviada (RN-172) e cupom por código (RN-173).
func (s *Servico) conferirNaVitrine(ctx context.Context, r Repositorio, b domain.Banner) error {
	v, err := s.vitrine(ctx)
	if err != nil {
		return err
	}
	campos := map[string]string{}
	if !v.DestinoNaVitrine(b.Botao) {
		campos["botao.ref"] = "Essa página não está na loja agora"
	}
	if b.Botao2 != nil && !v.DestinoNaVitrine(*b.Botao2) {
		campos["botao2.ref"] = "Essa página não está na loja agora"
	}
	if b.ProdutoID != nil {
		if _, existe := v.Produtos[*b.ProdutoID]; !existe {
			campos["produto_id"] = "Esse produto não está à venda na loja"
		}
	}
	if b.ImagemID != nil {
		_, err := r.BuscarImagem(ctx, *b.ImagemID)
		switch {
		case errors.Is(err, domain.ErrImagemNaoEncontrada):
			campos["imagem_id"] = "A imagem não foi encontrada. Envie de novo"
		case err != nil:
			return err
		}
	}
	if b.CupomID != nil {
		aplicacao, err := r.AplicacaoDoCupom(ctx, *b.CupomID)
		switch {
		case errors.Is(err, domain.ErrRegistroNaoEncontrado):
			campos["cupom_id"] = "Cupom não encontrado"
		case err != nil:
			return err
		case aplicacao != domain.CupomPorCodigo:
			campos["cupom_id"] = "Só cupom por código: o automático não tem código para o cliente digitar"
		}
	}
	if len(campos) > 0 {
		return &domain.ErroDeValidacao{Campos: campos}
	}
	return nil
}

// conferirLimite recusa o sétimo banner ativo (RN-170). Roda com o cadastro travado.
func conferirLimite(ctx context.Context, r Repositorio, b domain.Banner) error {
	if !b.Ativo {
		return nil
	}
	outros, err := r.OutrosAtivos(ctx, b.ID)
	if err != nil {
		return err
	}
	if outros >= domain.MaxBannersAtivos {
		return domain.ErrLimiteDeBanners
	}
	return nil
}

// Criar grava o banner no fim do carrossel.
func (s *Servico) Criar(ctx context.Context, autor domain.AutorDaEscrita, dados domain.Banner) (BannerDoAdmin, error) {
	b := domain.NormalizarBanner(dados)
	b.ID = domain.NovoID()
	if err := domain.ConferirBanner(b); err != nil {
		return BannerDoAdmin{}, err
	}
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.Travar(ctx); err != nil {
			return err
		}
		if err := s.conferirNaVitrine(ctx, r, b); err != nil {
			return err
		}
		if err := conferirLimite(ctx, r, b); err != nil {
			return err
		}
		ordem, err := r.ProximaOrdem(ctx)
		if err != nil {
			return err
		}
		b.Ordem = ordem
		if err := r.Criar(ctx, b); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeBanner, b.ID, domain.AuditoriaCriar, domain.Diferencas(nil, domain.MapaDoBanner(b))))
	})
	if err != nil {
		return BannerDoAdmin{}, err
	}
	return s.Obter(ctx, b.ID)
}

// Atualizar grava a edição inteira, inclusive ativar e desativar.
func (s *Servico) Atualizar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, dados domain.Banner) (BannerDoAdmin, error) {
	b := domain.NormalizarBanner(dados)
	b.ID = id
	if err := domain.ConferirBanner(b); err != nil {
		return BannerDoAdmin{}, err
	}
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.Travar(ctx); err != nil {
			return err
		}
		antes, err := r.Buscar(ctx, id)
		if err != nil {
			return err
		}
		if err := s.conferirNaVitrine(ctx, r, b); err != nil {
			return err
		}
		if err := conferirLimite(ctx, r, b); err != nil {
			return err
		}
		if err := r.Atualizar(ctx, b); err != nil {
			return err
		}
		mudou := domain.Diferencas(domain.MapaDoBanner(antes), domain.MapaDoBanner(b))
		if len(mudou) == 0 {
			return nil
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeBanner, id, domain.AuditoriaAlterar, mudou))
	})
	if err != nil {
		return BannerDoAdmin{}, err
	}
	return s.Obter(ctx, id)
}

// Ordenar grava a nova ordem do carrossel. A lista precisa citar todos os banners, uma vez cada:
// uma lista parcial, feita sobre uma tela desatualizada, embaralharia os que ficaram de fora.
func (s *Servico) Ordenar(ctx context.Context, autor domain.AutorDaEscrita, ids []uuid.UUID) ([]BannerDoAdmin, error) {
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.Travar(ctx); err != nil {
			return err
		}
		atuais, err := r.Listar(ctx)
		if err != nil {
			return err
		}
		if len(ids) != len(atuais) {
			return &domain.ErroDeValidacao{Campos: map[string]string{"ids": "A lista mudou. Recarregue a página e ordene de novo"}}
		}
		for _, b := range atuais {
			if !slices.Contains(ids, b.ID) {
				return &domain.ErroDeValidacao{Campos: map[string]string{"ids": "A lista mudou. Recarregue a página e ordene de novo"}}
			}
		}
		// Um evento por banner que mudou de lugar, para a trilha de cada um contar a história inteira.
		posicaoAntes := map[uuid.UUID]int{}
		for _, b := range atuais {
			posicaoAntes[b.ID] = b.Ordem
		}
		for i, id := range ids {
			if posicaoAntes[id] == i {
				continue
			}
			if err := r.DefinirOrdem(ctx, id, i); err != nil {
				return err
			}
			if err := r.RegistrarAuditoria(ctx, autor.Evento(entidadeBanner, id, domain.AuditoriaAlterar,
				map[string]domain.Alteracao{"ordem": {De: posicaoAntes[id], Para: i}})); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return s.Listar(ctx)
}

// Excluir tira o banner do cadastro (exclusão lógica, RN-153).
func (s *Servico) Excluir(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		antes, err := r.Buscar(ctx, id)
		if err != nil {
			return err
		}
		if err := r.Excluir(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeBanner, id, domain.AuditoriaExcluir, domain.Diferencas(domain.MapaDoBanner(antes), nil)))
	})
}
