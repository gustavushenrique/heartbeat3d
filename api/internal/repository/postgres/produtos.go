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

// ProdutosRepo grava o cadastro de produtos, kits e profissões do admin (módulo 5). As leituras
// trazem todos os status; as escritas acontecem sempre dentro da transação do serviço. As listas
// ligadas ao produto e ao kit (materiais, paletas, profissões, ficha técnica, itens) são trocadas
// inteiras; as opções são atualizadas pelo id, porque o carrinho e o kit apontam para elas.
type ProdutosRepo struct {
	q        *sqlc.Queries
	acesso   *AcessoRepo
	catalogo *CatalogoRepo
}

// NewProdutosRepo recebe o pool ou uma transação.
func NewProdutosRepo(db sqlc.DBTX) *ProdutosRepo {
	return &ProdutosRepo{q: sqlc.New(db), acesso: NewAcessoRepo(db), catalogo: NewCatalogoRepo(db)}
}

// RegistrarAuditoria grava o evento na mesma transação da escrita (RN-140).
func (r *ProdutosRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	return r.acesso.RegistrarAuditoria(ctx, e)
}

// inteiro grava zero como nulo: nos dados de produção, zero quer dizer "não informado".
func inteiro(valor int32) pgtype.Int4 {
	return pgtype.Int4{Int32: valor, Valid: valor != 0}
}

func instante(valor pgtype.Timestamptz) *time.Time {
	if !valor.Valid {
		return nil
	}
	t := valor.Time
	return &t
}

// ---------- Produtos: leitura ----------

// ListarProdutos devolve os produtos do filtro, com as opções, os materiais e as paletas, que a
// lista usa para o "a partir de" e para contar o que falta para publicar.
func (r *ProdutosRepo) ListarProdutos(ctx context.Context, f domain.FiltroDoAdmin) ([]domain.ProdutoDoAdmin, error) {
	params := sqlc.ListarProdutosDoAdminParams{
		Status: texto(f.Status), Tipo: texto(f.Tipo), Categoria: texto(f.Categoria),
		Disponibilidade: texto(f.Disponibilidade), Busca: texto(f.Busca), Profissao: texto(f.Profissao),
	}
	if f.Visivel != nil {
		params.Visivel = pgtype.Bool{Bool: *f.Visivel, Valid: true}
	}
	linhas, err := r.q.ListarProdutosDoAdmin(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("listar produtos do admin: %w", traduzir(err))
	}
	produtos := make([]domain.ProdutoDoAdmin, 0, len(linhas))
	ids := make([]uuid.UUID, 0, len(linhas))
	for _, l := range linhas {
		ids = append(ids, l.ID)
		produtos = append(produtos, domain.ProdutoDoAdmin{
			ID: l.ID, Status: l.Status, PublicadoEm: instante(l.PublicadoEm), AtualizadoEm: l.AtualizadoEm,
			DadosDoProduto: domain.DadosDoProduto{
				Slug: l.Slug, Titulo: l.Titulo, Tipo: l.Tipo, TipoRotulo: l.TipoRotulo, Ilustracao: l.Ilustracao.String,
				LinhasPrevia: l.LinhasPrevia, Descricao: l.Descricao.String,
				Categoria: l.CategoriaSlug, Subcategoria: l.SubcategoriaSlug.String,
				Acabamento: l.AcabamentoSlug.String, PaletaPadrao: l.PaletaPadraoSlug.String,
				Visivel: l.Visivel, Disponibilidade: l.Disponibilidade, PrevisaoTexto: l.PrevisaoTexto.String,
				DiasProducao: l.DiasProducao.Int32,
			},
		})
	}
	if len(ids) == 0 {
		return produtos, nil
	}
	opcoes, err := r.opcoes(ctx, ids)
	if err != nil {
		return nil, err
	}
	materiais, err := r.materiais(ctx, ids)
	if err != nil {
		return nil, err
	}
	paletas, err := r.catalogo.ListarPaletasDosProdutos(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range produtos {
		id := produtos[i].ID
		produtos[i].Opcoes = opcoes[id]
		produtos[i].Materiais = materiais[id]
		produtos[i].Paletas = paletas[id]
	}
	return produtos, nil
}

// ContarProdutosPorStatus conta os produtos de cada status, no catálogo inteiro.
func (r *ProdutosRepo) ContarProdutosPorStatus(ctx context.Context) (map[string]int, error) {
	linhas, err := r.q.ContarProdutosPorStatus(ctx)
	if err != nil {
		return nil, fmt.Errorf("contar produtos: %w", traduzir(err))
	}
	contagem := map[string]int{}
	for _, l := range linhas {
		contagem[l.Status] = int(l.Quantidade)
	}
	return contagem, nil
}

// BuscarProduto devolve o produto inteiro, como o editor abre, com os kits em que ele aparece.
func (r *ProdutosRepo) BuscarProduto(ctx context.Context, id uuid.UUID) (domain.ProdutoDoAdmin, error) {
	l, err := r.q.BuscarProdutoDoAdmin(ctx, id)
	if err != nil {
		return domain.ProdutoDoAdmin{}, naoEncontrado(err, "buscar produto")
	}
	p := domain.ProdutoDoAdmin{
		ID: l.ID, Status: l.Status, PublicadoEm: instante(l.PublicadoEm), AtualizadoEm: l.AtualizadoEm,
		DadosDoProduto: domain.DadosDoProduto{
			Slug: l.Slug, Titulo: l.Titulo, Tipo: l.Tipo, TipoRotulo: l.TipoRotulo, Ilustracao: l.Ilustracao.String,
			Categoria: l.CategoriaSlug, Subcategoria: l.SubcategoriaSlug.String, Descricao: l.Descricao.String,
			LinhasPrevia: l.LinhasPrevia, Acabamento: l.AcabamentoSlug.String, PaletaPadrao: l.PaletaPadraoSlug.String,
			Selo: l.Selo.String, Visivel: l.Visivel, Disponibilidade: l.Disponibilidade, PrevisaoTexto: l.PrevisaoTexto.String,
			DiasProducao: l.DiasProducao.Int32, Ordem: l.Ordem,
			Personalizacao: domain.Personalizacao{
				Ativa: l.PersonalizacaoAtiva, Obrigatoria: l.PersonalizacaoObrigatoria,
				Rotulo: l.PersonalizacaoRotulo.String, Exemplo: l.PersonalizacaoExemplo.String,
				Modelo: l.PersonalizacaoModelo.String, Padrao: l.PersonalizacaoPadrao.String,
				MaxCaracteres: l.PersonalizacaoMaxCaracteres.Int32,
			},
			Modelo3D: domain.Modelo3D{Origem: l.OrigemModelo3d.String, Licenca: l.LicencaModelo3d.String, URL: l.UrlModelo3d.String},
		},
	}
	ids := []uuid.UUID{id}
	opcoes, err := r.opcoes(ctx, ids)
	if err != nil {
		return p, err
	}
	materiais, err := r.materiais(ctx, ids)
	if err != nil {
		return p, err
	}
	paletas, err := r.catalogo.ListarPaletasDosProdutos(ctx, ids)
	if err != nil {
		return p, err
	}
	profissoes, err := r.q.ListarProfissoesDoAdminDosProdutos(ctx, ids)
	if err != nil {
		return p, fmt.Errorf("profissões do produto: %w", traduzir(err))
	}
	especificacoes, err := r.catalogo.ListarEspecificacoes(ctx, id)
	if err != nil {
		return p, err
	}
	kits, err := r.q.KitsQueUsamOProduto(ctx, id)
	if err != nil {
		return p, fmt.Errorf("kits do produto: %w", traduzir(err))
	}
	p.Opcoes = opcoes[id]
	p.Materiais = materiais[id]
	p.Paletas = paletas[id]
	p.Especificacoes = especificacoes
	for _, x := range profissoes {
		p.Profissoes = append(p.Profissoes, x.Slug)
	}
	for _, k := range kits {
		p.Kits = append(p.Kits, domain.KitQueUsa{ID: k.ID, Titulo: k.Titulo, Status: k.Status})
	}
	return p, nil
}

func (r *ProdutosRepo) opcoes(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]domain.OpcaoDoAdmin, error) {
	linhas, err := r.q.ListarOpcoesDoAdmin(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("listar opções do admin: %w", traduzir(err))
	}
	porProduto := make(map[uuid.UUID][]domain.OpcaoDoAdmin, len(ids))
	for _, l := range linhas {
		porProduto[l.ProdutoID] = append(porProduto[l.ProdutoID], domain.OpcaoDoAdmin{
			ID: l.ID, Tipo: l.Tipo, Nivel: l.Nivel.String, Nome: l.Nome, Descricao: l.Descricao.String,
			MedidaTexto: l.MedidaTexto.String, PrecoCentavos: l.PrecoCentavos,
			LarguraMm: l.LarguraMm.Int32, AlturaMm: l.AlturaMm.Int32, ProfundidadeMm: l.ProfundidadeMm.Int32, PesoG: l.PesoG.Int32,
			EmbalagemLarguraMm: l.EmbalagemLarguraMm.Int32, EmbalagemAlturaMm: l.EmbalagemAlturaMm.Int32,
			EmbalagemProfundidadeMm: l.EmbalagemProfundidadeMm.Int32, PesoEmbaladoG: l.PesoEmbaladoG.Int32,
			FilamentoG: l.FilamentoG.Int32, ImpressaoMin: l.ImpressaoMin.Int32, MaxCaracteres: l.MaxCaracteres.Int32,
			Recomendada: l.Recomendada, Ativa: l.Ativa,
		})
	}
	return porProduto, nil
}

func (r *ProdutosRepo) materiais(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]domain.MaterialDaEdicao, error) {
	doCatalogo, err := r.catalogo.ListarMateriaisDosProdutos(ctx, ids)
	if err != nil {
		return nil, err
	}
	porProduto := make(map[uuid.UUID][]domain.MaterialDaEdicao, len(doCatalogo))
	for id, lista := range doCatalogo {
		for _, m := range lista {
			porProduto[id] = append(porProduto[id], domain.MaterialDaEdicao{
				Material: m.Slug, Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos, Padrao: m.Padrao,
			})
		}
	}
	return porProduto, nil
}

// TravarProduto trava o produto até o fim da transação.
func (r *ProdutosRepo) TravarProduto(ctx context.Context, id uuid.UUID) error {
	if _, err := r.q.TravarProduto(ctx, id); err != nil {
		return naoEncontrado(err, "travar produto")
	}
	return nil
}

// SlugsDeProduto devolve os slugs de produto que começam com o prefixo, inclusive os excluídos.
func (r *ProdutosRepo) SlugsDeProduto(ctx context.Context, prefixo string) ([]string, error) {
	slugs, err := r.q.SlugsDeProduto(ctx, prefixo)
	if err != nil {
		return nil, fmt.Errorf("slugs de produto: %w", traduzir(err))
	}
	return slugs, nil
}

// ---------- Referências ----------

// CategoriaPorSlugs acha a categoria pela raiz e, quando informada, pela subcategoria.
func (r *ProdutosRepo) CategoriaPorSlugs(ctx context.Context, categoria, subcategoria string) (uuid.UUID, error) {
	id, err := r.q.CategoriaPorSlugs(ctx, sqlc.CategoriaPorSlugsParams{Categoria: categoria, Subcategoria: texto(subcategoria)})
	if err != nil {
		return uuid.Nil, naoEncontrado(err, "buscar categoria")
	}
	return id, nil
}

// AcabamentoPorSlug devolve o id do acabamento, disponível ou não: o produto já cadastrado
// continua com o acabamento que saiu do montador.
func (r *ProdutosRepo) AcabamentoPorSlug(ctx context.Context, slug string) (uuid.UUID, error) {
	l, err := r.q.AcabamentoPorSlug(ctx, slug)
	if err != nil {
		return uuid.Nil, naoEncontrado(err, "buscar acabamento")
	}
	return l.ID, nil
}

// PaletasPorSlug devolve o id de cada paleta pelo slug.
func (r *ProdutosRepo) PaletasPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error) {
	linhas, err := r.q.PaletasPorSlug(ctx, slugs)
	if err != nil {
		return nil, fmt.Errorf("buscar paletas: %w", traduzir(err))
	}
	ids := make(map[string]uuid.UUID, len(linhas))
	for _, l := range linhas {
		ids[l.Slug] = l.ID
	}
	return ids, nil
}

// ProfissoesPorSlug devolve o id de cada profissão pelo slug.
func (r *ProdutosRepo) ProfissoesPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error) {
	linhas, err := r.q.ProfissoesPorSlug(ctx, slugs)
	if err != nil {
		return nil, fmt.Errorf("buscar profissões: %w", traduzir(err))
	}
	ids := make(map[string]uuid.UUID, len(linhas))
	for _, l := range linhas {
		ids[l.Slug] = l.ID
	}
	return ids, nil
}

// MateriaisPorSlug devolve o id de cada material ativo pelo slug.
func (r *ProdutosRepo) MateriaisPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error) {
	linhas, err := r.q.MateriaisPorSlug(ctx, slugs)
	if err != nil {
		return nil, fmt.Errorf("buscar materiais: %w", traduzir(err))
	}
	ids := make(map[string]uuid.UUID, len(linhas))
	for _, l := range linhas {
		ids[l.Slug] = l.ID
	}
	return ids, nil
}

// ListarPaletas devolve as paletas do cadastro, com as cores pelos slugs.
func (r *ProdutosRepo) ListarPaletas(ctx context.Context) ([]domain.Paleta, error) {
	return r.catalogo.ListarPaletas(ctx)
}

// ---------- Produtos: escrita ----------

// CriarProduto grava o rascunho com o mínimo: título, tipo e categoria (RN-030).
func (r *ProdutosRepo) CriarProduto(ctx context.Context, id uuid.UUID, slug, titulo, tipoRotulo, tipo string, categoria uuid.UUID) error {
	err := r.q.CriarProduto(ctx, sqlc.CriarProdutoParams{ID: id, Slug: slug, Titulo: titulo, TipoRotulo: tipoRotulo, Tipo: tipo, CategoriaID: categoria})
	if err != nil {
		return fmt.Errorf("criar produto: %w", traduzir(err))
	}
	return nil
}

// AtualizarProduto grava os campos do produto, menos status e publicação.
func (r *ProdutosRepo) AtualizarProduto(ctx context.Context, id uuid.UUID, d domain.DadosDoProduto, ids domain.IDsDoProduto) error {
	p := d.Personalizacao
	err := r.q.AtualizarProduto(ctx, sqlc.AtualizarProdutoParams{
		ID: id, Slug: d.Slug, Titulo: d.Titulo, TipoRotulo: d.TipoRotulo, Tipo: d.Tipo,
		Ilustracao: texto(d.Ilustracao), CategoriaID: ids.Categoria, Descricao: texto(d.Descricao),
		LinhasPrevia: d.LinhasPrevia, AcabamentoID: ids.Acabamento, PaletaPadraoID: ids.PaletaPadrao,
		Selo: texto(d.Selo), Visivel: d.Visivel, Disponibilidade: d.Disponibilidade, PrevisaoTexto: texto(d.PrevisaoTexto),
		DiasProducao: inteiro(d.DiasProducao), Ordem: d.Ordem,
		PersonalizacaoAtiva: p.Ativa, PersonalizacaoObrigatoria: p.Obrigatoria,
		PersonalizacaoRotulo: texto(p.Rotulo), PersonalizacaoExemplo: texto(p.Exemplo),
		PersonalizacaoModelo: texto(p.Modelo), PersonalizacaoPadrao: texto(p.Padrao),
		PersonalizacaoMaxCaracteres: inteiro(p.MaxCaracteres),
		OrigemModelo3d:              texto(d.Modelo3D.Origem), LicencaModelo3d: texto(d.Modelo3D.Licenca), UrlModelo3d: texto(d.Modelo3D.URL),
	})
	if err != nil {
		return fmt.Errorf("atualizar produto: %w", traduzir(err))
	}
	return nil
}

// OpcoesForaDaListaEmKits devolve as opções que a edição tirou e que estão em kit, como
// "opção (kit)", para a recusa dizer onde.
func (r *ProdutosRepo) OpcoesForaDaListaEmKits(ctx context.Context, produto uuid.UUID, mantidas []uuid.UUID) ([]string, error) {
	linhas, err := r.q.OpcoesForaDaListaEmKits(ctx, sqlc.OpcoesForaDaListaEmKitsParams{ProdutoID: produto, Mantidas: mantidas})
	if err != nil {
		return nil, fmt.Errorf("opções em kits: %w", traduzir(err))
	}
	saida := make([]string, 0, len(linhas))
	for _, l := range linhas {
		saida = append(saida, fmt.Sprintf("%s (%s)", l.OpcaoNome, l.KitTitulo))
	}
	return saida, nil
}

// SalvarOpcoes regrava as opções do produto: a que saiu da lista é excluída (logicamente), a que
// tem id é atualizada e a nova é criada, na ordem da lista. Os ids já foram conferidos pelo
// serviço contra as opções do próprio produto.
func (r *ProdutosRepo) SalvarOpcoes(ctx context.Context, produto uuid.UUID, opcoes []domain.OpcaoDoAdmin) error {
	mantidas := make([]uuid.UUID, 0, len(opcoes))
	for _, o := range opcoes {
		if o.ID != uuid.Nil {
			mantidas = append(mantidas, o.ID)
		}
	}
	// Primeiro o que sai e as recomendadas: os índices únicos de nível e de recomendada não
	// aceitam duas linhas iguais nem por um instante.
	if err := r.q.ExcluirOpcoesForaDaLista(ctx, sqlc.ExcluirOpcoesForaDaListaParams{ProdutoID: produto, Mantidas: mantidas}); err != nil {
		return fmt.Errorf("excluir opções: %w", traduzir(err))
	}
	if err := r.q.LimparRecomendadas(ctx, produto); err != nil {
		return fmt.Errorf("limpar recomendadas: %w", traduzir(err))
	}
	for i, o := range opcoes {
		if o.ID == uuid.Nil {
			if err := r.q.CriarOpcao(ctx, sqlc.CriarOpcaoParams{
				ID: domain.NovoID(), ProdutoID: produto, Tipo: o.Tipo, Nivel: texto(o.Nivel), Nome: o.Nome,
				Descricao: texto(o.Descricao), MedidaTexto: texto(o.MedidaTexto), PrecoCentavos: o.PrecoCentavos,
				LarguraMm: inteiro(o.LarguraMm), AlturaMm: inteiro(o.AlturaMm), ProfundidadeMm: inteiro(o.ProfundidadeMm), PesoG: inteiro(o.PesoG),
				EmbalagemLarguraMm: inteiro(o.EmbalagemLarguraMm), EmbalagemAlturaMm: inteiro(o.EmbalagemAlturaMm),
				EmbalagemProfundidadeMm: inteiro(o.EmbalagemProfundidadeMm), PesoEmbaladoG: inteiro(o.PesoEmbaladoG),
				FilamentoG: inteiro(o.FilamentoG), ImpressaoMin: inteiro(o.ImpressaoMin), MaxCaracteres: inteiro(o.MaxCaracteres),
				Recomendada: o.Recomendada, Ativa: o.Ativa, Ordem: int32(i),
			}); err != nil {
				return fmt.Errorf("criar opção: %w", traduzir(err))
			}
			continue
		}
		n, err := r.q.AtualizarOpcao(ctx, sqlc.AtualizarOpcaoParams{
			ID: o.ID, ProdutoID: produto, Tipo: o.Tipo, Nivel: texto(o.Nivel), Nome: o.Nome,
			Descricao: texto(o.Descricao), MedidaTexto: texto(o.MedidaTexto), PrecoCentavos: o.PrecoCentavos,
			LarguraMm: inteiro(o.LarguraMm), AlturaMm: inteiro(o.AlturaMm), ProfundidadeMm: inteiro(o.ProfundidadeMm), PesoG: inteiro(o.PesoG),
			EmbalagemLarguraMm: inteiro(o.EmbalagemLarguraMm), EmbalagemAlturaMm: inteiro(o.EmbalagemAlturaMm),
			EmbalagemProfundidadeMm: inteiro(o.EmbalagemProfundidadeMm), PesoEmbaladoG: inteiro(o.PesoEmbaladoG),
			FilamentoG: inteiro(o.FilamentoG), ImpressaoMin: inteiro(o.ImpressaoMin), MaxCaracteres: inteiro(o.MaxCaracteres),
			Recomendada: o.Recomendada, Ativa: o.Ativa, Ordem: int32(i),
		})
		if err := excluido(n, err, "atualizar opção"); err != nil {
			return err
		}
	}
	return nil
}

// TrocarListasDoProduto substitui materiais, paletas, profissões e ficha técnica.
func (r *ProdutosRepo) TrocarListasDoProduto(ctx context.Context, produto uuid.UUID, d domain.DadosDoProduto, ids domain.IDsDoProduto) error {
	if err := r.q.LimparMateriaisDoProduto(ctx, produto); err != nil {
		return fmt.Errorf("limpar materiais do produto: %w", traduzir(err))
	}
	for i, m := range d.Materiais {
		if err := r.q.InserirMaterialDoProduto(ctx, sqlc.InserirMaterialDoProdutoParams{
			ProdutoID: produto, MaterialID: ids.Materiais[m.Material], Rotulo: m.Rotulo, Dica: m.Dica,
			AcrescimoCentavos: m.AcrescimoCentavos, Padrao: m.Padrao, Ordem: int32(i),
		}); err != nil {
			return fmt.Errorf("gravar material do produto: %w", traduzir(err))
		}
	}
	if err := r.q.LimparPaletasDoProduto(ctx, produto); err != nil {
		return fmt.Errorf("limpar paletas do produto: %w", traduzir(err))
	}
	for i, p := range ids.Paletas {
		if err := r.q.InserirPaletaDoProduto(ctx, sqlc.InserirPaletaDoProdutoParams{ProdutoID: produto, PaletaID: p, Ordem: int32(i)}); err != nil {
			return fmt.Errorf("gravar paleta do produto: %w", traduzir(err))
		}
	}
	if err := r.q.LimparProfissoesDoProduto(ctx, produto); err != nil {
		return fmt.Errorf("limpar profissões do produto: %w", traduzir(err))
	}
	for _, p := range ids.Profissoes {
		if err := r.q.InserirProfissaoDoProduto(ctx, sqlc.InserirProfissaoDoProdutoParams{ProdutoID: produto, ProfissaoID: p}); err != nil {
			return fmt.Errorf("gravar profissão do produto: %w", traduzir(err))
		}
	}
	if err := r.q.LimparEspecificacoesDoProduto(ctx, produto); err != nil {
		return fmt.Errorf("limpar ficha técnica: %w", traduzir(err))
	}
	for i, e := range d.Especificacoes {
		if err := r.q.InserirEspecificacaoDoProduto(ctx, sqlc.InserirEspecificacaoDoProdutoParams{
			ID: domain.NovoID(), ProdutoID: produto, Rotulo: e.Rotulo, Valor: e.Valor, Ordem: int32(i),
		}); err != nil {
			return fmt.Errorf("gravar ficha técnica: %w", traduzir(err))
		}
	}
	return nil
}

// MudarStatusDoProduto grava o status; a primeira publicação grava a data (RN-034).
func (r *ProdutosRepo) MudarStatusDoProduto(ctx context.Context, id uuid.UUID, status string) error {
	if err := r.q.MudarStatusDoProduto(ctx, sqlc.MudarStatusDoProdutoParams{ID: id, Status: status}); err != nil {
		return fmt.Errorf("mudar status do produto: %w", traduzir(err))
	}
	return nil
}

// AtualizarVitrineDoProduto grava visível, disponibilidade e previsão (RN-031, RN-032).
func (r *ProdutosRepo) AtualizarVitrineDoProduto(ctx context.Context, id uuid.UUID, visivel bool, disponibilidade, previsao string) error {
	err := r.q.AtualizarVitrineDoProduto(ctx, sqlc.AtualizarVitrineDoProdutoParams{ID: id, Visivel: visivel, Disponibilidade: disponibilidade, PrevisaoTexto: texto(previsao)})
	if err != nil {
		return fmt.Errorf("atualizar vitrine do produto: %w", traduzir(err))
	}
	return nil
}

// ExcluirProduto faz a exclusão lógica (RN-039).
func (r *ProdutosRepo) ExcluirProduto(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirProduto(ctx, id)
	return excluido(n, err, "excluir produto")
}

// ---------- Kits ----------

// ListarKits devolve os kits (todos, ou só o do id), com as peças e as paletas pelos slugs. A
// soma avulsa, a economia e o motivo de estar fora da loja são calculados pelo serviço.
func (r *ProdutosRepo) ListarKits(ctx context.Context, id uuid.NullUUID) ([]domain.KitDoAdmin, error) {
	linhas, err := r.q.ListarKitsDoAdmin(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("listar kits do admin: %w", traduzir(err))
	}
	kits := make([]domain.KitDoAdmin, 0, len(linhas))
	ids := make([]uuid.UUID, 0, len(linhas))
	for _, l := range linhas {
		ids = append(ids, l.ID)
		kits = append(kits, domain.KitDoAdmin{
			ID: l.ID, Slug: l.Slug,
			DadosDoKit: domain.DadosDoKit{
				Titulo: l.Titulo, Chamada: l.Chamada, Descricao: l.Descricao, PrecoCentavos: l.PrecoCentavos,
				DiasProducao: l.DiasProducao, PaletaPadrao: l.PaletaPadraoSlug, Status: l.Status, Visivel: l.Visivel, Ordem: l.Ordem,
			},
		})
	}
	if len(ids) == 0 {
		return kits, nil
	}
	itens, err := r.q.ListarItensDosKitsDoAdmin(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("itens dos kits: %w", traduzir(err))
	}
	porKit := map[uuid.UUID][]domain.ItemDoKitDoAdmin{}
	for _, l := range itens {
		porKit[l.KitID] = append(porKit[l.KitID], domain.ItemDoKitDoAdmin{
			TipoRotulo: l.ProdutoTipoRotulo, PrevisaoTexto: l.ProdutoPrevisaoTexto.String, DiasProducao: l.ProdutoDiasProducao.Int32,
			ItemDoKit: domain.ItemDoKit{
				ProdutoID: l.ProdutoID, ProdutoSlug: l.ProdutoSlug, ProdutoTitulo: l.ProdutoTitulo, ProdutoTipo: l.ProdutoTipo,
				Ilustracao: l.Ilustracao.String, LinhasPrevia: l.LinhasPrevia,
				AcabamentoSlug: l.AcabamentoSlug.String, AcabamentoNome: l.AcabamentoNome.String,
				OpcaoID: l.OpcaoID, OpcaoNome: l.OpcaoNome, OpcaoTipo: l.OpcaoTipo, OpcaoPrecoCentavos: l.OpcaoPrecoCentavos,
				Quantidade:    l.Quantidade,
				ProdutoExiste: !l.ProdutoExcluidoEm.Valid, ProdutoStatus: l.ProdutoStatus, ProdutoVisivel: l.ProdutoVisivel,
				ProdutoDisponibilidade: l.ProdutoDisponibilidade, OpcaoAtiva: l.OpcaoAtiva && !l.OpcaoExcluidaEm.Valid,
				ProdutoEhPorta: l.CategoriaSlug == domain.SlugCategoriaPorta,
			},
		})
	}
	paletas, err := r.catalogo.ListarPaletasDosKits(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range kits {
		kits[i].ItensDoAdmin = porKit[kits[i].ID]
		kits[i].Paletas = paletas[kits[i].ID]
	}
	return kits, nil
}

// PaletasEMateriaisDosProdutos devolve, por produto, as paletas oferecidas e os materiais, que o
// serviço usa para as paletas que cada peça aceita e para o preço avulso dela.
func (r *ProdutosRepo) PaletasEMateriaisDosProdutos(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]string, map[uuid.UUID][]domain.MaterialDoProduto, error) {
	paletas, err := r.catalogo.ListarPaletasDosProdutos(ctx, ids)
	if err != nil {
		return nil, nil, err
	}
	materiais, err := r.catalogo.ListarMateriaisDosProdutos(ctx, ids)
	if err != nil {
		return nil, nil, err
	}
	return paletas, materiais, nil
}

// TravarKit trava o kit até o fim da transação.
func (r *ProdutosRepo) TravarKit(ctx context.Context, id uuid.UUID) error {
	if _, err := r.q.TravarKit(ctx, id); err != nil {
		return naoEncontrado(err, "travar kit")
	}
	return nil
}

// OpcoesExistentes devolve, dos ids pedidos, os de opções que ainda existem.
func (r *ProdutosRepo) OpcoesExistentes(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	linhas, err := r.q.OpcoesExistentes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("opções existentes: %w", traduzir(err))
	}
	existem := make(map[uuid.UUID]bool, len(linhas))
	for _, id := range linhas {
		existem[id] = true
	}
	return existem, nil
}

// SlugsDeKit devolve os slugs de kit que começam com o prefixo, inclusive os excluídos.
func (r *ProdutosRepo) SlugsDeKit(ctx context.Context, prefixo string) ([]string, error) {
	slugs, err := r.q.SlugsDeKit(ctx, prefixo)
	if err != nil {
		return nil, fmt.Errorf("slugs de kit: %w", traduzir(err))
	}
	return slugs, nil
}

// CriarKit grava o kit novo, sem itens e paletas.
func (r *ProdutosRepo) CriarKit(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoKit, paletaPadrao uuid.UUID) error {
	err := r.q.CriarKit(ctx, sqlc.CriarKitParams{
		ID: id, Slug: slug, Titulo: d.Titulo, Chamada: d.Chamada, Descricao: d.Descricao, PrecoCentavos: d.PrecoCentavos,
		PaletaPadraoID: paletaPadrao, DiasProducao: d.DiasProducao, Status: d.Status, Visivel: d.Visivel, Ordem: d.Ordem,
	})
	if err != nil {
		return fmt.Errorf("criar kit: %w", traduzir(err))
	}
	return nil
}

// AtualizarKit grava tudo, menos o slug (RN-048).
func (r *ProdutosRepo) AtualizarKit(ctx context.Context, id uuid.UUID, d domain.DadosDoKit, paletaPadrao uuid.UUID) error {
	err := r.q.AtualizarKit(ctx, sqlc.AtualizarKitParams{
		ID: id, Titulo: d.Titulo, Chamada: d.Chamada, Descricao: d.Descricao, PrecoCentavos: d.PrecoCentavos,
		PaletaPadraoID: paletaPadrao, DiasProducao: d.DiasProducao, Status: d.Status, Visivel: d.Visivel, Ordem: d.Ordem,
	})
	if err != nil {
		return fmt.Errorf("atualizar kit: %w", traduzir(err))
	}
	return nil
}

// TrocarListasDoKit substitui as peças e as paletas do kit.
func (r *ProdutosRepo) TrocarListasDoKit(ctx context.Context, kit uuid.UUID, itens []domain.ItemDaEdicaoDoKit, paletas []uuid.UUID) error {
	if err := r.q.LimparItensDoKit(ctx, kit); err != nil {
		return fmt.Errorf("limpar itens do kit: %w", traduzir(err))
	}
	for i, item := range itens {
		if err := r.q.InserirItemDoKit(ctx, sqlc.InserirItemDoKitParams{KitID: kit, ProdutoOpcaoID: item.OpcaoID, Quantidade: item.Quantidade, Ordem: int32(i)}); err != nil {
			return fmt.Errorf("gravar item do kit: %w", traduzir(err))
		}
	}
	if err := r.q.LimparPaletasDoKit(ctx, kit); err != nil {
		return fmt.Errorf("limpar paletas do kit: %w", traduzir(err))
	}
	for i, p := range paletas {
		if err := r.q.InserirPaletaDoKit(ctx, sqlc.InserirPaletaDoKitParams{KitID: kit, PaletaID: p, Ordem: int32(i)}); err != nil {
			return fmt.Errorf("gravar paleta do kit: %w", traduzir(err))
		}
	}
	return nil
}

// ExcluirKit faz a exclusão lógica.
func (r *ProdutosRepo) ExcluirKit(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirKit(ctx, id)
	return excluido(n, err, "excluir kit")
}

// ---------- Profissões ----------

// ListarProfissoes devolve as profissões (todas, ou só a do id), com a contagem de produtos.
func (r *ProdutosRepo) ListarProfissoes(ctx context.Context, id uuid.NullUUID) ([]domain.ProfissaoDoAdmin, error) {
	linhas, err := r.q.ListarProfissoesDoAdmin(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("listar profissões do admin: %w", traduzir(err))
	}
	profissoes := make([]domain.ProfissaoDoAdmin, 0, len(linhas))
	ids := make([]uuid.UUID, 0, len(linhas))
	posicao := map[uuid.UUID]int{}
	for i, l := range linhas {
		profissoes = append(profissoes, domain.ProfissaoDoAdmin{
			ID: l.ID, Slug: l.Slug, QuantidadeProdutos: int(l.QuantidadeProdutos),
			DadosDaProfissao: domain.DadosDaProfissao{Nome: l.Nome, Descricao: l.Descricao.String, Ordem: l.Ordem, Ativa: l.Ativa},
		})
		ids = append(ids, l.ID)
		posicao[l.ID] = i
	}
	// Os produtos de todas as profissões numa consulta só, e não uma por profissão.
	produtos, err := r.q.ProdutosDasProfissoes(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("produtos das profissões: %w", traduzir(err))
	}
	for _, p := range produtos {
		pr := &profissoes[posicao[p.ProfissaoID]]
		pr.ProdutosEmUso = append(pr.ProdutosEmUso, domain.ItemEmUso{ID: p.ID, Titulo: p.Titulo})
	}
	return profissoes, nil
}

// BuscarProfissao devolve a profissão pelo id.
func (r *ProdutosRepo) BuscarProfissao(ctx context.Context, id uuid.UUID) (domain.ProfissaoDoAdmin, error) {
	lista, err := r.ListarProfissoes(ctx, uuid.NullUUID{UUID: id, Valid: true})
	if err != nil {
		return domain.ProfissaoDoAdmin{}, err
	}
	if len(lista) == 0 {
		return domain.ProfissaoDoAdmin{}, fmt.Errorf("buscar profissão: %w", domain.ErrRegistroNaoEncontrado)
	}
	return lista[0], nil
}

// TravarProfissao trava a profissão até o fim da transação.
func (r *ProdutosRepo) TravarProfissao(ctx context.Context, id uuid.UUID) error {
	if _, err := r.q.TravarProfissao(ctx, id); err != nil {
		return naoEncontrado(err, "travar profissão")
	}
	return nil
}

// CriarProfissao grava a profissão nova.
func (r *ProdutosRepo) CriarProfissao(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDaProfissao) error {
	err := r.q.CriarProfissao(ctx, sqlc.CriarProfissaoParams{ID: id, Slug: slug, Nome: d.Nome, Descricao: texto(d.Descricao), Ordem: d.Ordem, Ativa: d.Ativa})
	if err != nil {
		return fmt.Errorf("criar profissão: %w", traduzir(err))
	}
	return nil
}

// AtualizarProfissao grava tudo, menos o slug (RN-048).
func (r *ProdutosRepo) AtualizarProfissao(ctx context.Context, id uuid.UUID, d domain.DadosDaProfissao) error {
	err := r.q.AtualizarProfissao(ctx, sqlc.AtualizarProfissaoParams{ID: id, Nome: d.Nome, Descricao: texto(d.Descricao), Ordem: d.Ordem, Ativa: d.Ativa})
	if err != nil {
		return fmt.Errorf("atualizar profissão: %w", traduzir(err))
	}
	return nil
}

// ExcluirProfissao faz a exclusão lógica.
func (r *ProdutosRepo) ExcluirProfissao(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirProfissao(ctx, id)
	return excluido(n, err, "excluir profissão")
}
