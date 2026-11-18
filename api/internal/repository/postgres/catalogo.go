package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// CatalogoRepo lê o catálogo público (docs/features/catalogo-e-produtos.md). A regra do que
// a loja enxerga (status, visível, disponibilidade) está nas consultas de db/queries/catalogo.sql;
// aqui só se converte para o domínio. As leituras de itens relacionados (opções, materiais,
// paletas) recebem a lista de ids e trazem tudo numa consulta, para a vitrine não fazer uma
// consulta por produto.
type CatalogoRepo struct {
	q *sqlc.Queries
}

// NewCatalogoRepo recebe o pool ou uma transação.
func NewCatalogoRepo(db sqlc.DBTX) *CatalogoRepo {
	return &CatalogoRepo{q: sqlc.New(db)}
}

// ListarMateriais devolve os slugs dos materiais ativos, na ordem de exibição.
func (r *CatalogoRepo) ListarMateriais(ctx context.Context) ([]string, error) {
	linhas, err := r.q.ListarMateriais(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar materiais: %w", traduzir(err))
	}
	slugs := make([]string, 0, len(linhas))
	for _, l := range linhas {
		slugs = append(slugs, l.Slug)
	}
	return slugs, nil
}

// ListarCores devolve todas as cores, disponíveis ou não.
func (r *CatalogoRepo) ListarCores(ctx context.Context) ([]domain.Cor, error) {
	linhas, err := r.q.ListarCores(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar cores: %w", traduzir(err))
	}
	cores := make([]domain.Cor, 0, len(linhas))
	for _, l := range linhas {
		cores = append(cores, domain.Cor{Slug: l.Slug, Nome: l.Nome, Hex: l.Hex, Disponivel: l.Disponivel, Materiais: l.Materiais})
	}
	return cores, nil
}

// ListarPaletas devolve as paletas, com as cores pelos slugs.
func (r *CatalogoRepo) ListarPaletas(ctx context.Context) ([]domain.Paleta, error) {
	linhas, err := r.q.ListarPaletas(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar paletas: %w", traduzir(err))
	}
	paletas := make([]domain.Paleta, 0, len(linhas))
	for _, l := range linhas {
		paletas = append(paletas, domain.Paleta{
			Slug: l.Slug, Nome: l.Nome, PermitidaEmPorta: l.PermitidaEmPorta,
			CorBase: l.CorBase, CorTexto: l.CorTexto, CorDestaque: l.CorDestaque, CorRealce: l.CorRealce,
		})
	}
	return paletas, nil
}

// ListarCategorias devolve raízes e subcategorias numa lista só, na ordem de exibição; a
// árvore é montada pelo serviço.
func (r *CatalogoRepo) ListarCategorias(ctx context.Context) ([]domain.Categoria, error) {
	linhas, err := r.q.ListarCategorias(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar categorias: %w", traduzir(err))
	}
	categorias := make([]domain.Categoria, 0, len(linhas))
	for _, l := range linhas {
		categorias = append(categorias, domain.Categoria{
			Slug: l.Slug, Nome: l.Nome, NomeCurto: l.NomeCurto,
			Titulo: l.Titulo.String, Comando: l.Comando.String, Descricao: l.Descricao.String,
			PaiSlug: l.PaiSlug.String, QuantidadeProdutos: int(l.QuantidadeProdutos),
		})
	}
	return categorias, nil
}

// ListarProfissoes devolve as profissões que têm produto na vitrine.
func (r *CatalogoRepo) ListarProfissoes(ctx context.Context) ([]domain.Profissao, error) {
	linhas, err := r.q.ListarProfissoes(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar profissões: %w", traduzir(err))
	}
	profissoes := make([]domain.Profissao, 0, len(linhas))
	for _, l := range linhas {
		profissoes = append(profissoes, domain.Profissao{Slug: l.Slug, Nome: l.Nome, Descricao: l.Descricao.String, QuantidadeProdutos: int(l.QuantidadeProdutos)})
	}
	return profissoes, nil
}

// ListarProdutos devolve os cards da vitrine, ainda sem opções, materiais, paletas e
// profissões, que vêm das leituras por lista de ids.
func (r *CatalogoRepo) ListarProdutos(ctx context.Context, filtro domain.FiltroDaVitrine) ([]domain.ProdutoResumo, error) {
	linhas, err := r.q.ListarProdutosDaVitrine(ctx, sqlc.ListarProdutosDaVitrineParams{
		Categoria: texto(filtro.Categoria), Subcategoria: texto(filtro.Subcategoria),
		Profissao: texto(filtro.Profissao), Busca: texto(filtro.Busca),
	})
	if err != nil {
		return nil, fmt.Errorf("listar produtos: %w", traduzir(err))
	}
	produtos := make([]domain.ProdutoResumo, 0, len(linhas))
	for _, l := range linhas {
		produtos = append(produtos, domain.ProdutoResumo{
			ID: l.ID, Slug: l.Slug, Titulo: l.Titulo, Tipo: l.Tipo, TipoRotulo: l.TipoRotulo,
			Categoria: l.CategoriaSlug, Subcategoria: l.SubcategoriaSlug.String,
			Ilustracao: l.Ilustracao.String, LinhasPrevia: l.LinhasPrevia,
			Acabamento:   acabamentoResumo(l.AcabamentoSlug.String, l.AcabamentoNome.String),
			PaletaPadrao: l.PaletaPadraoSlug.String, Disponibilidade: l.Disponibilidade,
			PrevisaoTexto: l.PrevisaoTexto.String, Selo: l.Selo.String,
		})
	}
	return produtos, nil
}

// BuscarProduto devolve o produto ativo pelo slug, oculto ou não. Rascunho, inativo e
// excluído respondem ErrProdutoNaoEncontrado (RN-030).
func (r *CatalogoRepo) BuscarProduto(ctx context.Context, slug string) (domain.Produto, error) {
	l, err := r.q.BuscarProdutoPorSlug(ctx, slug)
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.Produto{}, fmt.Errorf("buscar produto: %w", domain.ErrProdutoNaoEncontrado)
		}
		return domain.Produto{}, fmt.Errorf("buscar produto: %w", err)
	}
	return domain.Produto{
		ProdutoResumo: domain.ProdutoResumo{
			ID: l.ID, Slug: l.Slug, Titulo: l.Titulo, Tipo: l.Tipo, TipoRotulo: l.TipoRotulo,
			Categoria: l.CategoriaSlug, Subcategoria: l.SubcategoriaSlug.String,
			Ilustracao: l.Ilustracao.String, LinhasPrevia: l.LinhasPrevia,
			Acabamento:   acabamentoResumo(l.AcabamentoSlug.String, l.AcabamentoNome.String),
			PaletaPadrao: l.PaletaPadraoSlug.String, Disponibilidade: l.Disponibilidade,
			PrevisaoTexto: l.PrevisaoTexto.String, Selo: l.Selo.String,
		},
		// A vitrine só lê produto ATIVO, que sempre tem os dois (CHECK da 000007).
		Descricao:    l.Descricao.String,
		DiasProducao: l.DiasProducao.Int32,
		Personalizacao: domain.Personalizacao{
			Ativa: l.PersonalizacaoAtiva, Obrigatoria: l.PersonalizacaoObrigatoria,
			Rotulo: l.PersonalizacaoRotulo.String, Exemplo: l.PersonalizacaoExemplo.String,
			Modelo: l.PersonalizacaoModelo.String, Padrao: l.PersonalizacaoPadrao.String,
			MaxCaracteres: l.PersonalizacaoMaxCaracteres.Int32,
		},
	}, nil
}

// ListarOpcoes devolve as opções ativas de cada produto, na ordem de exibição.
func (r *CatalogoRepo) ListarOpcoes(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]domain.OpcaoDoProduto, error) {
	linhas, err := r.q.ListarOpcoesDosProdutos(ctx, produtoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar opções: %w", traduzir(err))
	}
	porProduto := make(map[uuid.UUID][]domain.OpcaoDoProduto, len(produtoIDs))
	for _, l := range linhas {
		porProduto[l.ProdutoID] = append(porProduto[l.ProdutoID], domain.OpcaoDoProduto{
			ID: l.ID, Tipo: l.Tipo, Nivel: l.Nivel.String, Nome: l.Nome, Descricao: l.Descricao.String,
			MedidaTexto: l.MedidaTexto.String, PrecoCentavos: l.PrecoCentavos,
			LarguraMm: l.LarguraMm.Int32, AlturaMm: l.AlturaMm.Int32, MaxCaracteres: l.MaxCaracteres.Int32,
			Recomendada: l.Recomendada,
		})
	}
	return porProduto, nil
}

// ListarMateriaisDosProdutos devolve os materiais ativos de cada produto.
func (r *CatalogoRepo) ListarMateriaisDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]domain.MaterialDoProduto, error) {
	linhas, err := r.q.ListarMateriaisDosProdutos(ctx, produtoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar materiais dos produtos: %w", traduzir(err))
	}
	porProduto := make(map[uuid.UUID][]domain.MaterialDoProduto, len(produtoIDs))
	for _, l := range linhas {
		porProduto[l.ProdutoID] = append(porProduto[l.ProdutoID], domain.MaterialDoProduto{
			Slug: l.Slug, Nome: l.Nome, Rotulo: l.Rotulo, Dica: l.Dica, AcrescimoCentavos: l.AcrescimoCentavos, Padrao: l.Padrao,
		})
	}
	return porProduto, nil
}

// ListarPaletasDosProdutos devolve os slugs das paletas ligadas a cada produto, antes do
// filtro de disponibilidade.
func (r *CatalogoRepo) ListarPaletasDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]string, error) {
	linhas, err := r.q.ListarPaletasDosProdutos(ctx, produtoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar paletas dos produtos: %w", traduzir(err))
	}
	porProduto := make(map[uuid.UUID][]string, len(produtoIDs))
	for _, l := range linhas {
		porProduto[l.ProdutoID] = append(porProduto[l.ProdutoID], l.Slug)
	}
	return porProduto, nil
}

// ListarProfissoesDosProdutos devolve os slugs das profissões de cada produto.
func (r *CatalogoRepo) ListarProfissoesDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]string, error) {
	linhas, err := r.q.ListarProfissoesDosProdutos(ctx, produtoIDs)
	if err != nil {
		return nil, fmt.Errorf("listar profissões dos produtos: %w", traduzir(err))
	}
	porProduto := make(map[uuid.UUID][]string, len(produtoIDs))
	for _, l := range linhas {
		porProduto[l.ProdutoID] = append(porProduto[l.ProdutoID], l.Slug)
	}
	return porProduto, nil
}

// ListarEspecificacoes devolve a ficha técnica do produto.
func (r *CatalogoRepo) ListarEspecificacoes(ctx context.Context, produtoID uuid.UUID) ([]domain.Especificacao, error) {
	linhas, err := r.q.ListarEspecificacoesDoProduto(ctx, produtoID)
	if err != nil {
		return nil, fmt.Errorf("listar especificações: %w", traduzir(err))
	}
	especificacoes := make([]domain.Especificacao, 0, len(linhas))
	for _, l := range linhas {
		especificacoes = append(especificacoes, domain.Especificacao{Rotulo: l.Rotulo, Valor: l.Valor})
	}
	return especificacoes, nil
}

// BuscarMontador devolve a configuração e o que está disponível no montador. Os padrões vêm
// como configurados; o ajuste ao que está disponível é do serviço.
func (r *CatalogoRepo) BuscarMontador(ctx context.Context) (domain.Montador, error) {
	cfg, err := r.q.BuscarConfiguracaoDoMontador(ctx)
	if err != nil {
		return domain.Montador{}, fmt.Errorf("buscar configuração do montador: %w", traduzir(err))
	}
	montador := domain.Montador{
		PrecoBaseCentavos: cfg.PrecoBaseCentavos, DiasProducao: cfg.DiasProducao,
		FrasePropriaMaxLinhas: cfg.FrasePropriaMaxLinhas, FrasePropriaMaxCaracteres: cfg.FrasePropriaMaxCaracteres,
		Padroes: domain.PadroesDoMontador{
			Formato: cfg.FormatoSlug, Acabamento: cfg.AcabamentoSlug, Material: cfg.MaterialSlug,
			CorBase: cfg.CorBaseSlug, CorTexto: cfg.CorTextoSlug, CorDestaque: cfg.CorDestaqueSlug, Frase: cfg.FraseSlug,
		},
	}

	formatos, err := r.q.ListarFormatosDisponiveis(ctx)
	if err != nil {
		return domain.Montador{}, fmt.Errorf("listar formatos: %w", traduzir(err))
	}
	for _, f := range formatos {
		montador.Formatos = append(montador.Formatos, domain.Formato{
			Slug: f.Slug, Nome: f.Nome, LarguraMm: f.LarguraMm, AlturaMm: f.AlturaMm, Arredondado: f.Arredondado,
			MaxLinhas: f.MaxLinhas, MaxCaracteresLinha: f.MaxCaracteresLinha, AcrescimoCentavos: f.AcrescimoCentavos,
		})
	}

	acabamentos, err := r.q.ListarAcabamentosDisponiveis(ctx)
	if err != nil {
		return domain.Montador{}, fmt.Errorf("listar acabamentos: %w", traduzir(err))
	}
	for _, a := range acabamentos {
		montador.Acabamentos = append(montador.Acabamentos, domain.Acabamento{Slug: a.Slug, Nome: a.Nome, Dica: a.Dica, AcrescimoCentavos: a.AcrescimoCentavos})
	}

	materiais, err := r.q.ListarMateriaisDoMontador(ctx)
	if err != nil {
		return domain.Montador{}, fmt.Errorf("listar materiais do montador: %w", traduzir(err))
	}
	for _, m := range materiais {
		montador.Materiais = append(montador.Materiais, domain.MaterialDoProduto{Slug: m.Slug, Nome: m.Nome, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos})
	}

	frases, err := r.q.ListarFrasesProntas(ctx)
	if err != nil {
		return domain.Montador{}, fmt.Errorf("listar frases prontas: %w", traduzir(err))
	}
	for _, f := range frases {
		montador.Frases = append(montador.Frases, domain.FrasePronta{Slug: f.Slug, Grupo: f.Grupo, Linhas: f.Linhas})
	}
	return montador, nil
}

// ListarKits devolve os kits ativos, ainda sem itens nem paletas. Com slug, só aquele.
func (r *CatalogoRepo) ListarKits(ctx context.Context, slug string) ([]domain.Kit, error) {
	linhas, err := r.q.ListarKits(ctx, texto(slug))
	if err != nil {
		return nil, fmt.Errorf("listar kits: %w", traduzir(err))
	}
	kits := make([]domain.Kit, 0, len(linhas))
	for _, l := range linhas {
		kits = append(kits, domain.Kit{
			ID: l.ID, Slug: l.Slug, Titulo: l.Titulo, Chamada: l.Chamada, Descricao: l.Descricao,
			PrecoCentavos: l.PrecoCentavos, DiasProducao: l.DiasProducao, PaletaPadrao: l.PaletaPadraoSlug, Visivel: l.Visivel,
		})
	}
	return kits, nil
}

// ListarItensDosKits devolve as peças de cada kit, com o estado do produto e da opção, ainda
// sem o material padrão e o menor acréscimo, que o serviço completa.
func (r *CatalogoRepo) ListarItensDosKits(ctx context.Context, kitIDs []uuid.UUID) (map[uuid.UUID][]domain.ItemDoKit, error) {
	linhas, err := r.q.ListarItensDosKits(ctx, kitIDs)
	if err != nil {
		return nil, fmt.Errorf("listar itens dos kits: %w", traduzir(err))
	}
	porKit := make(map[uuid.UUID][]domain.ItemDoKit, len(kitIDs))
	for _, l := range linhas {
		porKit[l.KitID] = append(porKit[l.KitID], domain.ItemDoKit{
			ProdutoID: l.ProdutoID, ProdutoSlug: l.ProdutoSlug, ProdutoTitulo: l.ProdutoTitulo, ProdutoTipo: l.ProdutoTipo,
			Ilustracao: l.Ilustracao.String, LinhasPrevia: l.LinhasPrevia,
			AcabamentoSlug: l.AcabamentoSlug.String, AcabamentoNome: l.AcabamentoNome.String,
			OpcaoID: l.OpcaoID, OpcaoNome: l.OpcaoNome, OpcaoTipo: l.OpcaoTipo, OpcaoPrecoCentavos: l.OpcaoPrecoCentavos,
			Quantidade:    l.Quantidade,
			ProdutoExiste: !l.ProdutoExcluidoEm.Valid, ProdutoStatus: l.ProdutoStatus, ProdutoVisivel: l.ProdutoVisivel,
			ProdutoDisponibilidade: l.ProdutoDisponibilidade, OpcaoAtiva: l.OpcaoAtiva && !l.OpcaoExcluidaEm.Valid,
			ProdutoEhPorta: l.CategoriaSlug == domain.SlugCategoriaPorta,
		})
	}
	return porKit, nil
}

// ListarPaletasDosKits devolve os slugs das paletas de cada kit, antes do filtro.
func (r *CatalogoRepo) ListarPaletasDosKits(ctx context.Context, kitIDs []uuid.UUID) (map[uuid.UUID][]string, error) {
	linhas, err := r.q.ListarPaletasDosKits(ctx, kitIDs)
	if err != nil {
		return nil, fmt.Errorf("listar paletas dos kits: %w", traduzir(err))
	}
	porKit := make(map[uuid.UUID][]string, len(kitIDs))
	for _, l := range linhas {
		porKit[l.KitID] = append(porKit[l.KitID], l.Slug)
	}
	return porKit, nil
}

func acabamentoResumo(slug, nome string) *domain.AcabamentoResumo {
	if slug == "" {
		return nil
	}
	return &domain.AcabamentoResumo{Slug: slug, Nome: nome}
}
