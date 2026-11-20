package domain

import (
	"cmp"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
)

// Erros do frete (docs/api/conventions.md §3.2).
var (
	// RN-160: o CEP não existe ou nenhuma transportadora o reconhece.
	ErrCEPInvalido = errors.New("invalid destination postal code")
	// RN-160: o id não existe, ou a cotação já foi apagada pelo worker.
	ErrCotacaoNaoEncontrada = errors.New("shipping quote not found")
	// RN-072 e RN-160: passou dos 30 minutos, ou o pedido traz outros itens.
	ErrCotacaoExpirada = errors.New("shipping quote expired")
	// Nenhum item do carrinho pode ser vendido: não há o que cotar.
	ErrNadaParaCotar = errors.New("no available item to quote")
)

const (
	// ValidadeDaCotacao é quanto a cotação vale para o pedido (RN-072).
	ValidadeDaCotacao = 30 * time.Minute
	// FreteGratisAPartirDeCentavos é o subtotal que dá frete grátis (RN-159).
	FreteGratisAPartirDeCentavos int64 = 30000
)

// Tipos de opção de frete.
const (
	ServicoEntrega  = "ENTREGA"
	ServicoRetirada = "RETIRADA"
)

// IDRetirada é o id fixo da retirada em Uberlândia (RN-161), que não vem da transportadora.
const IDRetirada = "retirada"

// Embalagem é o pacote de uma opção de produto ou de um formato do montador (RN-033, RN-160).
// Os quatro valores vêm juntos ou o pacote não pode ser cotado.
type Embalagem struct {
	LarguraMm      int32
	AlturaMm       int32
	ProfundidadeMm int32
	PesoG          int32
}

// Completa diz se dá para cotar o pacote.
func (e Embalagem) Completa() bool {
	return e.LarguraMm > 0 && e.AlturaMm > 0 && e.ProfundidadeMm > 0 && e.PesoG > 0
}

// Pacote é a embalagem de uma peça, com a quantidade e o valor declarado para o seguro.
type Pacote struct {
	// Ref identifica o pacote para a transportadora; não tem significado fora da cotação.
	Ref                    string
	Embalagem              Embalagem
	Quantidade             int32
	ValorDeclaradoCentavos int64
}

// OpcaoDeFrete é uma forma de receber o pedido. PrazoDias é nulo na retirada, que não tem
// transporte (RN-161).
type OpcaoDeFrete struct {
	ID                    string
	Servico               string
	Transportadora        string
	Nome                  string
	PrazoDias             *int32
	ValorCentavos         int64
	ValorOriginalCentavos int64
	Gratis                bool
}

// Retirada é a opção de buscar em Uberlândia/MG (RN-161): sempre oferecida e gratuita.
func Retirada() OpcaoDeFrete {
	return OpcaoDeFrete{ID: IDRetirada, Servico: ServicoRetirada, Nome: "Retirar em Uberlândia/MG", Transportadora: ""}
}

// MontarOpcoes ordena as entregas da mais barata para a mais cara, aplica o frete grátis
// (RN-159) e põe a retirada no fim (RN-161). O grátis vale só para a entrega mais barata: as
// outras continuam cobradas, porque quem quer receber mais rápido paga a diferença.
func MontarOpcoes(entregas []OpcaoDeFrete, subtotalCentavos int64) []OpcaoDeFrete {
	opcoes := slices.Clone(entregas)
	slices.SortStableFunc(opcoes, func(a, b OpcaoDeFrete) int { return cmp.Compare(a.ValorCentavos, b.ValorCentavos) })
	for i := range opcoes {
		opcoes[i].Servico = ServicoEntrega
		opcoes[i].ValorOriginalCentavos = opcoes[i].ValorCentavos
	}
	if len(opcoes) > 0 && subtotalCentavos >= FreteGratisAPartirDeCentavos {
		opcoes[0].ValorCentavos = 0
		opcoes[0].Gratis = true
	}
	return append(opcoes, Retirada())
}

// Cotacao é o frete cotado pelo servidor, guardado para o pedido (RN-160).
type Cotacao struct {
	ID               uuid.UUID
	CEP              string
	ItensHash        string
	SubtotalCentavos int64
	Opcoes           []OpcaoDeFrete
	ExpiraEm         time.Time
	CriadoEm         time.Time
}

// Vencida diz se a cotação já não vale para um pedido (RN-072).
func (c Cotacao) Vencida(agora time.Time) bool { return !agora.Before(c.ExpiraEm) }

// Opcao acha a opção pelo id.
func (c Cotacao) Opcao(id string) (OpcaoDeFrete, bool) {
	i := slices.IndexFunc(c.Opcoes, func(o OpcaoDeFrete) bool { return o.ID == id })
	if i < 0 {
		return OpcaoDeFrete{}, false
	}
	return c.Opcoes[i], true
}
