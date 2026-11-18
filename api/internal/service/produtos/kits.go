package produtos

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Kits devolve todos os kits, com a soma avulsa, a economia e o motivo de estar fora da loja.
func (s *Servico) Kits(ctx context.Context) ([]domain.KitDoAdmin, error) {
	kits, err := s.leitura.ListarKits(ctx, uuid.NullUUID{})
	if err != nil {
		return nil, err
	}
	return completarKits(ctx, s.leitura, kits)
}

// Kit devolve o kit pelo id.
func (s *Servico) Kit(ctx context.Context, id uuid.UUID) (domain.KitDoAdmin, error) {
	return buscarKit(ctx, s.leitura, id)
}

func buscarKit(ctx context.Context, r Repositorio, id uuid.UUID) (domain.KitDoAdmin, error) {
	kits, err := r.ListarKits(ctx, uuid.NullUUID{UUID: id, Valid: true})
	if err != nil {
		return domain.KitDoAdmin{}, err
	}
	if len(kits) == 0 {
		return domain.KitDoAdmin{}, fmt.Errorf("buscar kit: %w", domain.ErrRegistroNaoEncontrado)
	}
	completos, err := completarKits(ctx, r, kits)
	if err != nil {
		return domain.KitDoAdmin{}, err
	}
	return completos[0], nil
}

// completarKits faz as contas do kit no servidor, como a vitrine: o preço avulso de cada peça no
// material mais barato (RN-054), a soma e a economia (RN-050), os dias de produção sugeridos (o
// maior entre as peças), as paletas que cada peça aceita (RN-038) e se o kit está à venda (RN-051).
func completarKits(ctx context.Context, r Repositorio, kits []domain.KitDoAdmin) ([]domain.KitDoAdmin, error) {
	var produtos []uuid.UUID
	for _, k := range kits {
		for _, i := range k.ItensDoAdmin {
			produtos = append(produtos, i.ProdutoID)
		}
	}
	paletasDosProdutos, materiais, err := r.PaletasEMateriaisDosProdutos(ctx, produtos)
	if err != nil {
		return nil, err
	}
	todas, err := r.ListarPaletas(ctx)
	if err != nil {
		return nil, err
	}
	paletas := make(map[string]domain.Paleta, len(todas))
	for _, p := range todas {
		paletas[p.Slug] = p
	}

	for k := range kits {
		kit := &kits[k]
		kit.Itens = nil
		pecas := make([]domain.ItemDoKit, 0, len(kit.ItensDoAdmin))
		kit.PrecoAvulsoCentavos, kit.DiasProducaoSugeridos = 0, 0
		for i := range kit.ItensDoAdmin {
			item := &kit.ItensDoAdmin[i]
			item.PrecoUnitarioCentavos = item.OpcaoPrecoCentavos + domain.MenorAcrescimo(materiais[item.ProdutoID])
			item.PaletasPermitidas = domain.PaletasPermitidasNoItem(paletasDosProdutos[item.ProdutoID], item.ProdutoEhPorta, paletas)
			kit.PrecoAvulsoCentavos += item.PrecoUnitarioCentavos * int64(item.Quantidade)
			kit.DiasProducaoSugeridos = max(kit.DiasProducaoSugeridos, item.DiasProducao)
			pecas = append(pecas, item.ItemDoKit)
		}
		kit.EconomiaCentavos = domain.EconomiaDoKit(kit.PrecoCentavos, kit.PrecoAvulsoCentavos)
		vendavel := domain.KitVendavel(pecas)
		kit.NaLoja = vendavel && kit.Status == domain.StatusAtivo && kit.Visivel
		kit.MotivoForaDaLoja, kit.ItemForaDaLojaOpcaoID = "", uuid.Nil
		if !vendavel {
			kit.MotivoForaDaLoja = fmt.Sprintf("O kit precisa de %d a %d itens", domain.MinItensDoKit, domain.MaxItensDoKit)
			for _, item := range kit.ItensDoAdmin {
				if motivo := item.MotivoForaDaLoja(); motivo != "" {
					kit.MotivoForaDaLoja, kit.ItemForaDaLojaOpcaoID = motivo, item.OpcaoID
					break
				}
			}
		}
	}
	return kits, nil
}

func normalizarKit(d domain.DadosDoKit) domain.DadosDoKit {
	d.Titulo, d.Chamada, d.Descricao = strings.TrimSpace(d.Titulo), strings.TrimSpace(d.Chamada), strings.TrimSpace(d.Descricao)
	return d
}

// CriarKit cadastra o kit, com o slug tirado do título (-2, -3 se já existir), que não muda mais.
func (s *Servico) CriarKit(ctx context.Context, autor domain.AutorDaEscrita, d domain.DadosDoKit) (domain.KitDoAdmin, error) {
	d = normalizarKit(d)
	if err := domain.ValidarKit(d); err != nil {
		return domain.KitDoAdmin{}, err
	}
	base := domain.GerarSlug(d.Titulo)
	if base == "" {
		return domain.KitDoAdmin{}, &domain.ErroDeValidacao{Campos: map[string]string{"titulo": "Use letras ou números no título"}}
	}
	id := domain.NovoID()
	var criado domain.KitDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		usados, err := r.SlugsDeKit(ctx, base)
		if err != nil {
			return err
		}
		paletaPadrao, paletas, err := conferirReferenciasDoKit(ctx, r, d)
		if err != nil {
			return err
		}
		if err := r.CriarKit(ctx, id, domain.SlugLivre(base, usados), d, paletaPadrao); err != nil {
			return err
		}
		if criado, err = gravarListasDoKit(ctx, r, id, d, paletas); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeKit, id, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDoKit(criado))))
	})
	return criado, err
}

// AtualizarKit grava o kit inteiro, menos o slug (RN-048).
func (s *Servico) AtualizarKit(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID, d domain.DadosDoKit) (domain.KitDoAdmin, error) {
	d = normalizarKit(d)
	if err := domain.ValidarKit(d); err != nil {
		return domain.KitDoAdmin{}, err
	}
	var depois domain.KitDoAdmin
	err := s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarKit(ctx, id); err != nil {
			return err
		}
		antes, err := buscarKit(ctx, r, id)
		if err != nil {
			return err
		}
		paletaPadrao, paletas, err := conferirReferenciasDoKit(ctx, r, d)
		if err != nil {
			return err
		}
		if err := r.AtualizarKit(ctx, id, d, paletaPadrao); err != nil {
			return err
		}
		if depois, err = gravarListasDoKit(ctx, r, id, d, paletas); err != nil {
			return err
		}
		return registrarSeMudou(ctx, r, autor, entidadeKit, id, mapaDoKit(antes), mapaDoKit(depois))
	})
	return depois, err
}

// conferirReferenciasDoKit confere que as opções ainda existem e resolve as paletas em ids.
func conferirReferenciasDoKit(ctx context.Context, r Repositorio, d domain.DadosDoKit) (uuid.UUID, []uuid.UUID, error) {
	opcoes := make([]uuid.UUID, 0, len(d.Itens))
	for _, i := range d.Itens {
		opcoes = append(opcoes, i.OpcaoID)
	}
	existem, err := r.OpcoesExistentes(ctx, opcoes)
	if err != nil {
		return uuid.Nil, nil, err
	}
	campos := map[string]string{}
	for i, item := range d.Itens {
		if !existem[item.OpcaoID] {
			campos[fmt.Sprintf("itens[%d].opcao_id", i)] = "Este item não existe mais"
		}
	}
	porSlug, err := r.PaletasPorSlug(ctx, d.Paletas)
	if err != nil {
		return uuid.Nil, nil, err
	}
	paletas := make([]uuid.UUID, 0, len(d.Paletas))
	for i, slug := range d.Paletas {
		if id, existe := porSlug[slug]; existe {
			paletas = append(paletas, id)
		} else {
			campos[fmt.Sprintf("paletas[%d]", i)] = "Paleta desconhecida"
		}
	}
	if len(campos) > 0 {
		return uuid.Nil, nil, &domain.ErroDeValidacao{Campos: campos}
	}
	return porSlug[d.PaletaPadrao], paletas, nil
}

// gravarListasDoKit troca as peças e as paletas e confere, sobre o kit já gravado, as regras que
// dependem dos produtos: o preço do kit menor que a soma avulsa (RN-050) e cada paleta valendo em
// todas as peças (RN-038). Recusado, o erro desfaz a transação inteira.
func gravarListasDoKit(ctx context.Context, r Repositorio, id uuid.UUID, d domain.DadosDoKit, paletas []uuid.UUID) (domain.KitDoAdmin, error) {
	if err := r.TrocarListasDoKit(ctx, id, d.Itens, paletas); err != nil {
		return domain.KitDoAdmin{}, err
	}
	kit, err := buscarKit(ctx, r, id)
	if err != nil {
		return kit, err
	}
	campos := map[string]string{}
	if kit.PrecoCentavos >= kit.PrecoAvulsoCentavos {
		campos["preco_centavos"] = fmt.Sprintf("Precisa ser menor que a soma avulsa (%s)", reais(kit.PrecoAvulsoCentavos))
	}
	var naoValem []string
	for _, slug := range d.Paletas {
		var itens []string
		for _, item := range kit.ItensDoAdmin {
			if !slices.Contains(item.PaletasPermitidas, slug) {
				itens = append(itens, item.ProdutoTitulo)
			}
		}
		if len(itens) > 0 {
			naoValem = append(naoValem, fmt.Sprintf("%s não vale para: %s", slug, strings.Join(itens, ", ")))
		}
	}
	if len(naoValem) > 0 {
		campos["paletas"] = strings.Join(naoValem, ". ")
	}
	if len(campos) > 0 {
		return kit, &domain.ErroDeValidacao{Campos: campos}
	}
	return kit, nil
}

// ExcluirKit tira o kit do cadastro (exclusão lógica).
// TODO(decisão): kit já vendido deve sair? Os pedidos chegam ao banco no módulo 7, e o pedido
// guarda a composição do kit (RN-052), então excluir não muda pedido nenhum.
func (s *Servico) ExcluirKit(ctx context.Context, autor domain.AutorDaEscrita, id uuid.UUID) error {
	return s.transacao(ctx, func(r Repositorio) error {
		if err := r.TravarKit(ctx, id); err != nil {
			return err
		}
		kit, err := buscarKit(ctx, r, id)
		if err != nil {
			return err
		}
		if err := r.ExcluirKit(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento(entidadeKit, id, domain.AuditoriaExcluir, domain.Diferencas(mapaDoKit(kit), nil)))
	})
}

func mapaDoKit(k domain.KitDoAdmin) map[string]any {
	itens := make([]string, 0, len(k.ItensDoAdmin))
	for _, i := range k.ItensDoAdmin {
		itens = append(itens, fmt.Sprintf("%s · %s × %d", i.ProdutoTitulo, i.OpcaoNome, i.Quantidade))
	}
	return map[string]any{
		"titulo": k.Titulo, "chamada": k.Chamada, "descricao": k.Descricao, "preco_centavos": k.PrecoCentavos,
		"dias_producao": k.DiasProducao, "paleta_padrao": k.PaletaPadrao, "paletas": strings.Join(k.Paletas, ","),
		"status": k.Status, "visivel": k.Visivel, "ordem": k.Ordem, "itens": itens,
	}
}

// reais formata centavos como o admin lê ("R$ 1.234,56"), para a mensagem de erro.
func reais(centavos int64) string {
	inteiros := fmt.Sprintf("%d", centavos/100)
	var grupos []string
	for len(inteiros) > 3 {
		grupos = append([]string{inteiros[len(inteiros)-3:]}, grupos...)
		inteiros = inteiros[:len(inteiros)-3]
	}
	grupos = append([]string{inteiros}, grupos...)
	return fmt.Sprintf("R$ %s,%02d", strings.Join(grupos, "."), centavos%100)
}
