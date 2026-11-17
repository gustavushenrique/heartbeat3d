// Package personalizacao é o cadastro do admin: cores, formatos, acabamentos, paletas e a
// configuração do montador (RN-040, RN-041, RN-048, RN-049). Toda escrita grava o evento de
// auditoria na mesma transação (RN-140).
package personalizacao

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.PersonalizacaoRepo, sobre o pool ou sobre uma transação.
type Repositorio interface {
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
	MateriaisPorSlug(ctx context.Context, slugs []string) (map[string]uuid.UUID, error)

	ListarCores(ctx context.Context) ([]domain.CorDoAdmin, error)
	BuscarCorParaAlterar(ctx context.Context, id uuid.UUID) (domain.CorDoAdmin, error)
	CriarCor(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDaCor) error
	AtualizarCor(ctx context.Context, id uuid.UUID, d domain.DadosDaCor) error
	TrocarMateriaisDaCor(ctx context.Context, id uuid.UUID, materiais []uuid.UUID) error
	ExcluirCor(ctx context.Context, id uuid.UUID) error
	UsoDaCor(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error)
	CoresPorSlug(ctx context.Context, slugs []string) (map[string]domain.ItemPorSlug, error)

	ListarFormatos(ctx context.Context) ([]domain.FormatoDoAdmin, error)
	BuscarFormatoParaAlterar(ctx context.Context, id uuid.UUID) (domain.FormatoDoAdmin, error)
	CriarFormato(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoFormato) error
	AtualizarFormato(ctx context.Context, id uuid.UUID, d domain.DadosDoFormato) error
	ExcluirFormato(ctx context.Context, id uuid.UUID) error
	UsoDoFormato(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error)
	FormatoPorSlug(ctx context.Context, slug string) (domain.ItemPorSlug, error)

	ListarAcabamentos(ctx context.Context) ([]domain.AcabamentoDoAdmin, error)
	BuscarAcabamentoParaAlterar(ctx context.Context, id uuid.UUID) (domain.AcabamentoDoAdmin, error)
	CriarAcabamento(ctx context.Context, id uuid.UUID, slug string, d domain.DadosDoAcabamento) error
	AtualizarAcabamento(ctx context.Context, id uuid.UUID, d domain.DadosDoAcabamento) error
	ExcluirAcabamento(ctx context.Context, id uuid.UUID) error
	UsoDoAcabamento(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error)
	AcabamentoPorSlug(ctx context.Context, slug string) (domain.ItemPorSlug, error)

	ListarPaletas(ctx context.Context) ([]domain.PaletaDoAdmin, error)
	BuscarPaletaParaAlterar(ctx context.Context, id uuid.UUID) (domain.PaletaDoAdmin, error)
	CriarPaleta(ctx context.Context, id uuid.UUID, slug, nome string, porta bool, c domain.IDsDasCores) error
	AtualizarPaleta(ctx context.Context, id uuid.UUID, nome string, porta bool, c domain.IDsDasCores) error
	ExcluirPaleta(ctx context.Context, id uuid.UUID) error
	UsoDaPaleta(ctx context.Context, id uuid.UUID) (domain.UsoNoCatalogo, error)

	BuscarMontador(ctx context.Context) (domain.Montador, []domain.FraseDoAdmin, error)
	TravarMontador(ctx context.Context) error
	AtualizarMontador(ctx context.Context, d domain.DadosDoMontador, p domain.IDsDosPadroes) error
	TrocarMateriaisDoMontador(ctx context.Context, materiais []domain.MaterialDoMontadorEdicao, ids map[string]uuid.UUID) error
	ExcluirFrasesForaDaLista(ctx context.Context, mantidas []uuid.UUID) error
	AtualizarFrase(ctx context.Context, f domain.FraseDaEdicao, ordem int32) error
	CriarFrase(ctx context.Context, id uuid.UUID, slug string, f domain.FraseDaEdicao, ordem int32) error
	SlugsDeFrase(ctx context.Context, prefixo string) ([]string, error)
}

// Transacao roda a operação com um Repositorio preso a uma transação.
type Transacao func(ctx context.Context, operacao func(Repositorio) error) error

// Servico é o cadastro de personalização.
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
	entidadeCor        = "cor_filamento"
	entidadeFormato    = "formato"
	entidadeAcabamento = "acabamento"
	entidadePaleta     = "paleta"
	entidadeMontador   = "montador_configuracao"
)

// idDoMontador identifica a configuração (linha única) na trilha, que exige um uuid.
var idDoMontador = uuid.Nil

func slugDoNome(nome string) (string, error) {
	slug := domain.GerarSlug(nome)
	if slug == "" {
		return "", &domain.ErroDeValidacao{Campos: map[string]string{"nome": "Use letras ou números no nome"}}
	}
	return slug, nil
}

// ---------- Cores ----------

func mapaDaCor(c domain.Cor) map[string]any {
	return map[string]any{"nome": c.Nome, "hex": c.Hex, "materiais": c.Materiais, "disponivel": c.Disponivel}
}

func normalizarCor(d domain.DadosDaCor) domain.DadosDaCor {
	d.Nome = strings.TrimSpace(d.Nome)
	d.Hex = strings.ToLower(strings.TrimSpace(d.Hex))
	slices.Sort(d.Materiais)
	d.Materiais = slices.Compact(d.Materiais)
	return d
}

// Cores devolve todas as cores, com onde cada uma é usada.
func (s *Servico) Cores(ctx context.Context) ([]domain.CorDoAdmin, error) {
	cores, err := s.leitura.ListarCores(ctx)
	if err != nil {
		return nil, err
	}
	for i := range cores {
		if cores[i].Uso, err = s.leitura.UsoDaCor(ctx, cores[i].ID); err != nil {
			return nil, err
		}
	}
	return cores, nil
}

// materiaisDaCor confere os materiais pelo cadastro: material desconhecido é erro de campo.
func materiaisDaCor(ctx context.Context, r Repositorio, slugs []string) ([]uuid.UUID, error) {
	ids, err := r.MateriaisPorSlug(ctx, slugs)
	if err != nil {
		return nil, err
	}
	saida := make([]uuid.UUID, 0, len(slugs))
	for _, slug := range slugs {
		id, existe := ids[slug]
		if !existe {
			return nil, &domain.ErroDeValidacao{Campos: map[string]string{"materiais": fmt.Sprintf("Material desconhecido: %s", slug)}}
		}
		saida = append(saida, id)
	}
	return saida, nil
}

// CriarCor cadastra a cor, com o slug tirado do nome (RN-048).
func (s *Servico) CriarCor(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaCor) (domain.CorDoAdmin, error) {
	d = normalizarCor(d)
	if err := domain.ValidarCor(d); err != nil {
		return domain.CorDoAdmin{}, err
	}
	slug, err := slugDoNome(d.Nome)
	if err != nil {
		return domain.CorDoAdmin{}, err
	}
	id := domain.NovoID()
	var criada domain.CorDoAdmin
	err = s.transacao(ctx, func(r Repositorio) error {
		materiais, err := materiaisDaCor(ctx, r, d.Materiais)
		if err != nil {
			return err
		}
		if err := r.CriarCor(ctx, id, slug, d); err != nil {
			return err
		}
		if err := r.TrocarMateriaisDaCor(ctx, id, materiais); err != nil {
			return err
		}
		if criada, err = r.BuscarCorParaAlterar(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCor, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDaCor(criada.Cor))))
	})
	return criada, err
}

// AtualizarCor grava a cor inteira. O slug não muda (RN-048); indisponível some da loja
// (RN-040), mas continua nos pedidos.
func (s *Servico) AtualizarCor(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaCor) (domain.CorDoAdmin, error) {
	d = normalizarCor(d)
	if err := domain.ValidarCor(d); err != nil {
		return domain.CorDoAdmin{}, err
	}
	var depois domain.CorDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		antes, err := r.BuscarCorParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		materiais, err := materiaisDaCor(ctx, r, d.Materiais)
		if err != nil {
			return err
		}
		if err := r.AtualizarCor(ctx, id, d); err != nil {
			return err
		}
		if err := r.TrocarMateriaisDaCor(ctx, id, materiais); err != nil {
			return err
		}
		if depois, err = r.BuscarCorParaAlterar(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeCor, id, mapaDaCor(antes.Cor), mapaDaCor(depois.Cor))
	})
	if err != nil {
		return domain.CorDoAdmin{}, err
	}
	depois.Uso, err = s.leitura.UsoDaCor(ctx, id)
	return depois, err
}

// ExcluirCor tira a cor do cadastro, se ela não estiver em uso (RN-041).
func (s *Servico) ExcluirCor(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		cor, err := r.BuscarCorParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		uso, err := r.UsoDaCor(ctx, id)
		if err != nil {
			return err
		}
		if uso.EmUso() {
			return emUso("Esta cor", uso, marqueIndisponivel)
		}
		if err := r.ExcluirCor(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeCor, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDaCor(cor.Cor), nil)))
	})
}

// ---------- Formatos ----------

func mapaDoFormato(f domain.FormatoDoAdmin) map[string]any {
	return map[string]any{
		"nome": f.Nome, "largura_mm": f.LarguraMm, "altura_mm": f.AlturaMm, "arredondado": f.Arredondado,
		"max_linhas": f.MaxLinhas, "max_caracteres_linha": f.MaxCaracteresLinha,
		"acrescimo_centavos": f.AcrescimoCentavos, "disponivel": f.Disponivel,
	}
}

// Formatos devolve todos os formatos, com o uso.
func (s *Servico) Formatos(ctx context.Context) ([]domain.FormatoDoAdmin, error) {
	formatos, err := s.leitura.ListarFormatos(ctx)
	if err != nil {
		return nil, err
	}
	for i := range formatos {
		if formatos[i].Uso, err = s.leitura.UsoDoFormato(ctx, formatos[i].ID); err != nil {
			return nil, err
		}
	}
	return formatos, nil
}

// CriarFormato cadastra o formato do montador.
func (s *Servico) CriarFormato(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoFormato) (domain.FormatoDoAdmin, error) {
	d.Nome = strings.TrimSpace(d.Nome)
	if err := domain.ValidarFormato(d); err != nil {
		return domain.FormatoDoAdmin{}, err
	}
	slug, err := slugDoNome(d.Nome)
	if err != nil {
		return domain.FormatoDoAdmin{}, err
	}
	id := domain.NovoID()
	var criado domain.FormatoDoAdmin
	err = s.transacao(ctx, func(r Repositorio) error {
		if err := r.CriarFormato(ctx, id, slug, d); err != nil {
			return err
		}
		if criado, err = r.BuscarFormatoParaAlterar(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeFormato, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDoFormato(criado))))
	})
	return criado, err
}

// AtualizarFormato grava o formato inteiro, menos o slug (RN-048).
func (s *Servico) AtualizarFormato(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoFormato) (domain.FormatoDoAdmin, error) {
	d.Nome = strings.TrimSpace(d.Nome)
	if err := domain.ValidarFormato(d); err != nil {
		return domain.FormatoDoAdmin{}, err
	}
	var depois domain.FormatoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		antes, err := r.BuscarFormatoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		if err := r.AtualizarFormato(ctx, id, d); err != nil {
			return err
		}
		if depois, err = r.BuscarFormatoParaAlterar(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeFormato, id, mapaDoFormato(antes), mapaDoFormato(depois))
	})
	if err != nil {
		return domain.FormatoDoAdmin{}, err
	}
	depois.Uso, err = s.leitura.UsoDoFormato(ctx, id)
	return depois, err
}

// ExcluirFormato tira o formato do cadastro, se ele não estiver em uso (RN-041).
func (s *Servico) ExcluirFormato(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		formato, err := r.BuscarFormatoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		uso, err := r.UsoDoFormato(ctx, id)
		if err != nil {
			return err
		}
		if uso.EmUso() {
			return emUso("Este formato", uso, marqueIndisponivel)
		}
		if err := r.ExcluirFormato(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeFormato, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDoFormato(formato), nil)))
	})
}

// ---------- Acabamentos ----------

func mapaDoAcabamento(a domain.AcabamentoDoAdmin) map[string]any {
	return map[string]any{"nome": a.Nome, "dica": a.Dica, "acrescimo_centavos": a.AcrescimoCentavos, "disponivel": a.Disponivel}
}

func normalizarAcabamento(d domain.DadosDoAcabamento) domain.DadosDoAcabamento {
	d.Nome = strings.TrimSpace(d.Nome)
	d.Dica = strings.TrimSpace(d.Dica)
	return d
}

// Acabamentos devolve todos os acabamentos, com o uso.
func (s *Servico) Acabamentos(ctx context.Context) ([]domain.AcabamentoDoAdmin, error) {
	acabamentos, err := s.leitura.ListarAcabamentos(ctx)
	if err != nil {
		return nil, err
	}
	for i := range acabamentos {
		if acabamentos[i].Uso, err = s.leitura.UsoDoAcabamento(ctx, acabamentos[i].ID); err != nil {
			return nil, err
		}
	}
	return acabamentos, nil
}

// CriarAcabamento cadastra o acabamento (uma placa de impressão PEI).
func (s *Servico) CriarAcabamento(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoAcabamento) (domain.AcabamentoDoAdmin, error) {
	d = normalizarAcabamento(d)
	if err := domain.ValidarAcabamento(d); err != nil {
		return domain.AcabamentoDoAdmin{}, err
	}
	slug, err := slugDoNome(d.Nome)
	if err != nil {
		return domain.AcabamentoDoAdmin{}, err
	}
	id := domain.NovoID()
	var criado domain.AcabamentoDoAdmin
	err = s.transacao(ctx, func(r Repositorio) error {
		if err := r.CriarAcabamento(ctx, id, slug, d); err != nil {
			return err
		}
		if criado, err = r.BuscarAcabamentoParaAlterar(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeAcabamento, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDoAcabamento(criado))))
	})
	return criado, err
}

// AtualizarAcabamento grava o acabamento inteiro, menos o slug (RN-048).
func (s *Servico) AtualizarAcabamento(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoAcabamento) (domain.AcabamentoDoAdmin, error) {
	d = normalizarAcabamento(d)
	if err := domain.ValidarAcabamento(d); err != nil {
		return domain.AcabamentoDoAdmin{}, err
	}
	var depois domain.AcabamentoDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		antes, err := r.BuscarAcabamentoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		if err := r.AtualizarAcabamento(ctx, id, d); err != nil {
			return err
		}
		if depois, err = r.BuscarAcabamentoParaAlterar(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeAcabamento, id, mapaDoAcabamento(antes), mapaDoAcabamento(depois))
	})
	if err != nil {
		return domain.AcabamentoDoAdmin{}, err
	}
	depois.Uso, err = s.leitura.UsoDoAcabamento(ctx, id)
	return depois, err
}

// ExcluirAcabamento tira o acabamento do cadastro, se ele não estiver em uso (RN-041).
func (s *Servico) ExcluirAcabamento(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		acabamento, err := r.BuscarAcabamentoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		uso, err := r.UsoDoAcabamento(ctx, id)
		if err != nil {
			return err
		}
		if uso.EmUso() {
			return emUso("Este acabamento", uso, marqueIndisponivel)
		}
		if err := r.ExcluirAcabamento(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeAcabamento, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDoAcabamento(acabamento), nil)))
	})
}

// ---------- Paletas ----------

func mapaDaPaleta(p domain.Paleta) map[string]any {
	return map[string]any{
		"nome": p.Nome, "cor_base": p.CorBase, "cor_texto": p.CorTexto, "cor_destaque": p.CorDestaque,
		"cor_realce": p.CorRealce, "permitida_em_porta": p.PermitidaEmPorta,
	}
}

// Paletas devolve todas as paletas, com o uso.
func (s *Servico) Paletas(ctx context.Context) ([]domain.PaletaDoAdmin, error) {
	paletas, err := s.leitura.ListarPaletas(ctx)
	if err != nil {
		return nil, err
	}
	for i := range paletas {
		if paletas[i].Uso, err = s.leitura.UsoDaPaleta(ctx, paletas[i].ID); err != nil {
			return nil, err
		}
	}
	return paletas, nil
}

// coresDaPaleta resolve os quatro slugs. Cor indisponível é aceita: a paleta só deixa de ser
// oferecida enquanto a cor faltar (RN-038).
func coresDaPaleta(ctx context.Context, r Repositorio, d domain.DadosDaPaleta) (domain.IDsDasCores, error) {
	achadas, err := r.CoresPorSlug(ctx, []string{d.CorBase, d.CorTexto, d.CorDestaque, d.CorRealce})
	if err != nil {
		return domain.IDsDasCores{}, err
	}
	campos := map[string]string{}
	id := func(campo, slug string) uuid.UUID {
		c, existe := achadas[slug]
		if !existe {
			campos[campo] = "Cor desconhecida"
		}
		return c.ID
	}
	ids := domain.IDsDasCores{
		Base: id("cor_base", d.CorBase), Texto: id("cor_texto", d.CorTexto),
		Destaque: id("cor_destaque", d.CorDestaque), Realce: id("cor_realce", d.CorRealce),
	}
	if len(campos) > 0 {
		return ids, &domain.ErroDeValidacao{Campos: campos}
	}
	return ids, nil
}

// CriarPaleta cadastra a paleta (RN-049).
func (s *Servico) CriarPaleta(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDaPaleta) (domain.PaletaDoAdmin, error) {
	d.Nome = strings.TrimSpace(d.Nome)
	if err := domain.ValidarPaleta(d); err != nil {
		return domain.PaletaDoAdmin{}, err
	}
	slug, err := slugDoNome(d.Nome)
	if err != nil {
		return domain.PaletaDoAdmin{}, err
	}
	id := domain.NovoID()
	var criada domain.PaletaDoAdmin
	err = s.transacao(ctx, func(r Repositorio) error {
		cores, err := coresDaPaleta(ctx, r, d)
		if err != nil {
			return err
		}
		if err := r.CriarPaleta(ctx, id, slug, d.Nome, d.PermitidaEmPorta, cores); err != nil {
			return err
		}
		if criada, err = r.BuscarPaletaParaAlterar(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadePaleta, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDaPaleta(criada.Paleta))))
	})
	return criada, err
}

// AtualizarPaleta grava a paleta inteira, menos o slug (RN-048).
func (s *Servico) AtualizarPaleta(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDaPaleta) (domain.PaletaDoAdmin, error) {
	d.Nome = strings.TrimSpace(d.Nome)
	if err := domain.ValidarPaleta(d); err != nil {
		return domain.PaletaDoAdmin{}, err
	}
	var depois domain.PaletaDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		antes, err := r.BuscarPaletaParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		cores, err := coresDaPaleta(ctx, r, d)
		if err != nil {
			return err
		}
		if err := r.AtualizarPaleta(ctx, id, d.Nome, d.PermitidaEmPorta, cores); err != nil {
			return err
		}
		if depois, err = r.BuscarPaletaParaAlterar(ctx, id); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadePaleta, id, mapaDaPaleta(antes.Paleta), mapaDaPaleta(depois.Paleta))
	})
	if err != nil {
		return domain.PaletaDoAdmin{}, err
	}
	depois.Uso, err = s.leitura.UsoDaPaleta(ctx, id)
	return depois, err
}

// ExcluirPaleta tira a paleta do cadastro, se nenhum produto ou kit a usar (RN-049).
func (s *Servico) ExcluirPaleta(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		paleta, err := r.BuscarPaletaParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		uso, err := r.UsoDaPaleta(ctx, id)
		if err != nil {
			return err
		}
		if uso.EmUso() {
			return emUso("Esta paleta", uso, "Tire a paleta dos produtos e kits antes de excluir.")
		}
		if err := r.ExcluirPaleta(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadePaleta, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDaPaleta(paleta.Paleta), nil)))
	})
}

// ---------- Montador ----------

// MontadorDoAdmin é a configuração como o admin edita: os padrões como estão gravados (sem o
// ajuste que a vitrine faz) e as frases com o id.
type MontadorDoAdmin struct {
	domain.Montador
	FrasesDoAdmin []domain.FraseDoAdmin
}

// Montador devolve a configuração atual.
func (s *Servico) Montador(ctx context.Context) (MontadorDoAdmin, error) {
	m, frases, err := s.leitura.BuscarMontador(ctx)
	if err != nil {
		return MontadorDoAdmin{}, err
	}
	return MontadorDoAdmin{Montador: m, FrasesDoAdmin: frases}, nil
}

func mapaDoMontador(m domain.Montador, frases []domain.FraseDoAdmin) map[string]any {
	materiais := make([]string, 0, len(m.Materiais))
	for _, x := range m.Materiais {
		materiais = append(materiais, fmt.Sprintf("%s:%d:%s:%s", x.Slug, x.AcrescimoCentavos, x.Rotulo, x.Dica))
	}
	textos := make([]string, 0, len(frases))
	for _, f := range frases {
		textos = append(textos, fmt.Sprintf("%s:%s:%s", f.Slug, f.Grupo, strings.Join(f.Linhas, " / ")))
	}
	return map[string]any{
		"preco_base_centavos": m.PrecoBaseCentavos, "dias_producao": m.DiasProducao,
		"frase_propria_max_linhas": m.FrasePropriaMaxLinhas, "frase_propria_max_caracteres": m.FrasePropriaMaxCaracteres,
		"padroes": map[string]string{
			"formato": m.Padroes.Formato, "acabamento": m.Padroes.Acabamento, "material": m.Padroes.Material,
			"cor_base": m.Padroes.CorBase, "cor_texto": m.Padroes.CorTexto, "cor_destaque": m.Padroes.CorDestaque, "frase": m.Padroes.Frase,
		},
		"materiais": materiais, "frases": textos,
	}
}

// SalvarMontador grava a configuração inteira: números, padrões, materiais e frases. Os
// padrões precisam existir e estar disponíveis, e as cores padrão precisam existir no
// material padrão (RN-043): o montador nunca abre numa escolha que o servidor recusaria.
func (s *Servico) SalvarMontador(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoMontador) (MontadorDoAdmin, error) {
	for i := range d.Frases {
		d.Frases[i].Grupo = strings.TrimSpace(d.Frases[i].Grupo)
		for j := range d.Frases[i].Linhas {
			d.Frases[i].Linhas[j] = strings.TrimSpace(d.Frases[i].Linhas[j])
		}
	}
	if err := domain.ValidarMontador(d); err != nil {
		return MontadorDoAdmin{}, err
	}
	var salvo MontadorDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarMontador(ctx); err != nil {
			return err
		}
		antes, frasesAntes, err := r.BuscarMontador(ctx)
		if err != nil {
			return err
		}

		materiais := make([]string, 0, len(d.Materiais))
		for _, m := range d.Materiais {
			materiais = append(materiais, m.Material)
		}
		idsDosMateriais, err := r.MateriaisPorSlug(ctx, materiais)
		if err != nil {
			return err
		}
		campos := map[string]string{}
		for i, m := range d.Materiais {
			if _, existe := idsDosMateriais[m.Material]; !existe {
				campos[fmt.Sprintf("materiais[%d].material", i)] = "Material desconhecido"
			}
		}
		if len(campos) > 0 {
			return &domain.ErroDeValidacao{Campos: campos}
		}

		if err := salvarFrases(ctx, r, d.Frases); err != nil {
			return err
		}
		_, frasesDepois, err := r.BuscarMontador(ctx)
		if err != nil {
			return err
		}
		padroes, err := resolverPadroes(ctx, r, d, idsDosMateriais, frasesDepois)
		if err != nil {
			return err
		}
		if err := r.AtualizarMontador(ctx, d, padroes); err != nil {
			return err
		}
		if err := r.TrocarMateriaisDoMontador(ctx, d.Materiais, idsDosMateriais); err != nil {
			return err
		}

		depois, frases, err := r.BuscarMontador(ctx)
		if err != nil {
			return err
		}
		salvo = MontadorDoAdmin{Montador: depois, FrasesDoAdmin: frases}
		return registrarSeMudou(ctx, r, autor, entidadeMontador, idDoMontador, mapaDoMontador(antes, frasesAntes), mapaDoMontador(depois, frases))
	})
	return salvo, err
}

// salvarFrases substitui a lista de frases: a que saiu é excluída, a que tem id é
// atualizada e a nova ganha um slug tirado do texto, que não muda mais (RN-048).
func salvarFrases(ctx context.Context, r Repositorio, frases []domain.FraseDaEdicao) error {
	mantidas := make([]uuid.UUID, 0, len(frases))
	for _, f := range frases {
		if f.ID != uuid.Nil {
			mantidas = append(mantidas, f.ID)
		}
	}
	if err := r.ExcluirFrasesForaDaLista(ctx, mantidas); err != nil {
		return err
	}
	for i, f := range frases {
		ordem := int32(i)
		if f.ID != uuid.Nil {
			if err := r.AtualizarFrase(ctx, f, ordem); err != nil {
				return err
			}
			continue
		}
		slug, err := slugLivreDeFrase(ctx, r, f.Linhas)
		if err != nil {
			return err
		}
		if err := r.CriarFrase(ctx, domain.NovoID(), slug, f, ordem); err != nil {
			return err
		}
	}
	return nil
}

// slugLivreDeFrase tira o slug do texto da frase e acrescenta -2, -3... se já existir um igual,
// inclusive de frase excluída: o slug pode estar num link já compartilhado.
func slugLivreDeFrase(ctx context.Context, r Repositorio, linhas []string) (string, error) {
	base := domain.GerarSlug(strings.Join(linhas, " "))
	if len(base) > 40 {
		base = strings.TrimRight(base[:40], "-")
	}
	if base == "" {
		base = "frase"
	}
	usados, err := r.SlugsDeFrase(ctx, base)
	if err != nil {
		return "", err
	}
	slug := base
	for n := 2; slices.Contains(usados, slug); n++ {
		slug = fmt.Sprintf("%s-%d", base, n)
	}
	return slug, nil
}

// resolverPadroes confere cada padrão contra o cadastro e devolve os ids.
func resolverPadroes(ctx context.Context, r Repositorio, d domain.DadosDoMontador, materiais map[string]uuid.UUID, frases []domain.FraseDoAdmin) (domain.IDsDosPadroes, error) {
	p := d.Padroes
	campos := map[string]string{}
	var ids domain.IDsDosPadroes

	if f, err := r.FormatoPorSlug(ctx, p.Formato); err != nil || !f.Disponivel {
		campos["padroes.formato"] = "Escolha um formato disponível"
	} else {
		ids.Formato = f.ID
	}
	if a, err := r.AcabamentoPorSlug(ctx, p.Acabamento); err != nil || !a.Disponivel {
		campos["padroes.acabamento"] = "Escolha um acabamento disponível"
	} else {
		ids.Acabamento = a.ID
	}
	if id, existe := materiais[p.Material]; !existe {
		campos["padroes.material"] = "Escolha um dos materiais oferecidos no montador"
	} else {
		ids.Material = id
	}
	for _, f := range frases {
		if f.Slug == p.Frase {
			ids.Frase = f.ID
		}
	}
	if ids.Frase == uuid.Nil {
		campos["padroes.frase"] = "Escolha uma das frases da lista"
	}

	// RN-043: as três cores padrão existem e estão disponíveis no material padrão.
	cores, err := r.ListarCores(ctx)
	if err != nil {
		return ids, err
	}
	porSlug := map[string]domain.CorDoAdmin{}
	for _, c := range cores {
		porSlug[c.Slug] = c
	}
	cor := func(campo, slug string) uuid.UUID {
		c, existe := porSlug[slug]
		if !existe || !c.Disponivel || !slices.Contains(c.Materiais, p.Material) {
			campos[campo] = "Escolha uma cor disponível no material padrão"
			return uuid.Nil
		}
		return c.ID
	}
	ids.CorBase = cor("padroes.cor_base", p.CorBase)
	ids.CorTexto = cor("padroes.cor_texto", p.CorTexto)
	ids.CorDestaque = cor("padroes.cor_destaque", p.CorDestaque)

	if len(campos) > 0 {
		return ids, &domain.ErroDeValidacao{Campos: campos}
	}
	return ids, nil
}

// ---------- Comum ----------

// registrarSeMudou grava a alteração na trilha só com os campos que mudaram (RN-141). Salvar sem
// mudar nada não gera evento.
func registrarSeMudou(ctx context.Context, r Repositorio, autor domain.AutorDaEscrita, entidade string, id uuid.UUID, antes, depois map[string]any) error {
	mudou := domain.Diferencas(antes, depois)
	if len(mudou) == 0 {
		return nil
	}
	return r.RegistrarAuditoria(ctx, autor.Evento(entidade, id, domain.AuditoriaAlterar, mudou))
}

// marqueIndisponivel é o que fazer com cor, formato ou acabamento em uso (RN-041).
const marqueIndisponivel = "Marque como indisponível em vez de excluir."

// emUso monta a recusa da exclusão com o lugar onde o item é usado e o que fazer (RN-041, RN-049).
func emUso(oQue string, uso domain.UsoNoCatalogo, oQueFazer string) error {
	partes := []string{}
	if len(uso.Paletas) > 0 {
		partes = append(partes, "nas paletas "+strings.Join(uso.Paletas, ", "))
	}
	if uso.Produtos > 0 {
		partes = append(partes, fmt.Sprintf("em %d produto(s)", uso.Produtos))
	}
	if uso.Kits > 0 {
		partes = append(partes, fmt.Sprintf("em %d kit(s)", uso.Kits))
	}
	if uso.Montador {
		partes = append(partes, "como padrão do montador")
	}
	return &domain.ErroEmUso{Mensagem: fmt.Sprintf("%s está em uso %s. %s", oQue, strings.Join(partes, ", "), oQueFazer)}
}
