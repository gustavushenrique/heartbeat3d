package domain

import (
	"fmt"
	"slices"

	"github.com/google/uuid"
)

// Cadastro de kits e de profissões no admin (módulo 5): RN-050 a RN-053.

// ItemDaEdicaoDoKit é uma peça do kit como o editor manda: a opção define o produto.
type ItemDaEdicaoDoKit struct {
	OpcaoID    uuid.UUID
	Quantidade int32
}

// DadosDoKit é o kit inteiro, como o editor salva. O slug nasce do título na criação e não muda
// (RN-048), porque o link do kit já pode ter sido compartilhado.
type DadosDoKit struct {
	Titulo        string
	Chamada       string
	Descricao     string
	PrecoCentavos int64
	DiasProducao  int32
	PaletaPadrao  string
	Paletas       []string
	Status        string
	Visivel       bool
	Ordem         int32
	Itens         []ItemDaEdicaoDoKit
}

// ItemDoKitDoAdmin é a peça com o que o editor mostra: o preço avulso de uma unidade (no
// material mais barato, RN-054), os dias de produção do produto e as paletas em que ela pode
// sair.
type ItemDoKitDoAdmin struct {
	ItemDoKit
	TipoRotulo            string
	PrevisaoTexto         string
	DiasProducao          int32
	PrecoUnitarioCentavos int64
	PaletasPermitidas     []string
}

// KitDoAdmin é o kit como o editor lê, com a soma avulsa e a economia já calculadas pelo
// servidor (RN-050) e o motivo de estar fora da loja, quando está (RN-051).
type KitDoAdmin struct {
	ID uuid.UUID
	DadosDoKit
	Slug                  string
	PrecoAvulsoCentavos   int64
	EconomiaCentavos      int64
	DiasProducaoSugeridos int32
	ItensDoAdmin          []ItemDoKitDoAdmin
	NaLoja                bool
	MotivoForaDaLoja      string
	ItemForaDaLojaOpcaoID uuid.UUID
}

// Limites do kit (RN-050).
const (
	MinItensDoKit = 2
	MaxItensDoKit = 6
)

var statusDoCadastro = []string{StatusRascunho, StatusAtivo, StatusInativo}

// ValidarKit confere a forma do kit: textos, preço, de 2 a 6 peças sem repetir a opção, e a
// paleta padrão entre as oferecidas (RN-050). Que a soma avulsa seja maior que o preço e que as
// paletas valham em todas as peças é conferido pelo serviço, que conhece os produtos.
func ValidarKit(d DadosDoKit) error {
	campos := map[string]string{}
	exigirTexto(campos, "titulo", d.Titulo, 1, 120)
	exigirTexto(campos, "chamada", d.Chamada, 1, 120)
	exigirTexto(campos, "descricao", d.Descricao, 1, 2000)
	exigirFaixa(campos, "preco_centavos", d.PrecoCentavos, 1, maxPrecoCentavos, "De R$ 0,01 a R$ 100.000,00")
	exigirFaixa(campos, "dias_producao", int64(d.DiasProducao), 1, 60, "De 1 a 60 dias")
	exigirFaixa(campos, "ordem", int64(d.Ordem), 0, 10_000, "De 0 a 10.000")
	if !slices.Contains(statusDoCadastro, d.Status) {
		campos["status"] = "Escolha rascunho, ativo ou inativo"
	}

	if len(d.Itens) < MinItensDoKit || len(d.Itens) > MaxItensDoKit {
		campos["itens"] = fmt.Sprintf("O kit tem de %d a %d itens", MinItensDoKit, MaxItensDoKit)
	}
	vistas := map[uuid.UUID]bool{}
	for i, item := range d.Itens {
		if vistas[item.OpcaoID] {
			campos[fmt.Sprintf("itens[%d].opcao_id", i)] = "Item repetido: aumente a quantidade"
		}
		vistas[item.OpcaoID] = true
		exigirFaixa(campos, fmt.Sprintf("itens[%d].quantidade", i), int64(item.Quantidade), 1, 20, "De 1 a 20")
	}

	if len(d.Paletas) == 0 {
		campos["paletas"] = "Marque pelo menos uma paleta"
	} else if repetido(d.Paletas) {
		campos["paletas"] = "Paleta repetida"
	}
	if len(d.Paletas) > 0 && !slices.Contains(d.Paletas, d.PaletaPadrao) {
		campos["paleta_padrao"] = "Escolha a padrão entre as paletas marcadas"
	}
	return resultado(campos)
}

// PaletasPermitidasNoItem são as paletas que a peça aceita: as do próprio produto, menos as não
// permitidas em porta quando ela é placa de porta (RN-038). A disponibilidade das cores não
// entra: muda com o estoque, e a vitrine a confere a cada leitura.
func PaletasPermitidasNoItem(doProduto []string, ehPorta bool, paletas map[string]Paleta) []string {
	saida := make([]string, 0, len(doProduto))
	for _, slug := range doProduto {
		p, existe := paletas[slug]
		if !existe || (ehPorta && !p.PermitidaEmPorta) {
			continue
		}
		saida = append(saida, slug)
	}
	return saida
}

// MotivoForaDaLoja diz por que a peça tira o kit da loja (RN-051), na frase que o editor mostra.
// Vazio quando a peça pode ser vendida.
func (i ItemDoKitDoAdmin) MotivoForaDaLoja() string {
	switch {
	case !i.ProdutoExiste:
		return fmt.Sprintf("%s foi excluído", i.ProdutoTitulo)
	case i.ProdutoStatus == StatusRascunho:
		return fmt.Sprintf("%s ainda é rascunho", i.ProdutoTitulo)
	case i.ProdutoStatus == StatusInativo:
		return fmt.Sprintf("%s está inativo", i.ProdutoTitulo)
	case i.ProdutoDisponibilidade == DisponibilidadeEmBreve && i.PrevisaoTexto != "":
		return fmt.Sprintf("%s está em breve (%s)", i.ProdutoTitulo, i.PrevisaoTexto)
	case i.ProdutoDisponibilidade == DisponibilidadeEmBreve:
		return fmt.Sprintf("%s está em breve", i.ProdutoTitulo)
	case !i.ProdutoVisivel:
		return fmt.Sprintf("%s está oculto", i.ProdutoTitulo)
	case !i.OpcaoAtiva:
		return fmt.Sprintf("a opção %s de %s foi desativada", i.OpcaoNome, i.ProdutoTitulo)
	}
	return ""
}

// ---------- Profissões ----------

// DadosDaProfissao é o que o admin edita numa profissão. O slug nasce do nome e não muda
// (RN-048), como o dos itens de personalização: a página da profissão pode estar compartilhada.
type DadosDaProfissao struct {
	Nome      string
	Descricao string
	Ordem     int32
	Ativa     bool
}

// ProfissaoDoAdmin é a profissão com quantos produtos estão nela, em qualquer status.
type ProfissaoDoAdmin struct {
	ID uuid.UUID
	DadosDaProfissao
	Slug               string
	QuantidadeProdutos int
	// Os produtos ligados à profissão, pelo nome, para o diálogo de exclusão.
	ProdutosEmUso []ItemEmUso
}

// ValidarProfissao confere nome, descrição e ordem.
func ValidarProfissao(d DadosDaProfissao) error {
	campos := map[string]string{}
	exigirTexto(campos, "nome", d.Nome, 1, 60)
	exigirOpcional(campos, "descricao", d.Descricao, 400)
	exigirFaixa(campos, "ordem", int64(d.Ordem), 0, 10_000, "De 0 a 10.000")
	return resultado(campos)
}
