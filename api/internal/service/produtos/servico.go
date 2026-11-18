// Package produtos é o cadastro do admin de produtos, kits e profissões (módulo 5): RN-030 a
// RN-039 e RN-050 a RN-053. Toda escrita grava o evento de auditoria na mesma transação (RN-140),
// só com o que mudou (RN-141).
package produtos

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.ProdutosRepo, sobre o pool ou sobre uma transação.
type Repositorio interface {
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error

	ListarProdutos(ctx context.Context, f domain.FiltroDoAdmin) ([]domain.ProdutoDoAdmin, error)
	ContarProdutosPorStatus(ctx context.Context) (map[string]int, error)
	BuscarProduto(ctx context.Context, id uuid.UUID) (domain.ProdutoDoAdmin, error)
	TravarProduto(ctx context.Context, id uuid.UUID) error
	SlugsDeProduto(ctx context.Context, prefixo string) ([]string, error)

	CategoriaPorSlugs(ctx context.Context, categoria, subcategoria string) (uuid.UUID, error)
	AcabamentoPorSlug(ctx context.Context, slug string) (uuid.UUID, error)
	PaletasPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error)
	ProfissoesPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error)
	MateriaisPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error)
	ListarPaletas(ctx context.Context) ([]domain.Paleta, error)

	CriarProduto(ctx context.Context, id uuid.UUID, slug, titulo, tipoRotulo, tipo string, categoria uuid.UUID) error
	AtualizarProduto(ctx context.Context, id uuid.UUID, d domain.DadosDoProduto, ids domain.IDsDoProduto) error
	OpcoesForaDaListaEmKits(ctx context.Context, produto uuid.UUID, mantidas []uuid.UUID) ([]string, error)
	SalvarOpcoes(ctx context.Context, produto uuid.UUID, opcoes []domain.OpcaoDoAdmin) error
	TrocarListasDoProduto(ctx context.Context, produto uuid.UUID, d domain.DadosDoProduto, ids domain.IDsDoProduto) error
	MudarStatusDoProduto(ctx context.Context, id uuid.UUID, status string) error
	AtualizarVitrineDoProduto(ctx context.Context, id uuid.UUID, visivel bool, disponibilidade, previsao string) error
	ExcluirProduto(ctx context.Context, id uuid.UUID) error

	ListarKits(ctx context.Context, id uuid.NullUUID) ([]domain.KitDoAdmin, error)
	PaletasEMateriaisDosProdutos(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID][]string, map[uuid.UUID][]domain.MaterialDoProduto, error)
	TravarKit(ctx context.Context, id uuid.UUID) error
	OpcoesExistentes(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]bool, error)
	SlugsDeKit(ctx context.Context, prefixo string) ([]string, error)
	CriarKit(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoKit, paletaPadrao uuid.UUID) error
	AtualizarKit(ctx context.Context, id uuid.UUID, d domain.DadosDoKit, paletaPadrao uuid.UUID) error
	TrocarListasDoKit(ctx context.Context, kit uuid.UUID, itens []domain.ItemDaEdicaoDoKit, paletas []uuid.UUID) error
	ExcluirKit(ctx context.Context, id uuid.UUID) error

	ListarProfissoes(ctx context.Context, id uuid.NullUUID) ([]domain.ProfissaoDoAdmin, error)
	BuscarProfissao(ctx context.Context, id uuid.UUID) (domain.ProfissaoDoAdmin, error)
	TravarProfissao(ctx context.Context, id uuid.UUID) error
	CriarProfissao(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDaProfissao) error
	AtualizarProfissao(ctx context.Context, id uuid.UUID, d domain.DadosDaProfissao) error
	ExcluirProfissao(ctx context.Context, id uuid.UUID) error
}

// Transacao roda a operação com um Repositorio preso a uma transação.
type Transacao func(ctx context.Context, operacao func(Repositorio) error) error

// Servico é o cadastro de produtos, kits e profissões.
type Servico struct {
	transacao Transacao
	leitura   Repositorio
}

// New recebe a transação e o repositório de leitura, sobre o pool.
func New(transacao Transacao, leitura Repositorio) *Servico {
	return &Servico{transacao: transacao, leitura: leitura}
}

// Nomes das entidades na trilha de auditoria: os das tabelas.
const (
	entidadeProduto   = "produto"
	entidadeKit       = "kit"
	entidadeProfissao = "profissao"
)

// Rótulo do tipo com que o produto nasce, editável no editor: aparece em caixa alta no card.
var rotuloDoTipo = map[string]string{
	domain.TipoPlaca:     "Placa",
	domain.TipoChaveiro:  "Chaveiro",
	domain.TipoAcessorio: "Acessório",
}

// ---------- Lista ----------

// ListaDeProdutos é a lista do admin com a contagem de cada status no catálogo inteiro.
type ListaDeProdutos struct {
	Itens     []domain.ProdutoDoAdmin
	PorStatus map[string]int
}

// Produtos devolve os produtos do filtro, em qualquer status.
func (s *Servico) Produtos(ctx context.Context, f domain.FiltroDoAdmin) (ListaDeProdutos, error) {
	if f.Busca != "" {
		if n := domain.TamanhoDaBusca(f.Busca); n < domain.BuscaMinCaracteres || n > domain.BuscaMaxCaracteres {
			return ListaDeProdutos{}, &domain.ErroDeValidacao{Campos: map[string]string{"busca": fmt.Sprintf("Digite de %d a %d caracteres", domain.BuscaMinCaracteres, domain.BuscaMaxCaracteres)}}
		}
		f.Busca = domain.NormalizarBusca(f.Busca)
	}
	itens, err := s.leitura.ListarProdutos(ctx, f)
	if err != nil {
		return ListaDeProdutos{}, err
	}
	porStatus, err := s.leitura.ContarProdutosPorStatus(ctx)
	if err != nil {
		return ListaDeProdutos{}, err
	}
	return ListaDeProdutos{Itens: itens, PorStatus: porStatus}, nil
}

// Produto devolve o produto inteiro, como o editor abre.
func (s *Servico) Produto(ctx context.Context, id uuid.UUID) (domain.ProdutoDoAdmin, error) {
	p, err := s.leitura.BuscarProduto(ctx, id)
	if err != nil {
		return p, err
	}
	return completarProduto(p), nil
}

// completarProduto preenche o que é calculado na leitura.
func completarProduto(p domain.ProdutoDoAdmin) domain.ProdutoDoAdmin {
	// TODO(decisão): RN-039 só deixa excluir o produto que nunca foi vendido. Os pedidos chegam ao
	// banco no módulo 7; até lá nenhum produto foi vendido, e a conferência entra junto com eles.
	p.PodeExcluir = true
	return p
}

// ---------- Criação ----------

// NovoProduto é o mínimo para nascer o rascunho (RN-030).
type NovoProduto struct {
	Titulo       string
	Tipo         string
	Categoria    string
	Subcategoria string
}

// CriarProduto cadastra o rascunho, com o slug tirado do título (-2, -3 se já existir) e o
// rótulo do tipo padrão, que o editor muda.
func (s *Servico) CriarProduto(ctx context.Context, autor domain.AutorDaEscrita, n NovoProduto) (domain.ProdutoDoAdmin, error) {
	n.Titulo = strings.TrimSpace(n.Titulo)
	campos := map[string]string{}
	if n.Titulo == "" {
		campos["titulo"] = "Campo obrigatório"
	} else if len([]rune(n.Titulo)) > 120 {
		campos["titulo"] = "No máximo 120 caracteres"
	}
	if _, conhecido := rotuloDoTipo[n.Tipo]; !conhecido {
		campos["tipo"] = "Escolha placa, chaveiro ou acessório"
	}
	if n.Categoria == "" {
		campos["categoria"] = "Escolha a categoria"
	}
	base := domain.GerarSlug(n.Titulo)
	if n.Titulo != "" && base == "" {
		campos["titulo"] = "Use letras ou números no título"
	}
	if len(campos) > 0 {
		return domain.ProdutoDoAdmin{}, &domain.ErroDeValidacao{Campos: campos}
	}

	id := domain.NovoID()
	var criado domain.ProdutoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		categoria, err := r.CategoriaPorSlugs(ctx, n.Categoria, n.Subcategoria)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return &domain.ErroDeValidacao{Campos: map[string]string{"categoria": "Categoria desconhecida"}}
		} else if err != nil {
			return err
		}
		usados, err := r.SlugsDeProduto(ctx, base)
		if err != nil {
			return err
		}
		slug := domain.SlugLivre(base, usados)
		if err := r.CriarProduto(ctx, id, slug, n.Titulo, rotuloDoTipo[n.Tipo], n.Tipo, categoria); err != nil {
			return err
		}
		if criado, err = r.BuscarProduto(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProduto, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDoProduto(criado))))
	})
	return completarProduto(criado), err
}

// ---------- Edição ----------

// AtualizarProduto grava o produto inteiro: dados, opções, materiais, paletas, profissões e ficha
// técnica. O slug só muda enquanto o produto nunca foi publicado (RN-034). Produto já publicado
// continua precisando de tudo o que RN-033 exige: a edição não esvazia o que está à venda.
func (s *Servico) AtualizarProduto(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoProduto) (domain.ProdutoDoAdmin, error) {
	d = domain.NormalizarProduto(d)
	if err := domain.ValidarProduto(d); err != nil {
		return domain.ProdutoDoAdmin{}, err
	}
	var depois domain.ProdutoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProduto(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarProduto(ctx, id)
		if err != nil {
			return err
		}
		if err := conferirSlug(ctx, r, antes, d.Slug); err != nil {
			return err
		}
		if err := conferirOpcoes(ctx, r, antes, d.Opcoes); err != nil {
			return err
		}
		ids, err := resolver(ctx, r, d)
		if err != nil {
			return err
		}
		if antes.Status != domain.StatusRascunho {
			if falta := domain.PendenciasParaPublicar(d); len(falta) > 0 {
				return &domain.ErroProdutoIncompleto{Campos: falta}
			}
		}
		if err := gravar(ctx, r, id, d, ids); err != nil {
			return err
		}
		if depois, err = r.BuscarProduto(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeProduto, id, mapaDoProduto(antes), mapaDoProduto(depois))
	})
	return completarProduto(depois), err
}

func gravar(ctx context.Context, r Repositorio, id uuid.UUID, d domain.DadosDoProduto, ids domain.IDsDoProduto) error {
	if err := r.AtualizarProduto(ctx, id, d, ids); err != nil {
		return err
	}
	if err := r.SalvarOpcoes(ctx, id, d.Opcoes); err != nil {
		return err
	}
	return r.TrocarListasDoProduto(ctx, id, d, ids)
}

// conferirSlug aplica RN-034: depois de publicado o slug não muda, e o novo não pode ser de outro
// produto, nem de um excluído (o link pode estar compartilhado).
func conferirSlug(ctx context.Context, r Repositorio, antes domain.ProdutoDoAdmin, slug string) error {
	if slug == antes.Slug {
		return nil
	}
	if antes.SlugTravado() {
		return &domain.ErroDeValidacao{Campos: map[string]string{"slug": "Travado depois da publicação: o link já pode ter sido compartilhado. Para outro endereço, duplique o produto."}}
	}
	usados, err := r.SlugsDeProduto(ctx, slug)
	if err != nil {
		return err
	}
	if slices.Contains(usados, slug) {
		return &domain.ErroDeValidacao{Campos: map[string]string{"slug": "Outro produto já usa este endereço"}}
	}
	return nil
}

// conferirOpcoes confere que toda opção com id é deste produto, e que a opção tirada da lista não
// está em kit nenhum: o kit perderia a peça. Para tirar da página, desative a opção.
func conferirOpcoes(ctx context.Context, r Repositorio, antes domain.ProdutoDoAdmin, opcoes []domain.OpcaoDoAdmin) error {
	doProduto := make(map[uuid.UUID]bool, len(antes.Opcoes))
	for _, o := range antes.Opcoes {
		doProduto[o.ID] = true
	}
	campos := map[string]string{}
	mantidas := make([]uuid.UUID, 0, len(opcoes))
	for i, o := range opcoes {
		if o.ID == uuid.Nil {
			continue
		}
		if !doProduto[o.ID] {
			campos[fmt.Sprintf("opcoes[%d].id", i)] = "Opção desconhecida neste produto"
		}
		mantidas = append(mantidas, o.ID)
	}
	if len(campos) > 0 {
		return &domain.ErroDeValidacao{Campos: campos}
	}
	emKits, err := r.OpcoesForaDaListaEmKits(ctx, antes.ID, mantidas)
	if err != nil {
		return err
	}
	if len(emKits) > 0 {
		return &domain.ErroEmUso{Mensagem: fmt.Sprintf("Opção em kit não sai do produto: %s. Desative a opção ou troque o item do kit.", strings.Join(emKits, ", "))}
	}
	return nil
}

// resolver confere as referências do produto contra o cadastro e devolve os ids. Todos os campos
// errados voltam juntos.
func resolver(ctx context.Context, r Repositorio, d domain.DadosDoProduto) (domain.IDsDoProduto, error) {
	campos := map[string]string{}
	var ids domain.IDsDoProduto

	categoria, err := r.CategoriaPorSlugs(ctx, d.Categoria, d.Subcategoria)
	switch {
	case errors.Is(err, domain.ErrRegistroNaoEncontrado):
		campos["categoria"] = "Categoria desconhecida"
	case err != nil:
		return ids, err
	default:
		ids.Categoria = categoria
	}

	if d.Acabamento != "" {
		acabamento, err := r.AcabamentoPorSlug(ctx, d.Acabamento)
		switch {
		case errors.Is(err, domain.ErrRegistroNaoEncontrado):
			campos["acabamento"] = "Acabamento desconhecido"
		case err != nil:
			return ids, err
		default:
			ids.Acabamento = uuid.NullUUID{UUID: acabamento, Valid: true}
		}
	}

	paletas, err := r.PaletasPorSlug(ctx, d.Paletas)
	if err != nil {
		return ids, err
	}
	for i, slug := range d.Paletas {
		if id, existe := paletas[slug]; existe {
			ids.Paletas = append(ids.Paletas, id)
		} else {
			campos[fmt.Sprintf("paletas[%d]", i)] = "Paleta desconhecida"
		}
	}
	if d.PaletaPadrao != "" {
		if id, existe := paletas[d.PaletaPadrao]; existe {
			ids.PaletaPadrao = uuid.NullUUID{UUID: id, Valid: true}
		}
	}

	profissoes, err := r.ProfissoesPorSlug(ctx, d.Profissoes)
	if err != nil {
		return ids, err
	}
	for i, slug := range d.Profissoes {
		if id, existe := profissoes[slug]; existe {
			ids.Profissoes = append(ids.Profissoes, id)
		} else {
			campos[fmt.Sprintf("profissoes[%d]", i)] = "Profissão desconhecida"
		}
	}

	slugs := make([]string, 0, len(d.Materiais))
	for _, m := range d.Materiais {
		slugs = append(slugs, m.Material)
	}
	if ids.Materiais, err = r.MateriaisPorSlug(ctx, slugs); err != nil {
		return ids, err
	}
	for i, m := range d.Materiais {
		if _, existe := ids.Materiais[m.Material]; !existe {
			campos[fmt.Sprintf("materiais[%d].material", i)] = "Material desconhecido"
		}
	}

	if len(campos) > 0 {
		return ids, &domain.ErroDeValidacao{Campos: campos}
	}
	return ids, nil
}

// ---------- Estado ----------

// Publicar leva o rascunho ou o inativo à loja (RN-030), se tiver tudo o que RN-033 exige. A
// primeira publicação trava o slug (RN-034). Publicar o que já está ativo não muda nada.
func (s *Servico) Publicar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error) {
	return s.mudarStatus(ctx, autor, id, domain.StatusAtivo, func(p domain.ProdutoDoAdmin) error {
		if falta := domain.PendenciasParaPublicar(p.DadosDoProduto); len(falta) > 0 {
			return &domain.ErroProdutoIncompleto{Campos: falta}
		}
		return nil
	})
}

// Inativar tira o produto da loja sem apagar nada (RN-030): pedidos antigos continuam com a cópia
// do que foi vendido (RN-075), e os kits que o usam saem da vitrine (RN-051).
func (s *Servico) Inativar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error) {
	return s.mudarStatus(ctx, autor, id, domain.StatusInativo, func(p domain.ProdutoDoAdmin) error {
		if p.Status == domain.StatusRascunho {
			return &domain.ErroDeValidacao{Campos: map[string]string{"status": "O rascunho ainda não está na loja: publique ou exclua"}}
		}
		return nil
	})
}

func (s *Servico) mudarStatus(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, para string, conferir func(domain.ProdutoDoAdmin) error) (domain.ProdutoDoAdmin, error) {
	var depois domain.ProdutoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProduto(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarProduto(ctx, id)
		if err != nil {
			return err
		}
		if antes.Status == para {
			depois = antes
			return nil
		}
		if err := conferir(antes); err != nil {
			return err
		}
		if err := r.MudarStatusDoProduto(ctx, id, para); err != nil {
			return err
		}
		if depois, err = r.BuscarProduto(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProduto, id, domain.AuditoriaStatus,
			map[string]domain.Alteracao{"status": {De: antes.Status, Para: para}}))
	})
	return completarProduto(depois), err
}

// AlteracaoDaVitrine são os atalhos da lista: mostrar ou ocultar, e marcar em breve ou
// disponível. Nil quer dizer "não muda".
type AlteracaoDaVitrine struct {
	Visivel         *bool
	Disponibilidade *string
	PrevisaoTexto   *string
}

// AtualizarVitrine muda só os eixos que não são o status (RN-031, RN-032).
func (s *Servico) AtualizarVitrine(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, a AlteracaoDaVitrine) (domain.ProdutoDoAdmin, error) {
	var depois domain.ProdutoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProduto(ctx, id); err != nil {
			return err
		}
		antes, err := r.BuscarProduto(ctx, id)
		if err != nil {
			return err
		}
		visivel, disponibilidade, previsao := antes.Visivel, antes.Disponibilidade, antes.PrevisaoTexto
		if a.Visivel != nil {
			visivel = *a.Visivel
		}
		if a.Disponibilidade != nil {
			disponibilidade = *a.Disponibilidade
		}
		if a.PrevisaoTexto != nil {
			previsao = strings.TrimSpace(*a.PrevisaoTexto)
		}
		campos := map[string]string{}
		switch disponibilidade {
		case domain.DisponibilidadeDisponivel:
			previsao = ""
		case domain.DisponibilidadeEmBreve:
			if n := len([]rune(previsao)); n == 0 || n > 40 {
				campos["previsao_texto"] = "Informe a previsão, até 40 caracteres (ex.: dezembro)"
			}
		default:
			campos["disponibilidade"] = "Escolha disponível ou em breve"
		}
		if len(campos) > 0 {
			return &domain.ErroDeValidacao{Campos: campos}
		}
		// TODO(decisão): RN-121 manda avisar a lista de espera quando o produto passa de em breve
		// a disponível. A lista é do módulo 12, e se o aviso é automático ou do admin é a PN-053.
		if err := r.AtualizarVitrineDoProduto(ctx, id, visivel, disponibilidade, previsao); err != nil {
			return err
		}
		if depois, err = r.BuscarProduto(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeProduto, id, mapaDoProduto(antes), mapaDoProduto(depois))
	})
	return completarProduto(depois), err
}

// Duplicar cria um rascunho igual ao produto, com " (cópia)" no título e slug novo: opções,
// materiais, paletas, profissões, ficha técnica e personalização vão juntos. Imagens não.
func (s *Servico) Duplicar(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) (domain.ProdutoDoAdmin, error) {
	novo := domain.NovoID()
	var copia domain.ProdutoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		original, err := r.BuscarProduto(ctx, id)
		if err != nil {
			return err
		}
		usados, err := r.SlugsDeProduto(ctx, original.Slug+"-copia")
		if err != nil {
			return err
		}
		d := original.DadosDoProduto
		d.Slug = domain.SlugDaCopia(original.Slug, usados)
		d.Titulo = domain.TituloDaCopia(original.Titulo)
		d.Opcoes = slices.Clone(d.Opcoes)
		for i := range d.Opcoes {
			d.Opcoes[i].ID = uuid.Nil
		}
		ids, err := resolver(ctx, r, d)
		if err != nil {
			return err
		}
		if err := r.CriarProduto(ctx, novo, d.Slug, d.Titulo, d.TipoRotulo, d.Tipo, ids.Categoria); err != nil {
			return err
		}
		if err := gravar(ctx, r, novo, d, ids); err != nil {
			return err
		}
		if copia, err = r.BuscarProduto(ctx, novo); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProduto, novo, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDoProduto(copia))))
	})
	return completarProduto(copia), err
}

// ExcluirProduto tira o produto do cadastro (exclusão lógica). Os kits que o usavam saem da loja
// até o item ser trocado (RN-051).
func (s *Servico) ExcluirProduto(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarProduto(ctx, id); err != nil {
			return err
		}
		produto, err := r.BuscarProduto(ctx, id)
		if err != nil {
			return err
		}
		if !completarProduto(produto).PodeExcluir {
			return &domain.ErroEmUso{Mensagem: "Este produto já foi vendido: inative em vez de excluir."}
		}
		if err := r.ExcluirProduto(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeProduto, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDoProduto(produto), nil)))
	})
}

// ---------- Auditoria ----------

// mapaDoProduto são os campos do produto como a trilha guarda (RN-141). As listas viram texto,
// para a diferença mostrar o antes e o depois de cada uma.
func mapaDoProduto(p domain.ProdutoDoAdmin) map[string]any {
	opcoes := make([]string, 0, len(p.Opcoes))
	for _, o := range p.Opcoes {
		opcoes = append(opcoes, fmt.Sprintf("%s:%s:%d:ativa=%t:recomendada=%t:emb=%dx%dx%d/%dg:prod=%dg/%dmin",
			o.Nome, o.Nivel, o.PrecoCentavos, o.Ativa, o.Recomendada,
			o.EmbalagemLarguraMm, o.EmbalagemAlturaMm, o.EmbalagemProfundidadeMm, o.PesoEmbaladoG, o.FilamentoG, o.ImpressaoMin))
	}
	materiais := make([]string, 0, len(p.Materiais))
	for _, m := range p.Materiais {
		materiais = append(materiais, fmt.Sprintf("%s:%d:padrao=%t:%s", m.Material, m.AcrescimoCentavos, m.Padrao, m.Rotulo))
	}
	especificacoes := make([]string, 0, len(p.Especificacoes))
	for _, e := range p.Especificacoes {
		especificacoes = append(especificacoes, e.Rotulo+": "+e.Valor)
	}
	return map[string]any{
		"slug": p.Slug, "titulo": p.Titulo, "tipo": p.Tipo, "tipo_rotulo": p.TipoRotulo, "ilustracao": p.Ilustracao,
		"categoria": strings.TrimSuffix(p.Categoria+"/"+p.Subcategoria, "/"), "descricao": p.Descricao,
		"linhas_previa": strings.Join(p.LinhasPrevia, " / "), "acabamento": p.Acabamento, "paleta_padrao": p.PaletaPadrao,
		"selo": p.Selo, "status": p.Status, "visivel": p.Visivel, "disponibilidade": p.Disponibilidade,
		"previsao_texto": p.PrevisaoTexto, "dias_producao": p.DiasProducao, "ordem": p.Ordem,
		"personalizacao": fmt.Sprintf("%+v", p.Personalizacao), "modelo_3d": fmt.Sprintf("%+v", p.Modelo3D),
		"opcoes": opcoes, "materiais": materiais, "paletas": strings.Join(p.Paletas, ","),
		"profissoes": strings.Join(p.Profissoes, ","), "especificacoes": especificacoes,
	}
}

// registrarSeMudou grava a alteração na trilha só com os campos que mudaram (RN-141). Salvar sem
// mudar nada não gera evento.
func registrarSeMudou(ctx context.Context, r Repositorio, autor domain.AutorDaEscrita, entidade string, id uuid.UUID, antes, depois map[string]any) error {
	mudou := domain.Diferencas(antes, depois)
	if len(mudou) == 0 {
		return nil
	}
	return r.RegistrarAuditoria(ctx, autor.Evento(entidade, id, domain.AuditoriaAlterar, mudou))
}
