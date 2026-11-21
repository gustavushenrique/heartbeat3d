// Package catalogo monta a vitrine: categorias, produtos, paletas, cores, profissões, o
// montador e os kits (RN-030 a RN-038, RN-040, RN-050 a RN-054). Tudo aqui é leitura pública;
// o cadastro entra nos módulos 4 e 5.
package catalogo

import (
	"context"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.CatalogoRepo.
type Repositorio interface {
	ListarMateriais(ctx context.Context) ([]string, error)
	ListarCores(ctx context.Context) ([]domain.Cor, error)
	ListarPaletas(ctx context.Context) ([]domain.Paleta, error)
	ListarCategorias(ctx context.Context) ([]domain.Categoria, error)
	ListarProfissoes(ctx context.Context) ([]domain.Profissao, error)
	ListarProdutos(ctx context.Context, filtro domain.FiltroDaVitrine) ([]domain.ProdutoResumo, error)
	BuscarProduto(ctx context.Context, slug string) (domain.Produto, error)
	ListarOpcoes(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]domain.OpcaoDoProduto, error)
	ListarMateriaisDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]domain.MaterialDoProduto, error)
	ListarPaletasDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]string, error)
	ListarProfissoesDosProdutos(ctx context.Context, produtoIDs []uuid.UUID) (map[uuid.UUID][]string, error)
	ListarEspecificacoes(ctx context.Context, produtoID uuid.UUID) ([]domain.Especificacao, error)
	BuscarMontador(ctx context.Context) (domain.Montador, error)
	ListarKits(ctx context.Context, slug string) ([]domain.Kit, error)
	ListarItensDosKits(ctx context.Context, kitIDs []uuid.UUID) (map[uuid.UUID][]domain.ItemDoKit, error)
	ListarPaletasDosKits(ctx context.Context, kitIDs []uuid.UUID) (map[uuid.UUID][]string, error)
}

// CuponsEmDestaque são os cupons marcados para a página do produto (RN-065). Quem implementa é
// repository/postgres.CuponsRepo.
type CuponsEmDestaque interface {
	CuponsEmDestaque(ctx context.Context) ([]domain.Cupom, error)
}

// Servico é o módulo de catálogo. Só lê: não precisa de transação.
type Servico struct {
	repo   Repositorio
	cupons CuponsEmDestaque
	agora  func() time.Time
}

// New recebe o repositório e os cupons, sobre o pool.
func New(repo Repositorio, cupons CuponsEmDestaque) *Servico {
	return &Servico{repo: repo, cupons: cupons, agora: time.Now}
}

// Categorias devolve a árvore: raízes na ordem do menu, cada uma com as subcategorias. A
// contagem da raiz soma a das subcategorias, porque a página da categoria mostra as duas.
func (s *Servico) Categorias(ctx context.Context) ([]domain.Categoria, error) {
	todas, err := s.repo.ListarCategorias(ctx)
	if err != nil {
		return nil, err
	}
	raizes := make([]domain.Categoria, 0, len(todas))
	posicao := map[string]int{}
	for _, c := range todas {
		if c.PaiSlug == "" {
			c.Subcategorias = []domain.Categoria{}
			posicao[c.Slug] = len(raizes)
			raizes = append(raizes, c)
		}
	}
	for _, c := range todas {
		if i, temPai := posicao[c.PaiSlug]; temPai {
			raizes[i].Subcategorias = append(raizes[i].Subcategorias, c)
			raizes[i].QuantidadeProdutos += c.QuantidadeProdutos
		}
	}
	return raizes, nil
}

// Profissoes devolve as profissões com produto na vitrine.
func (s *Servico) Profissoes(ctx context.Context) ([]domain.Profissao, error) {
	return s.repo.ListarProfissoes(ctx)
}

// Cores devolve todas as cores. A indisponível vem marcada: ela some do que se oferece, mas o
// hex continua pintando os pedidos já feitos (RN-040).
func (s *Servico) Cores(ctx context.Context) ([]domain.Cor, error) {
	return s.repo.ListarCores(ctx)
}

// Paletas devolve as paletas com os materiais em que cada uma pode ser oferecida agora
// (RN-038).
func (s *Servico) Paletas(ctx context.Context) ([]domain.PaletaDaVitrine, error) {
	ref, err := s.referencias(ctx)
	if err != nil {
		return nil, err
	}
	saida := make([]domain.PaletaDaVitrine, 0, len(ref.paletasEmOrdem))
	for _, p := range ref.paletasEmOrdem {
		saida = append(saida, domain.PaletaDaVitrine{Paleta: p, DisponivelEm: p.DisponivelEm(ref.materiais, ref.cores)})
	}
	return saida, nil
}

// Produtos devolve os cards da vitrine, já com o filtro (RN-031: só ATIVO e visível).
func (s *Servico) Produtos(ctx context.Context, filtro domain.FiltroDaVitrine) ([]domain.ProdutoResumo, error) {
	produtos, err := s.repo.ListarProdutos(ctx, filtro)
	if err != nil {
		return nil, err
	}
	if len(produtos) == 0 {
		return produtos, nil
	}
	ref, err := s.referencias(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, 0, len(produtos))
	for _, p := range produtos {
		ids = append(ids, p.ID)
	}
	rel, err := s.relacionados(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range produtos {
		completarResumo(&produtos[i], rel, ref)
	}
	return produtos, nil
}

// Produto devolve o detalhe pelo slug. O oculto responde (RN-031, PN-020); rascunho e
// inativo são ErrProdutoNaoEncontrado (RN-030).
func (s *Servico) Produto(ctx context.Context, slug string) (domain.Produto, error) {
	produto, err := s.repo.BuscarProduto(ctx, slug)
	if err != nil {
		return domain.Produto{}, err
	}
	ref, err := s.referencias(ctx)
	if err != nil {
		return domain.Produto{}, err
	}
	rel, err := s.relacionados(ctx, []uuid.UUID{produto.ID})
	if err != nil {
		return domain.Produto{}, err
	}
	especificacoes, err := s.repo.ListarEspecificacoes(ctx, produto.ID)
	if err != nil {
		return domain.Produto{}, err
	}

	materiais := rel.materiais[produto.ID]
	produto.PaletasOferecidas = domain.PaletasOferecidas(rel.paletas[produto.ID], produto.EhPorta(), slugsDosMateriais(materiais), ref.paletas, ref.cores)
	completarResumo(&produto.ProdutoResumo, rel, ref)
	produto.Opcoes = vazioSeNulo(rel.opcoes[produto.ID])
	produto.Materiais = vazioSeNulo(materiais)
	produto.Especificacoes = especificacoes

	// RN-065: o destaque dos cupons por código que alcançam o produto e estão na validade.
	cupons, err := s.cupons.CuponsEmDestaque(ctx)
	if err != nil {
		return domain.Produto{}, err
	}
	categorias := []string{produto.Categoria}
	if produto.Subcategoria != "" {
		categorias = append(categorias, produto.Categoria+"/"+produto.Subcategoria)
	}
	hoje := domain.HojeNaLoja(s.agora())
	produto.CuponsDestaque = []domain.CupomEmDestaque{}
	for _, c := range cupons {
		if c.Vigente(hoje) && c.AlcancaProduto(produto.ID, categorias) {
			produto.CuponsDestaque = append(produto.CuponsDestaque, domain.CupomEmDestaque{Codigo: c.Codigo, Texto: c.TextoDestaque})
		}
	}
	return produto, nil
}

// Montador devolve o que o "Monte sua placa" oferece agora, com os padrões ajustados ao que
// está disponível.
func (s *Servico) Montador(ctx context.Context) (domain.Montador, error) {
	montador, err := s.repo.BuscarMontador(ctx)
	if err != nil {
		return domain.Montador{}, err
	}
	cores, err := s.repo.ListarCores(ctx)
	if err != nil {
		return domain.Montador{}, err
	}
	opcoes := domain.OpcoesDoMontador{Cores: cores}
	for _, f := range montador.Formatos {
		opcoes.Formatos = append(opcoes.Formatos, f.Slug)
	}
	for _, a := range montador.Acabamentos {
		opcoes.Acabamentos = append(opcoes.Acabamentos, a.Slug)
	}
	for _, m := range montador.Materiais {
		opcoes.Materiais = append(opcoes.Materiais, m.Slug)
	}
	for _, f := range montador.Frases {
		opcoes.Frases = append(opcoes.Frases, f.Slug)
	}
	montador.Padroes = domain.AjustarPadroes(montador.Padroes, opcoes)
	montador.Formatos = vazioSeNulo(montador.Formatos)
	montador.Acabamentos = vazioSeNulo(montador.Acabamentos)
	montador.Materiais = vazioSeNulo(montador.Materiais)
	montador.Frases = vazioSeNulo(montador.Frases)
	return montador, nil
}

// Kits devolve os kits à venda: ativos, visíveis e com todas as peças vendáveis (RN-051).
func (s *Servico) Kits(ctx context.Context) ([]domain.Kit, error) {
	kits, err := s.kits(ctx, "")
	if err != nil {
		return nil, err
	}
	visiveis := make([]domain.Kit, 0, len(kits))
	for _, k := range kits {
		if k.Visivel {
			visiveis = append(visiveis, k)
		}
	}
	return visiveis, nil
}

// Kit devolve o kit pelo slug. O oculto responde, como o produto; kit com peça fora de venda
// é ErrKitNaoEncontrado, porque não pode ir ao carrinho (RN-051).
func (s *Servico) Kit(ctx context.Context, slug string) (domain.Kit, error) {
	kits, err := s.kits(ctx, slug)
	if err != nil {
		return domain.Kit{}, err
	}
	if len(kits) == 0 {
		return domain.Kit{}, domain.ErrKitNaoEncontrado
	}
	return kits[0], nil
}

// KitsAVenda devolve todos os kits que podem ir ao carrinho, inclusive os ocultos, que vendem
// pelo link direto como o produto. É a leitura do carrinho, que acha o kit pelo id.
func (s *Servico) KitsAVenda(ctx context.Context) ([]domain.Kit, error) {
	return s.kits(ctx, "")
}

// kits lê os kits ativos (todos, ou o do slug) e devolve só os vendáveis, completos.
func (s *Servico) kits(ctx context.Context, slug string) ([]domain.Kit, error) {
	kits, err := s.repo.ListarKits(ctx, slug)
	if err != nil || len(kits) == 0 {
		return kits, err
	}
	ids := make([]uuid.UUID, 0, len(kits))
	for _, k := range kits {
		ids = append(ids, k.ID)
	}
	itensPorKit, err := s.repo.ListarItensDosKits(ctx, ids)
	if err != nil {
		return nil, err
	}
	paletasPorKit, err := s.repo.ListarPaletasDosKits(ctx, ids)
	if err != nil {
		return nil, err
	}

	var produtoIDs []uuid.UUID
	for _, itens := range itensPorKit {
		for _, i := range itens {
			produtoIDs = append(produtoIDs, i.ProdutoID)
		}
	}
	materiais, err := s.repo.ListarMateriaisDosProdutos(ctx, produtoIDs)
	if err != nil {
		return nil, err
	}
	ref, err := s.referencias(ctx)
	if err != nil {
		return nil, err
	}

	vendaveis := make([]domain.Kit, 0, len(kits))
	for _, k := range kits {
		itens := itensPorKit[k.ID]
		if !domain.KitVendavel(itens) {
			continue
		}
		for i := range itens {
			doProduto := materiais[itens[i].ProdutoID]
			itens[i].MenorAcrescimoCentavos = domain.MenorAcrescimo(doProduto)
			itens[i].MaterialPadrao = materialPadrao(doProduto)
		}
		k.Itens = itens
		k.PrecoAvulsoCentavos = domain.PrecoAvulsoDoKit(itens)
		k.EconomiaCentavos = domain.EconomiaDoKit(k.PrecoCentavos, k.PrecoAvulsoCentavos)
		k.Paletas = domain.PaletasDoKit(paletasPorKit[k.ID], itens, ref.paletas, ref.cores)
		k.PaletaPadrao = padraoOuPrimeira(k.PaletaPadrao, k.Paletas)
		vendaveis = append(vendaveis, k)
	}
	return vendaveis, nil
}

// referencias são as tabelas pequenas que quase toda leitura consulta: materiais, cores e
// paletas.
type referencias struct {
	materiais      []string
	cores          map[string]domain.Cor
	paletas        map[string]domain.Paleta
	paletasEmOrdem []domain.Paleta
}

func (s *Servico) referencias(ctx context.Context) (referencias, error) {
	materiais, err := s.repo.ListarMateriais(ctx)
	if err != nil {
		return referencias{}, err
	}
	cores, err := s.repo.ListarCores(ctx)
	if err != nil {
		return referencias{}, err
	}
	paletas, err := s.repo.ListarPaletas(ctx)
	if err != nil {
		return referencias{}, err
	}
	ref := referencias{materiais: materiais, cores: map[string]domain.Cor{}, paletas: map[string]domain.Paleta{}, paletasEmOrdem: paletas}
	for _, c := range cores {
		ref.cores[c.Slug] = c
	}
	for _, p := range paletas {
		ref.paletas[p.Slug] = p
	}
	return ref, nil
}

// relacionados são as listas ligadas aos produtos, lidas uma vez para todos.
type relacionados struct {
	opcoes     map[uuid.UUID][]domain.OpcaoDoProduto
	materiais  map[uuid.UUID][]domain.MaterialDoProduto
	paletas    map[uuid.UUID][]string
	profissoes map[uuid.UUID][]string
}

func (s *Servico) relacionados(ctx context.Context, ids []uuid.UUID) (relacionados, error) {
	var rel relacionados
	var err error
	if rel.opcoes, err = s.repo.ListarOpcoes(ctx, ids); err != nil {
		return rel, err
	}
	if rel.materiais, err = s.repo.ListarMateriaisDosProdutos(ctx, ids); err != nil {
		return rel, err
	}
	if rel.paletas, err = s.repo.ListarPaletasDosProdutos(ctx, ids); err != nil {
		return rel, err
	}
	if rel.profissoes, err = s.repo.ListarProfissoesDosProdutos(ctx, ids); err != nil {
		return rel, err
	}
	return rel, nil
}

// completarResumo preenche o que o card calcula: o "a partir de" (RN-054), a quantidade de
// opções, as paletas que podem ser oferecidas em algum material do produto (RN-038) e a
// paleta padrão, trocada pela primeira oferecida quando a configurada saiu de oferta.
func completarResumo(p *domain.ProdutoResumo, rel relacionados, ref referencias) {
	opcoes := rel.opcoes[p.ID]
	materiais := rel.materiais[p.ID]
	p.PrecoAPartirDeCentavos = domain.PrecoAPartirDe(opcoes, materiais)
	p.QuantidadeOpcoes = len(opcoes)
	p.Profissoes = vazioSeNulo(rel.profissoes[p.ID])

	oferecidas := domain.PaletasOferecidas(rel.paletas[p.ID], p.EhPorta(), slugsDosMateriais(materiais), ref.paletas, ref.cores)
	p.Paletas = make([]string, 0, len(oferecidas))
	for _, o := range oferecidas {
		p.Paletas = append(p.Paletas, o.Slug)
	}
	p.PaletaPadrao = padraoOuPrimeira(p.PaletaPadrao, p.Paletas)
	p.LinhasPrevia = vazioSeNulo(p.LinhasPrevia)
}

func slugsDosMateriais(materiais []domain.MaterialDoProduto) []string {
	slugs := make([]string, 0, len(materiais))
	for _, m := range materiais {
		slugs = append(slugs, m.Slug)
	}
	return slugs
}

// materialPadrao é o material marcado como padrão; sem marca, o primeiro da lista.
func materialPadrao(materiais []domain.MaterialDoProduto) string {
	for _, m := range materiais {
		if m.Padrao {
			return m.Slug
		}
	}
	if len(materiais) > 0 {
		return materiais[0].Slug
	}
	return ""
}

func padraoOuPrimeira(padrao string, oferecidas []string) string {
	if slices.Contains(oferecidas, padrao) || len(oferecidas) == 0 {
		return padrao
	}
	return oferecidas[0]
}

// vazioSeNulo troca a fatia nula por vazia: no JSON, lista sem itens sai [] e não null.
func vazioSeNulo[T any](lista []T) []T {
	if lista == nil {
		return []T{}
	}
	return lista
}
