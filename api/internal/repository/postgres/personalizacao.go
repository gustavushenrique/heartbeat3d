package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// PersonalizacaoRepo grava o cadastro de personalização do admin (módulo 4). As leituras do
// montador e das cores para a vitrine continuam no CatalogoRepo; aqui ficam as do admin, que
// incluem os indisponíveis, e as escritas, sempre dentro da transação do serviço.
type PersonalizacaoRepo struct {
	q        *sqlc.Queries
	acesso   *AcessoRepo
	catalogo *CatalogoRepo
}

// NewPersonalizacaoRepo recebe o pool ou uma transação.
func NewPersonalizacaoRepo(db sqlc.DBTX) *PersonalizacaoRepo {
	return &PersonalizacaoRepo{q: sqlc.New(db), acesso: NewAcessoRepo(db), catalogo: NewCatalogoRepo(db)}
}

// RegistrarAuditoria grava o evento na mesma transação da escrita (RN-140).
func (r *PersonalizacaoRepo) RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error {
	return r.acesso.RegistrarAuditoria(ctx, e)
}

// naoEncontrado troca o "nenhuma linha" pelo erro de domínio do registro.
func naoEncontrado(err error, operacao string) error {
	err = traduzir(err)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return fmt.Errorf("%s: %w", operacao, domain.ErrRegistroNaoEncontrado)
	}
	return fmt.Errorf("%s: %w", operacao, err)
}

// MateriaisPorSlug devolve o id de cada material ativo pelo slug.
func (r *PersonalizacaoRepo) MateriaisPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error) {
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

// ListarMateriais devolve os slugs dos materiais ativos.
func (r *PersonalizacaoRepo) ListarMateriais(ctx context.Context) ([]string, error) {
	return r.catalogo.ListarMateriais(ctx)
}

// ---------- Cores ----------

// ListarCores devolve todas as cores, disponíveis ou não, sem o uso.
func (r *PersonalizacaoRepo) ListarCores(ctx context.Context) ([]domain.CorDoAdmin, error) {
	linhas, err := r.q.ListarCoresDoAdmin(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar cores: %w", traduzir(err))
	}
	cores := make([]domain.CorDoAdmin, 0, len(linhas))
	for _, l := range linhas {
		cores = append(cores, domain.CorDoAdmin{ID: l.ID, Cor: domain.Cor{Slug: l.Slug, Nome: l.Nome, Hex: l.Hex, Disponivel: l.Disponivel, Materiais: l.Materiais}})
	}
	return cores, nil
}

// BuscarCorParaAlterar trava a cor até o fim da transação.
func (r *PersonalizacaoRepo) BuscarCorParaAlterar(ctx context.Context, id uuid.UUID) (domain.CorDoAdmin, error) {
	l, err := r.q.BuscarCorParaAlterar(ctx, id)
	if err != nil {
		return domain.CorDoAdmin{}, naoEncontrado(err, "buscar cor")
	}
	materiais, err := r.q.MateriaisDaCor(ctx, id)
	if err != nil {
		return domain.CorDoAdmin{}, fmt.Errorf("materiais da cor: %w", traduzir(err))
	}
	return domain.CorDoAdmin{ID: l.ID, Cor: domain.Cor{Slug: l.Slug, Nome: l.Nome, Hex: l.Hex, Disponivel: l.Disponivel, Materiais: materiais}}, nil
}

// CriarCor grava a cor nova, sem os materiais.
func (r *PersonalizacaoRepo) CriarCor(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDaCor) error {
	if err := r.q.CriarCor(ctx, sqlc.CriarCorParams{ID: id, Slug: slug, Nome: d.Nome, Hex: d.Hex, Disponivel: d.Disponivel}); err != nil {
		return fmt.Errorf("criar cor: %w", traduzir(err))
	}
	return nil
}

// AtualizarCor grava nome, hex e disponibilidade. O slug não muda (RN-048).
func (r *PersonalizacaoRepo) AtualizarCor(ctx context.Context, id uuid.UUID, d domain.DadosDaCor) error {
	if err := r.q.AtualizarCor(ctx, sqlc.AtualizarCorParams{ID: id, Nome: d.Nome, Hex: d.Hex, Disponivel: d.Disponivel}); err != nil {
		return fmt.Errorf("atualizar cor: %w", traduzir(err))
	}
	return nil
}

// TrocarMateriaisDaCor substitui a lista de materiais em que a cor existe (RN-043).
func (r *PersonalizacaoRepo) TrocarMateriaisDaCor(ctx context.Context, id uuid.UUID, materiais []uuid.UUID) error {
	if err := r.q.LimparMateriaisDaCor(ctx, id); err != nil {
		return fmt.Errorf("limpar materiais da cor: %w", traduzir(err))
	}
	for _, m := range materiais {
		if err := r.q.LigarMaterialDaCor(ctx, sqlc.LigarMaterialDaCorParams{CorID: id, MaterialID: m}); err != nil {
			return fmt.Errorf("ligar material à cor: %w", traduzir(err))
		}
	}
	return nil
}

// ExcluirCor faz a exclusão lógica.
func (r *PersonalizacaoRepo) ExcluirCor(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirCor(ctx, id)
	return excluido(n, err, "excluir cor")
}

// UsoDaCor diz em quais paletas a cor está e se ela é padrão do montador.
func (r *PersonalizacaoRepo) UsoDaCor(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error) {
	paletas, err := r.q.PaletasQueUsamACor(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("paletas da cor: %w", traduzir(err))
	}
	montador, err := r.q.MontadorUsaACor(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("montador e a cor: %w", traduzir(err))
	}
	return domain.UsoNoCatalogo{Paletas: paletas, Montador: montador}, nil
}

// CoresPorSlug devolve id e disponibilidade das cores pelos slugs.
func (r *PersonalizacaoRepo) CoresPorSlug(ctx context.Context, slugs []string) (map[string]domain.ItemPorSlug, error) {
	linhas, err := r.q.CoresPorSlug(ctx, slugs)
	if err != nil {
		return nil, fmt.Errorf("buscar cores: %w", traduzir(err))
	}
	itens := make(map[string]domain.ItemPorSlug, len(linhas))
	for _, l := range linhas {
		itens[l.Slug] = domain.ItemPorSlug{ID: l.ID, Disponivel: l.Disponivel}
	}
	return itens, nil
}

// ---------- Formatos ----------

func formatoDoAdmin(id uuid.UUID, slug, nome string, largura, altura int32, arredondado bool, linhas, caracteres int32, acrescimo int64, disponivel bool) domain.FormatoDoAdmin {
	return domain.FormatoDoAdmin{ID: id, Disponivel: disponivel, Formato: domain.Formato{
		Slug: slug, Nome: nome, LarguraMm: largura, AlturaMm: altura, Arredondado: arredondado,
		MaxLinhas: linhas, MaxCaracteresLinha: caracteres, AcrescimoCentavos: acrescimo,
	}}
}

// ListarFormatos devolve todos os formatos, disponíveis ou não.
func (r *PersonalizacaoRepo) ListarFormatos(ctx context.Context) ([]domain.FormatoDoAdmin, error) {
	linhas, err := r.q.ListarFormatosDoAdmin(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar formatos: %w", traduzir(err))
	}
	formatos := make([]domain.FormatoDoAdmin, 0, len(linhas))
	for _, l := range linhas {
		formatos = append(formatos, formatoDoAdmin(l.ID, l.Slug, l.Nome, l.LarguraMm, l.AlturaMm, l.Arredondado, l.MaxLinhas, l.MaxCaracteresLinha, l.AcrescimoCentavos, l.Disponivel))
	}
	return formatos, nil
}

// BuscarFormatoParaAlterar trava o formato até o fim da transação.
func (r *PersonalizacaoRepo) BuscarFormatoParaAlterar(ctx context.Context, id uuid.UUID) (domain.FormatoDoAdmin, error) {
	l, err := r.q.BuscarFormatoParaAlterar(ctx, id)
	if err != nil {
		return domain.FormatoDoAdmin{}, naoEncontrado(err, "buscar formato")
	}
	return formatoDoAdmin(l.ID, l.Slug, l.Nome, l.LarguraMm, l.AlturaMm, l.Arredondado, l.MaxLinhas, l.MaxCaracteresLinha, l.AcrescimoCentavos, l.Disponivel), nil
}

// CriarFormato grava o formato novo.
func (r *PersonalizacaoRepo) CriarFormato(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoFormato) error {
	err := r.q.CriarFormato(ctx, sqlc.CriarFormatoParams{
		ID: id, Slug: slug, Nome: d.Nome, LarguraMm: d.LarguraMm, AlturaMm: d.AlturaMm, Arredondado: d.Arredondado,
		MaxLinhas: d.MaxLinhas, MaxCaracteresLinha: d.MaxCaracteresLinha, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel,
	})
	if err != nil {
		return fmt.Errorf("criar formato: %w", traduzir(err))
	}
	return nil
}

// AtualizarFormato grava tudo, menos o slug (RN-048).
func (r *PersonalizacaoRepo) AtualizarFormato(ctx context.Context, id uuid.UUID, d domain.DadosDoFormato) error {
	err := r.q.AtualizarFormato(ctx, sqlc.AtualizarFormatoParams{
		ID: id, Nome: d.Nome, LarguraMm: d.LarguraMm, AlturaMm: d.AlturaMm, Arredondado: d.Arredondado,
		MaxLinhas: d.MaxLinhas, MaxCaracteresLinha: d.MaxCaracteresLinha, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel,
	})
	if err != nil {
		return fmt.Errorf("atualizar formato: %w", traduzir(err))
	}
	return nil
}

// ExcluirFormato faz a exclusão lógica.
func (r *PersonalizacaoRepo) ExcluirFormato(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirFormato(ctx, id)
	return excluido(n, err, "excluir formato")
}

// UsoDoFormato diz se o formato é o padrão do montador.
func (r *PersonalizacaoRepo) UsoDoFormato(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error) {
	usa, err := r.q.MontadorUsaOFormato(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("montador e o formato: %w", traduzir(err))
	}
	return domain.UsoNoCatalogo{Montador: usa}, nil
}

// FormatoPorSlug devolve id e disponibilidade do formato.
func (r *PersonalizacaoRepo) FormatoPorSlug(ctx context.Context, slug string) (domain.ItemPorSlug, error) {
	l, err := r.q.FormatoPorSlug(ctx, slug)
	if err != nil {
		return domain.ItemPorSlug{}, naoEncontrado(err, "buscar formato")
	}
	return domain.ItemPorSlug{ID: l.ID, Disponivel: l.Disponivel}, nil
}

// ---------- Acabamentos ----------

// ListarAcabamentos devolve todos os acabamentos, disponíveis ou não.
func (r *PersonalizacaoRepo) ListarAcabamentos(ctx context.Context) ([]domain.AcabamentoDoAdmin, error) {
	linhas, err := r.q.ListarAcabamentosDoAdmin(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar acabamentos: %w", traduzir(err))
	}
	acabamentos := make([]domain.AcabamentoDoAdmin, 0, len(linhas))
	for _, l := range linhas {
		acabamentos = append(acabamentos, domain.AcabamentoDoAdmin{ID: l.ID, Disponivel: l.Disponivel, Acabamento: domain.Acabamento{
			Slug: l.Slug, Nome: l.Nome, Dica: l.Dica, AcrescimoCentavos: l.AcrescimoCentavos,
		}})
	}
	return acabamentos, nil
}

// BuscarAcabamentoParaAlterar trava o acabamento até o fim da transação.
func (r *PersonalizacaoRepo) BuscarAcabamentoParaAlterar(ctx context.Context, id uuid.UUID) (domain.AcabamentoDoAdmin, error) {
	l, err := r.q.BuscarAcabamentoParaAlterar(ctx, id)
	if err != nil {
		return domain.AcabamentoDoAdmin{}, naoEncontrado(err, "buscar acabamento")
	}
	return domain.AcabamentoDoAdmin{ID: l.ID, Disponivel: l.Disponivel, Acabamento: domain.Acabamento{
		Slug: l.Slug, Nome: l.Nome, Dica: l.Dica, AcrescimoCentavos: l.AcrescimoCentavos,
	}}, nil
}

// CriarAcabamento grava o acabamento novo.
func (r *PersonalizacaoRepo) CriarAcabamento(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoAcabamento) error {
	err := r.q.CriarAcabamento(ctx, sqlc.CriarAcabamentoParams{ID: id, Slug: slug, Nome: d.Nome, Dica: d.Dica, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel})
	if err != nil {
		return fmt.Errorf("criar acabamento: %w", traduzir(err))
	}
	return nil
}

// AtualizarAcabamento grava tudo, menos o slug (RN-048).
func (r *PersonalizacaoRepo) AtualizarAcabamento(ctx context.Context, id uuid.UUID, d domain.DadosDoAcabamento) error {
	err := r.q.AtualizarAcabamento(ctx, sqlc.AtualizarAcabamentoParams{ID: id, Nome: d.Nome, Dica: d.Dica, AcrescimoCentavos: d.AcrescimoCentavos, Disponivel: d.Disponivel})
	if err != nil {
		return fmt.Errorf("atualizar acabamento: %w", traduzir(err))
	}
	return nil
}

// ExcluirAcabamento faz a exclusão lógica.
func (r *PersonalizacaoRepo) ExcluirAcabamento(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirAcabamento(ctx, id)
	return excluido(n, err, "excluir acabamento")
}

// UsoDoAcabamento diz quantos produtos têm o acabamento fixo e se ele é padrão do montador.
func (r *PersonalizacaoRepo) UsoDoAcabamento(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error) {
	l, err := r.q.UsoDoAcabamento(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("uso do acabamento: %w", traduzir(err))
	}
	produtos, err := r.q.ProdutosComOAcabamento(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("produtos do acabamento: %w", traduzir(err))
	}
	uso := domain.UsoNoCatalogo{Produtos: int(l.Produtos), Montador: l.Montador}
	for _, p := range produtos {
		uso.ProdutosEmUso = append(uso.ProdutosEmUso, domain.ItemEmUso{ID: p.ID, Titulo: p.Titulo})
	}
	return uso, nil
}

// AcabamentoPorSlug devolve id e disponibilidade do acabamento.
func (r *PersonalizacaoRepo) AcabamentoPorSlug(ctx context.Context, slug string) (domain.ItemPorSlug, error) {
	l, err := r.q.AcabamentoPorSlug(ctx, slug)
	if err != nil {
		return domain.ItemPorSlug{}, naoEncontrado(err, "buscar acabamento")
	}
	return domain.ItemPorSlug{ID: l.ID, Disponivel: l.Disponivel}, nil
}

// ---------- Paletas ----------

func paletaDoAdmin(id uuid.UUID, slug, nome string, porta bool, base, texto, destaque, realce string) domain.PaletaDoAdmin {
	return domain.PaletaDoAdmin{ID: id, Paleta: domain.Paleta{
		Slug: slug, Nome: nome, PermitidaEmPorta: porta, CorBase: base, CorTexto: texto, CorDestaque: destaque, CorRealce: realce,
	}}
}

// ListarPaletas devolve as paletas com as cores pelos slugs.
func (r *PersonalizacaoRepo) ListarPaletas(ctx context.Context) ([]domain.PaletaDoAdmin, error) {
	linhas, err := r.q.ListarPaletasDoAdmin(ctx)
	if err != nil {
		return nil, fmt.Errorf("listar paletas: %w", traduzir(err))
	}
	paletas := make([]domain.PaletaDoAdmin, 0, len(linhas))
	for _, l := range linhas {
		paletas = append(paletas, paletaDoAdmin(l.ID, l.Slug, l.Nome, l.PermitidaEmPorta, l.CorBase, l.CorTexto, l.CorDestaque, l.CorRealce))
	}
	return paletas, nil
}

// BuscarPaletaParaAlterar trava a paleta até o fim da transação.
func (r *PersonalizacaoRepo) BuscarPaletaParaAlterar(ctx context.Context, id uuid.UUID) (domain.PaletaDoAdmin, error) {
	l, err := r.q.BuscarPaletaParaAlterar(ctx, id)
	if err != nil {
		return domain.PaletaDoAdmin{}, naoEncontrado(err, "buscar paleta")
	}
	return paletaDoAdmin(l.ID, l.Slug, l.Nome, l.PermitidaEmPorta, l.CorBase, l.CorTexto, l.CorDestaque, l.CorRealce), nil
}

// CriarPaleta grava a paleta nova.
func (r *PersonalizacaoRepo) CriarPaleta(ctx context.Context, id uuid.UUID, slug, nome string, porta bool, c domain.IDsDasCores) error {
	err := r.q.CriarPaleta(ctx, sqlc.CriarPaletaParams{
		ID: id, Slug: slug, Nome: nome, PermitidaEmPorta: porta,
		CorBaseID: c.Base, CorTextoID: c.Texto, CorDestaqueID: c.Destaque, CorRealceID: c.Realce,
	})
	if err != nil {
		return fmt.Errorf("criar paleta: %w", traduzir(err))
	}
	return nil
}

// AtualizarPaleta grava tudo, menos o slug (RN-048).
func (r *PersonalizacaoRepo) AtualizarPaleta(ctx context.Context, id uuid.UUID, nome string, porta bool, c domain.IDsDasCores) error {
	err := r.q.AtualizarPaleta(ctx, sqlc.AtualizarPaletaParams{
		ID: id, Nome: nome, PermitidaEmPorta: porta,
		CorBaseID: c.Base, CorTextoID: c.Texto, CorDestaqueID: c.Destaque, CorRealceID: c.Realce,
	})
	if err != nil {
		return fmt.Errorf("atualizar paleta: %w", traduzir(err))
	}
	return nil
}

// ExcluirPaleta faz a exclusão lógica.
func (r *PersonalizacaoRepo) ExcluirPaleta(ctx context.Context, id uuid.UUID) error {
	n, err := r.q.ExcluirPaleta(ctx, id)
	return excluido(n, err, "excluir paleta")
}

// UsoDaPaleta conta os produtos e kits que oferecem a paleta ou a têm como padrão (RN-049).
func (r *PersonalizacaoRepo) UsoDaPaleta(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error) {
	l, err := r.q.UsoDaPaleta(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("uso da paleta: %w", traduzir(err))
	}
	produtos, err := r.q.ProdutosComAPaleta(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("produtos da paleta: %w", traduzir(err))
	}
	kits, err := r.q.KitsComAPaleta(ctx, id)
	if err != nil {
		return domain.UsoNoCatalogo{}, fmt.Errorf("kits da paleta: %w", traduzir(err))
	}
	uso := domain.UsoNoCatalogo{Produtos: int(l.Produtos), Kits: int(l.Kits)}
	for _, p := range produtos {
		uso.ProdutosEmUso = append(uso.ProdutosEmUso, domain.ItemEmUso{ID: p.ID, Titulo: p.Titulo})
	}
	for _, k := range kits {
		uso.KitsEmUso = append(uso.KitsEmUso, domain.ItemEmUso{ID: k.ID, Titulo: k.Titulo})
	}
	return uso, nil
}

// ---------- Montador ----------

// BuscarMontador devolve a configuração, como a vitrine a lê, mais as frases com o id, que a
// edição precisa.
func (r *PersonalizacaoRepo) BuscarMontador(ctx context.Context) (domain.Montador, []domain.FraseDoAdmin, error) {
	montador, err := r.catalogo.BuscarMontador(ctx)
	if err != nil {
		return domain.Montador{}, nil, err
	}
	linhas, err := r.q.ListarFrasesDoAdmin(ctx)
	if err != nil {
		return domain.Montador{}, nil, fmt.Errorf("listar frases: %w", traduzir(err))
	}
	frases := make([]domain.FraseDoAdmin, 0, len(linhas))
	for _, l := range linhas {
		frases = append(frases, domain.FraseDoAdmin{ID: l.ID, FrasePronta: domain.FrasePronta{Slug: l.Slug, Grupo: l.Grupo, Linhas: l.Linhas}})
	}
	return montador, frases, nil
}

// TravarMontador trava a linha da configuração até o fim da transação.
func (r *PersonalizacaoRepo) TravarMontador(ctx context.Context) error {
	if _, err := r.q.TravarConfiguracaoDoMontador(ctx); err != nil {
		return fmt.Errorf("travar o montador: %w", traduzir(err))
	}
	return nil
}

// AtualizarMontador grava os números e os padrões, já resolvidos em ids.
func (r *PersonalizacaoRepo) AtualizarMontador(ctx context.Context, d domain.DadosDoMontador, p domain.IDsDosPadroes) error {
	err := r.q.AtualizarConfiguracaoDoMontador(ctx, sqlc.AtualizarConfiguracaoDoMontadorParams{
		PrecoBaseCentavos: d.PrecoBaseCentavos, DiasProducao: d.DiasProducao,
		FrasePropriaMaxLinhas: d.FrasePropriaMaxLinhas, FrasePropriaMaxCaracteres: d.FrasePropriaMaxCaracteres,
		FormatoPadraoID: p.Formato, AcabamentoPadraoID: p.Acabamento, MaterialPadraoID: p.Material,
		CorBasePadraoID: p.CorBase, CorTextoPadraoID: p.CorTexto, CorDestaquePadraoID: p.CorDestaque, FrasePadraoID: p.Frase,
	})
	if err != nil {
		return fmt.Errorf("atualizar o montador: %w", traduzir(err))
	}
	return nil
}

// TrocarMateriaisDoMontador substitui os materiais oferecidos no montador.
func (r *PersonalizacaoRepo) TrocarMateriaisDoMontador(ctx context.Context, materiais []domain.MaterialDoMontadorEdicao, ids map[string]uuid.UUID) error {
	if err := r.q.LimparMateriaisDoMontador(ctx); err != nil {
		return fmt.Errorf("limpar materiais do montador: %w", traduzir(err))
	}
	for i, m := range materiais {
		err := r.q.InserirMaterialDoMontador(ctx, sqlc.InserirMaterialDoMontadorParams{
			MaterialID: ids[m.Material], Rotulo: m.Rotulo, Dica: m.Dica, AcrescimoCentavos: m.AcrescimoCentavos, Ordem: int32(i),
		})
		if err != nil {
			return fmt.Errorf("gravar material do montador: %w", traduzir(err))
		}
	}
	return nil
}

// ExcluirFrasesForaDaLista exclui (logicamente) as frases que saíram da lista.
func (r *PersonalizacaoRepo) ExcluirFrasesForaDaLista(ctx context.Context, mantidas []uuid.UUID) error {
	if err := r.q.ExcluirFrasesForaDaLista(ctx, mantidas); err != nil {
		return fmt.Errorf("excluir frases: %w", traduzir(err))
	}
	return nil
}

// AtualizarFrase grava grupo, linhas e ordem. Zero linhas: id que não existe.
func (r *PersonalizacaoRepo) AtualizarFrase(ctx context.Context, f domain.FraseDaEdicao, ordem int32) error {
	n, err := r.q.AtualizarFrase(ctx, sqlc.AtualizarFraseParams{ID: f.ID, Grupo: f.Grupo, Linhas: f.Linhas, Ordem: ordem})
	return excluido(n, err, "atualizar frase")
}

// CriarFrase grava a frase nova com o slug já escolhido.
func (r *PersonalizacaoRepo) CriarFrase(ctx context.Context, id uuid.UUID, slug string, f domain.FraseDaEdicao, ordem int32) error {
	if err := r.q.CriarFrase(ctx, sqlc.CriarFraseParams{ID: id, Slug: slug, Grupo: f.Grupo, Linhas: f.Linhas, Ordem: ordem}); err != nil {
		return fmt.Errorf("criar frase: %w", traduzir(err))
	}
	return nil
}

// SlugsDeFrase devolve os slugs de frase que começam com o prefixo, inclusive os excluídos.
func (r *PersonalizacaoRepo) SlugsDeFrase(ctx context.Context, prefixo string) ([]string, error) {
	slugs, err := r.q.SlugsDeFrase(ctx, prefixo)
	if err != nil {
		return nil, fmt.Errorf("slugs de frase: %w", traduzir(err))
	}
	return slugs, nil
}

// excluido traduz o resultado de um UPDATE que precisa achar a linha.
func excluido(linhas int64, err error, operacao string) error {
	if err != nil {
		return fmt.Errorf("%s: %w", operacao, traduzir(err))
	}
	if linhas == 0 {
		return fmt.Errorf("%s: %w", operacao, domain.ErrRegistroNaoEncontrado)
	}
	return nil
}
