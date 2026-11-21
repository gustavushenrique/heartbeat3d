// Package cupons é o cadastro de cupons no admin (RN-060 a RN-069). O cálculo do desconto fica
// no domínio e é aplicado pelo carrinho e pelo pedido; aqui ficam a criação, a edição e as
// travas do cupom já usado.
package cupons

import (
	"context"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const entidadeCupom = "cupom"

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.CuponsRepo.
type Repositorio interface {
	ListarDoAdmin(ctx context.Context, f domain.FiltroDeCupons) ([]domain.CupomDoAdmin, error)
	BuscarDoAdmin(ctx context.Context, id uuid.UUID) (domain.CupomDoAdmin, error)
	TravarDoAdmin(ctx context.Context, id uuid.UUID) error
	Criar(ctx context.Context, c domain.Cupom) error
	Atualizar(ctx context.Context, c domain.Cupom) error
	Excluir(ctx context.Context, id uuid.UUID) error
	DefinirEscopo(ctx context.Context, cupomID uuid.UUID, produtos, categorias []uuid.UUID) error
	CategoriasPorCaminho(ctx context.Context, caminhos []string) (map[string]uuid.UUID, error)
	ProdutosExistentes(ctx context.Context, ids []uuid.UUID) ([]uuid.UUID, error)
	TemUso(ctx context.Context, id uuid.UUID) (confirmado, algum bool, err error)
	Usos(ctx context.Context, id uuid.UUID, pagina, porPagina int) ([]domain.UsoDoCupomNoAdmin, int, error)
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
}

// Servico é o cadastro de cupons.
type Servico struct {
	transacao func(ctx context.Context, operacao func(Repositorio) error) error
	leitura   Repositorio
}

// New recebe a transação e o repositório de leitura, sobre o pool.
func New(transacao func(ctx context.Context, operacao func(Repositorio) error) error, leitura Repositorio) *Servico {
	return &Servico{transacao: transacao, leitura: leitura}
}

// Listar devolve os cupons com os filtros, do mais novo para o mais antigo.
func (s *Servico) Listar(ctx context.Context, f domain.FiltroDeCupons) ([]domain.CupomDoAdmin, error) {
	return s.leitura.ListarDoAdmin(ctx, f)
}

// Obter devolve um cupom com o escopo e a contagem de usos.
func (s *Servico) Obter(ctx context.Context, id uuid.UUID) (domain.CupomDoAdmin, error) {
	return s.leitura.BuscarDoAdmin(ctx, id)
}

// Usos devolve uma página dos usos do cupom.
func (s *Servico) Usos(ctx context.Context, id uuid.UUID, pagina, porPagina int) ([]domain.UsoDoCupomNoAdmin, int, error) {
	if _, err := s.leitura.BuscarDoAdmin(ctx, id); err != nil {
		return nil, 0, err
	}
	return s.leitura.Usos(ctx, id, pagina, porPagina)
}

// normalizar deixa o cadastro como ele é gravado: código em maiúsculas (o banco compara sem
// diferenciar, e a tela mostra igual em todo lugar), textos sem espaço sobrando e o que não
// pertence ao tipo ou ao escopo zerado.
func normalizar(c domain.Cupom) domain.Cupom {
	c.Codigo = strings.ToUpper(strings.TrimSpace(c.Codigo))
	c.Descricao, c.TextoDestaque = strings.TrimSpace(c.Descricao), strings.TrimSpace(c.TextoDestaque)
	if c.Tipo != domain.CupomPercentual {
		c.PercentualCentesimos, c.DescontoMaximoCentavos = 0, 0
	}
	if c.Tipo != domain.CupomValorFixo {
		c.ValorCentavos = 0
	}
	if c.Escopo != domain.EscopoProdutos {
		c.ProdutoIDs = nil
	}
	if c.Escopo != domain.EscopoCategorias {
		c.Categorias = nil
	}
	return c
}

// resolverEscopo confere os produtos e as categorias no banco e devolve os ids das categorias.
func resolverEscopo(ctx context.Context, r Repositorio, c domain.Cupom) ([]uuid.UUID, error) {
	campos := map[string]string{}
	if len(c.ProdutoIDs) > 0 {
		existentes, err := r.ProdutosExistentes(ctx, c.ProdutoIDs)
		if err != nil {
			return nil, err
		}
		for _, id := range c.ProdutoIDs {
			if !slices.Contains(existentes, id) {
				campos["produto_ids"] = "Há produto que não existe mais"
			}
		}
	}
	var categorias []uuid.UUID
	if len(c.Categorias) > 0 {
		ids, err := r.CategoriasPorCaminho(ctx, c.Categorias)
		if err != nil {
			return nil, err
		}
		for _, caminho := range c.Categorias {
			id, existe := ids[caminho]
			if !existe {
				campos["categorias"] = "Categoria não encontrada: " + caminho
				continue
			}
			categorias = append(categorias, id)
		}
	}
	if len(campos) > 0 {
		return nil, &domain.ErroDeValidacao{Campos: campos}
	}
	return categorias, nil
}

// Criar grava o cupom e o escopo (RN-060 a RN-068).
func (s *Servico) Criar(ctx context.Context, autor domain.AutorDaEscrita, dados domain.Cupom) (domain.CupomDoAdmin, error) {
	c := normalizar(dados)
	c.ID = domain.NovoID()
	if err := domain.ConferirCupom(c); err != nil {
		return domain.CupomDoAdmin{}, err
	}
	err := s.transacao(ctx, func(r Repositorio) error {
		categorias, err := resolverEscopo(ctx, r, c)
		if err != nil {
			return err
		}
		if err := r.Criar(ctx, c); err != nil {
			return err
		}
		if err := r.DefinirEscopo(ctx, c.ID, c.ProdutoIDs, categorias); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCupom, c.ID, domain.AuditoriaCriar, domain.Diferencas(nil, domain.MapaDoCupom(c))))
	})
	if err != nil {
		return domain.CupomDoAdmin{}, err
	}
	return s.leitura.BuscarDoAdmin(ctx, c.ID)
}

// Atualizar grava a edição inteira. Cupom com uso confirmado não muda código, tipo nem valor
// (RN-069): o desconto dado aos pedidos pagos continua explicável.
func (s *Servico) Atualizar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, dados domain.Cupom) (domain.CupomDoAdmin, error) {
	c := normalizar(dados)
	c.ID = id
	if err := domain.ConferirCupom(c); err != nil {
		return domain.CupomDoAdmin{}, err
	}
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarDoAdmin(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarDoAdmin(ctx, id)
		if err != nil {
			return err
		}
		confirmado, _, err := r.TemUso(ctx, id)
		if err != nil {
			return err
		}
		if confirmado && domain.MudaOQueOUsoTrava(antes.Cupom, c) {
			return domain.ErrCupomComUso
		}
		categorias, err := resolverEscopo(ctx, r, c)
		if err != nil {
			return err
		}
		if err := r.Atualizar(ctx, c); err != nil {
			return err
		}
		if err := r.DefinirEscopo(ctx, id, c.ProdutoIDs, categorias); err != nil {
			return err
		}
		mudou := domain.Diferencas(domain.MapaDoCupom(antes.Cupom), domain.MapaDoCupom(c))
		if len(mudou) == 0 {
			return nil
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCupom, id, domain.AuditoriaAlterar, mudou))
	})
	if err != nil {
		return domain.CupomDoAdmin{}, err
	}
	return s.leitura.BuscarDoAdmin(ctx, id)
}

// Desativar encerra o cupom sem apagar o histórico (RN-069): é o caminho do cupom já usado.
func (s *Servico) Desativar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.CupomDoAdmin, error) {
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarDoAdmin(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarDoAdmin(ctx, id)
		if err != nil {
			return err
		}
		if !antes.Ativo {
			return nil
		}
		depois := antes.Cupom
		depois.Ativo = false
		if err := r.Atualizar(ctx, depois); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCupom, id, domain.AuditoriaStatus,
			map[string]domain.Alteracao{"ativo": {De: true, Para: false}}))
	})
	if err != nil {
		return domain.CupomDoAdmin{}, err
	}
	return s.leitura.BuscarDoAdmin(ctx, id)
}

// Excluir tira o cupom que nunca foi usado (RN-069). O usado só se desativa.
func (s *Servico) Excluir(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarDoAdmin(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarDoAdmin(ctx, id)
		if err != nil {
			return err
		}
		_, algum, err := r.TemUso(ctx, id)
		if err != nil {
			return err
		}
		if algum {
			return domain.ErrCupomComUso
		}
		if err := r.Excluir(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCupom, id, domain.AuditoriaExcluir, domain.Diferencas(domain.MapaDoCupom(antes.Cupom), nil)))
	})
}
