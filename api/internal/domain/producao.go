package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Erros da produção (módulo 9.3).
var (
	// ErrItemNaoEncontrado é o item que não é deste pedido.
	ErrItemNaoEncontrado = errors.New("order item not found")
	// ErrImpressaoFechada é marcar ou desmarcar o item fora da janela de RN-179: antes do pagamento,
	// depois da impressão ou com a etiqueta já começada.
	ErrImpressaoFechada = errors.New("item printing can no longer change")
	// ErrPecasPorImprimir é o envio ou a retirada pedidos com item ainda não impresso (RN-179).
	ErrPecasPorImprimir = errors.New("order still has items to print")
)

// ConfiguracaoDeProducao é a capacidade e o prazo base da fila (RN-091), na configuração da loja.
type ConfiguracaoDeProducao struct {
	PecasPorDia   int32
	PrazoBaseDias int32
}

// Limites da configuração de produção, os mesmos dos CHECK da migração 000017.
const (
	PecasPorDiaMax   = 500
	PrazoBaseDiasMax = 60
)

// ConferirConfiguracaoDeProducao recusa a capacidade e o prazo fora dos limites, com a mensagem de
// cada campo para a tela.
func ConferirConfiguracaoDeProducao(c ConfiguracaoDeProducao) error {
	campos := map[string]string{}
	if c.PecasPorDia < 1 || c.PecasPorDia > PecasPorDiaMax {
		campos["pecas_por_dia"] = "De 1 a 500 peças por dia"
	}
	if c.PrazoBaseDias < 1 || c.PrazoBaseDias > PrazoBaseDiasMax {
		campos["prazo_base_dias"] = "De 1 a 60 dias úteis"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	return nil
}

// PrazoAtual é o prazo base mais as peças na fila divididas pela capacidade, arredondado para cima
// (RN-091). A conta é inteira, para o prazo não oscilar com arredondamento de ponto flutuante.
func (c ConfiguracaoDeProducao) PrazoAtual(pecasNaFila int) int {
	if c.PecasPorDia <= 0 {
		return int(c.PrazoBaseDias)
	}
	capacidade := int(c.PecasPorDia)
	return int(c.PrazoBaseDias) + (pecasNaFila+capacidade-1)/capacidade
}

// ItemParaProduzir é um item de pedido visto pela produção: o que vai para a impressora, sem nada
// do cliente além do texto da peça e da cidade (esta só para a fila pública, RN-092).
type ItemParaProduzir struct {
	ItemID       uuid.UUID
	PedidoID     uuid.UUID
	Numero       int64
	StatusPedido StatusPedido
	PagoEm       *time.Time
	Tipo         string
	Titulo       string
	// TipoRotulo é o tipo da peça no catálogo ("Placa de porta"); vazio no kit e na placa montada.
	TipoRotulo         string
	Material           string
	Paleta             string
	TextoPersonalizado string
	Detalhe            DetalheDoItem
	Quantidade         int32
	ImpressoEm         *time.Time
	Cidade             string
	UF                 string
	// NomesDasCores são os nomes da cor de base, do texto e do destaque da placa montada, que a
	// cópia guarda pelo slug. Paleta já chega com o nome.
	NomesDasCores [3]string
}

// NumeroExibido é o número do pedido como a loja mostra (#0007).
func (i ItemParaProduzir) NumeroExibido() string { return Pedido{Numero: i.Numero}.NumeroExibido() }

// CoresDoLote são as cores de uma placa de impressão: a paleta do catálogo ou as três cores livres
// da placa montada.
type CoresDoLote struct {
	Paleta   string
	Base     string
	Texto    string
	Destaque string
}

// Rotulo é como as cores aparecem para o admin e na fila pública.
func (c CoresDoLote) Rotulo() string {
	if c.Paleta != "" {
		return c.Paleta
	}
	var cores []string
	for _, cor := range []string{c.Base, c.Texto, c.Destaque} {
		if cor != "" {
			cores = append(cores, cor)
		}
	}
	if len(cores) == 0 {
		return "Cor padrão"
	}
	return strings.Join(cores, "/")
}

// Cores devolve as cores do item: as da placa montada, quando é uma, ou a paleta.
func (i ItemParaProduzir) Cores() CoresDoLote {
	if pl := i.Detalhe.Placa; pl != nil {
		nomes := i.NomesDasCores
		for n, slug := range []string{pl.CorBase, pl.CorTexto, pl.CorDestaque} {
			if nomes[n] == "" {
				nomes[n] = slug
			}
		}
		return CoresDoLote{Base: nomes[0], Texto: nomes[1], Destaque: nomes[2]}
	}
	return CoresDoLote{Paleta: i.Paleta}
}

// AcabamentoDoItem é o nome do acabamento gravado na compra; o slug da placa montada fica de reserva
// para a cópia antiga que não tinha o nome.
func (i ItemParaProduzir) AcabamentoDoItem() string {
	if i.Detalhe.Acabamento != "" {
		return i.Detalhe.Acabamento
	}
	if pl := i.Detalhe.Placa; pl != nil {
		return pl.Acabamento
	}
	return ""
}

// MaterialDoItem é o nome do material (PLA, PETG) gravado na compra; sem ele, o slug em maiúsculas,
// que é o mesmo texto.
func (i ItemParaProduzir) MaterialDoItem() string {
	if i.Detalhe.MaterialNome != "" {
		return i.Detalhe.MaterialNome
	}
	if i.Material != "" {
		return strings.ToUpper(i.Material)
	}
	if pl := i.Detalhe.Placa; pl != nil {
		return strings.ToUpper(pl.Material)
	}
	return ""
}

// Peca é como o item aparece na fila pública: o tipo da peça, sem o título, que pode ter o texto.
func (i ItemParaProduzir) Peca() string {
	switch {
	case i.TipoRotulo != "":
		return i.TipoRotulo
	case i.Tipo == "KIT":
		return "Kit"
	case i.Tipo == "PLACA_MONTADA":
		return "Placa montada"
	default:
		return "Peça"
	}
}

// Lote é uma placa de impressão: os itens com as mesmas cores, o mesmo acabamento e o mesmo material
// (RN-090).
type Lote struct {
	Cores      CoresDoLote
	Acabamento string
	Material   string
	Itens      []ItemParaProduzir
	// Pecas soma as quantidades: um item com quantidade 3 são 3 peças na placa.
	Pecas int
}

// AgruparEmLotes junta os itens por cores, acabamento e material (RN-090). Os lotes saem na ordem do
// primeiro item de cada um, e os itens chegam do pagamento mais antigo para o mais novo: o lote de
// quem espera há mais tempo vem primeiro.
func AgruparEmLotes(itens []ItemParaProduzir) []Lote {
	type chave struct {
		cores      CoresDoLote
		acabamento string
		material   string
	}
	posicao := map[chave]int{}
	var lotes []Lote
	for _, item := range itens {
		k := chave{cores: item.Cores(), acabamento: item.AcabamentoDoItem(), material: item.MaterialDoItem()}
		n, existe := posicao[k]
		if !existe {
			n = len(lotes)
			posicao[k] = n
			lotes = append(lotes, Lote{Cores: k.cores, Acabamento: k.acabamento, Material: k.material})
		}
		lotes[n].Itens = append(lotes[n].Itens, item)
		lotes[n].Pecas += int(item.Quantidade)
	}
	return lotes
}

// ContarPecas soma as quantidades dos itens: são as peças na fila de RN-091.
func ContarPecas(itens []ItemParaProduzir) int {
	total := 0
	for _, i := range itens {
		total += int(i.Quantidade)
	}
	return total
}

// Impresso diz se o item já saiu da impressora (RN-179).
func (i ItemDoPedido) Impresso() bool { return i.ImpressoEm != nil }

// PecasPorImprimir soma as quantidades dos itens ainda não impressos: é o "faltam N" do detalhe do
// pedido no admin (RN-090).
func (p Pedido) PecasPorImprimir() int {
	total := 0
	for _, i := range p.Itens {
		if !i.Impresso() {
			total += int(i.Quantidade)
		}
	}
	return total
}

// TudoImpresso diz se todos os itens do pedido já foram impressos: só então ele segue para o envio ou
// a retirada (RN-179).
func (p Pedido) TudoImpresso() bool { return p.PecasPorImprimir() == 0 }

// AceitaMarcarImpressao diz se um item do pedido pode ser marcado como impresso (RN-179): depois do
// pagamento confirmado na fila e enquanto a impressão não terminou.
func (p Pedido) AceitaMarcarImpressao() bool {
	return p.Status == PedidoNaFila || p.Status == PedidoImprimindo
}

// Contestacao é a contestação do cartão avisada pelo gateway (RN-089).
type Contestacao struct {
	ContestacaoID string
	AbertaEm      time.Time
}
