package domain

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

// Erros do pagamento (docs/api/conventions.md §3.2).
var (
	// RN-082: já há cobrança pendente (o Pix gerado, ou o cartão em análise).
	ErrPagamentoJaIniciado = errors.New("payment already in progress")
	// RN-082: o pedido já foi pago, foi cancelado ou passou do prazo para pagar.
	ErrPedidoNaoAguardaPagamento = errors.New("order is not awaiting payment")
	// RN-085: parcelas fora de 1 a 5, ou parcelas no Pix.
	ErrParcelasInvalidas = errors.New("invalid installments")
	// RN-084: o gateway recusou os dados do formulário do cartão (token vencido ou já usado). O
	// formulário gera outro na nova tentativa.
	ErrCartaoInvalido = errors.New("card data rejected by the gateway")
	// RN-087: a impressão já começou, e o cancelamento só sai pelo suporte.
	ErrCancelamentoNaoPermitido = errors.New("order can no longer be cancelled")
	// RN-083: estorno em pedido sem pagamento aprovado.
	ErrSemPagamentoAprovado = errors.New("order has no approved payment")
	// RN-081: o aviso não veio do gateway, ou foi adulterado.
	ErrAssinaturaInvalida = errors.New("invalid webhook signature")
)

// ErroEstornoAcimaDoPago é o estorno que passaria do valor pago (RN-083). Leva quanto ainda
// cabe, para a mensagem dizer ao admin.
type ErroEstornoAcimaDoPago struct {
	CabeCentavos int64
}

func (e *ErroEstornoAcimaDoPago) Error() string { return "refund exceeds the amount paid" }

// Regras de valor do pagamento. Mudar um número aqui muda a regra: a regra numerada e as
// decisões do dono (docs/negocio/decisoes.md) mudam junto.
const (
	// DescontoPixCentesimos é o desconto do Pix em centésimos de ponto: 3,00% é 300 (RN-086).
	DescontoPixCentesimos int64 = 300
	// PrazoDoPix é quanto o Pix vale (RN-082).
	PrazoDoPix = 15 * time.Minute
	// PrazoDoCartao é quanto o pedido no cartão fica aberto sem pagamento aprovado (RN-082).
	PrazoDoCartao = time.Hour
	// ParcelasMaximas é o teto do parcelamento, com ou sem juros (RN-085).
	ParcelasMaximas = 5
)

// FaixaSemJuros diz a partir de que total o cliente parcela sem juros em tantas vezes (RN-085).
type FaixaSemJuros struct {
	Parcelas          int
	APartirDeCentavos int64
}

// EscadaSemJuros é a parcela mínima de R$ 50,00 sem juros, até 3x (RN-085). É a mesma
// configurada na conta do gateway, que é quem aplica os juros no pagamento: a loja a repete
// para anunciar e para conferir.
var EscadaSemJuros = []FaixaSemJuros{
	{Parcelas: 1, APartirDeCentavos: 0},
	{Parcelas: 2, APartirDeCentavos: 10000},
	{Parcelas: 3, APartirDeCentavos: 15000},
}

// ParcelasSemJuros é o maior número de parcelas sem juros para o total (RN-085).
func ParcelasSemJuros(totalCentavos int64) int {
	parcelas := 1
	for _, f := range EscadaSemJuros {
		if totalCentavos >= f.APartirDeCentavos {
			parcelas = f.Parcelas
		}
	}
	return parcelas
}

// DescontoPixPorItem é a parte do desconto do Pix em cada item (RN-086): 3% do valor do item já
// com o cupom, para baixo, em centavos, item por item, como o cupom (RN-067). Item fora do
// subtotal (indisponível) não tem desconto. Frete e embrulho nunca entram.
func DescontoPixPorItem(itens []ItemCalculado) []int64 {
	porItem := make([]int64, len(itens))
	for i, item := range itens {
		if item.Disponivel() {
			porItem[i] = descontoPix(item.TotalCentavos() - item.DescontoCentavos)
		}
	}
	return porItem
}

// AplicarDescontoPix grava em cada item do pedido a parte do desconto do Pix (RN-086), sobre o
// valor já com o cupom, e devolve o total. No cartão não há desconto, e os itens ficam com zero.
func AplicarDescontoPix(forma string, itens []ItemDoPedido) int64 {
	var total int64
	for i := range itens {
		itens[i].DescontoPagamentoCentavos = 0
		if forma == PagamentoPix {
			itens[i].DescontoPagamentoCentavos = descontoPix(itens[i].TotalCentavos())
			total += itens[i].DescontoPagamentoCentavos
		}
	}
	return total
}

// PrecoNoPix é o preço de uma unidade no Pix, para a vitrine (RN-086). Na vitrine não há cupom,
// e o arredondamento é o mesmo do item.
func PrecoNoPix(precoCentavos int64) int64 {
	return precoCentavos - descontoPix(precoCentavos)
}

// descontoPix é 3% da base, para baixo, em centavos (RN-086, RN-067). Base zero ou negativa não
// tem desconto.
func descontoPix(baseCentavos int64) int64 {
	if baseCentavos <= 0 {
		return 0
	}
	return baseCentavos * DescontoPixCentesimos / 10000
}

// PrazoParaPagar é o prazo do pedido, contado da criação (RN-082).
func PrazoParaPagar(forma string, criadoEm time.Time) time.Time {
	if forma == PagamentoPix {
		return criadoEm.Add(PrazoDoPix)
	}
	return criadoEm.Add(PrazoDoCartao)
}

// ConferirParcelas aplica RN-085 ao pedido da cobrança: o Pix não parcela, e o cartão vai de 1
// a 5. Quais parcelas saem sem juros é o gateway que aplica, pela conta.
func ConferirParcelas(forma string, parcelas int) error {
	if forma == PagamentoPix {
		if parcelas != 0 {
			return ErrParcelasInvalidas
		}
		return nil
	}
	if parcelas < 1 || parcelas > ParcelasMaximas {
		return ErrParcelasInvalidas
	}
	return nil
}

// AguardaPagamento diz se o pedido ainda aceita cobrança (RN-082): aguardando e dentro do prazo.
func AguardaPagamento(p Pedido, agora time.Time) bool {
	return p.Status == PedidoAguardandoPagamento && agora.Before(p.PagamentoExpiraEm)
}

// ClientePodeCancelar diz se o cliente cancela sozinho (RN-087): até a fila. A partir da
// impressão, a peça personalizada já existe, e o caminho é o suporte.
func ClientePodeCancelar(s StatusPedido) bool {
	return s == PedidoAguardandoPagamento || s == PedidoPago || s == PedidoNaFila
}

// CancelamentoComEstorno diz se cancelar exige devolver o dinheiro (RN-087): o pedido já foi pago.
func CancelamentoComEstorno(s StatusPedido) bool {
	return s == PedidoPago || s == PedidoNaFila
}

// ---------- O pagamento ----------

// SituacaoPagamento é o estado da cobrança, igual ao CHECK de pagamento.situacao.
type SituacaoPagamento string

const (
	PagamentoPendente         SituacaoPagamento = "PENDENTE"
	PagamentoAprovado         SituacaoPagamento = "APROVADO"
	PagamentoRecusado         SituacaoPagamento = "RECUSADO"
	PagamentoExpirado         SituacaoPagamento = "EXPIRADO"
	PagamentoCancelado        SituacaoPagamento = "CANCELADO"
	PagamentoEstornado        SituacaoPagamento = "ESTORNADO"
	PagamentoEstornadoParcial SituacaoPagamento = "ESTORNADO_PARCIAL"
)

// Aprovado diz se o dinheiro entrou, mesmo que já tenha voltado em parte ou inteiro.
func (s SituacaoPagamento) Aprovado() bool {
	return s == PagamentoAprovado || s == PagamentoEstornado || s == PagamentoEstornadoParcial
}

// Final diz se a cobrança não muda mais por conta própria: só o estorno mexe no aprovado.
func (s SituacaoPagamento) Final() bool { return s != PagamentoPendente }

// GatewayMercadoPago é o nome gravado em pagamento.gateway e evento_pagamento.gateway.
const GatewayMercadoPago = "MERCADOPAGO"

// Pagamento é uma tentativa de cobrança (docs/features/pagamentos.md).
type Pagamento struct {
	ID                   uuid.UUID
	PedidoID             uuid.UUID
	Forma                string
	Gateway              string
	GatewayOrderID       string
	GatewayPagamentoID   string
	Situacao             SituacaoPagamento
	SituacaoDetalhe      string
	ValorCentavos        int64
	Parcelas             int
	ValorClienteCentavos *int64
	TaxaCentavos         *int64
	LiquidoCentavos      *int64
	Pix                  *CobrancaPix
	ExpiraEm             *time.Time
	AprovadoEm           *time.Time
	Chave                uuid.UUID
	CriadoEm             time.Time
}

// CobrancaPix é o que o cliente usa para pagar o Pix.
type CobrancaPix struct {
	CopiaECola string
	QRBase64   string
}

// ---------- O estorno ----------

// SituacaoEstorno é o estado da devolução, igual ao CHECK de estorno.situacao.
type SituacaoEstorno string

const (
	EstornoSolicitado SituacaoEstorno = "SOLICITADO"
	EstornoConcluido  SituacaoEstorno = "CONCLUIDO"
	EstornoFalhou     SituacaoEstorno = "FALHOU"
	EstornoManual     SituacaoEstorno = "MANUAL"
)

// ContaNoLimite diz se o estorno soma no limite do valor pago (RN-083): o que falhou não
// devolveu nada.
func (s SituacaoEstorno) ContaNoLimite() bool { return s != EstornoFalhou }

// Origens do estorno, iguais ao CHECK de estorno.origem.
const (
	EstornoPeloAdmin   = "ADMIN"
	EstornoPeloCliente = "CLIENTE"
	EstornoPeloSistema = "SISTEMA"
)

// Estorno é uma devolução (RN-083).
type Estorno struct {
	ID                    uuid.UUID
	PagamentoID           uuid.UUID
	ValorCentavos         int64
	IncluiFrete           bool
	Motivo                string
	Origem                string
	UsuarioID             *uuid.UUID
	Situacao              SituacaoEstorno
	GatewayID             string
	TaxaDevolvidaCentavos *int64
	Comprovante           string
	Chave                 uuid.UUID
	CriadoEm              time.Time
}

// ValorEstornavel é quanto ainda pode voltar ao cliente (RN-083): o pago menos o que já foi
// devolvido ou está a caminho.
func ValorEstornavel(pago Pagamento, estornos []Estorno) int64 {
	resta := pago.ValorCentavos
	for _, e := range estornos {
		if e.Situacao.ContaNoLimite() {
			resta -= e.ValorCentavos
		}
	}
	return max(resta, 0)
}

// ConferirEstorno aplica RN-083 ao valor pedido e ao motivo, e devolve todos os campos errados
// de uma vez. O limite é conferido com a linha do pagamento travada, por quem chama.
func ConferirEstorno(valorCentavos int64, motivo string, estornavel int64) error {
	campos := map[string]string{}
	if valorCentavos <= 0 {
		campos["valor_centavos"] = "Informe um valor maior que zero"
	}
	if n := len([]rune(motivo)); n < 3 || n > 500 {
		campos["motivo"] = "Explique o motivo, de 3 a 500 caracteres"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	if valorCentavos > estornavel {
		return &ErroEstornoAcimaDoPago{CabeCentavos: estornavel}
	}
	return nil
}

// SituacaoDepoisDoEstorno é a situação do pagamento depois das devoluções: inteiro de volta é
// estornado; parte, estornado parcial.
func SituacaoDepoisDoEstorno(pago Pagamento, estornos []Estorno) SituacaoPagamento {
	if ValorEstornavel(pago, estornos) == 0 {
		return PagamentoEstornado
	}
	return PagamentoEstornadoParcial
}

// ValorPagoPorItem é a sugestão do estorno parcial (RN-083): o que o cliente pagou por cada
// item, já sem a parte do cupom e do Pix.
func ValorPagoPorItem(itens []ItemDoPedido) map[uuid.UUID]int64 {
	valores := make(map[uuid.UUID]int64, len(itens))
	for _, i := range itens {
		valores[i.ID] = i.TotalCentavos() - i.DescontoPagamentoCentavos
	}
	return valores
}

// CobrancaAConferir é a cobrança que a rede de segurança consulta no gateway (RN-081).
type CobrancaAConferir struct {
	PedidoID uuid.UUID
	OrderID  string
}

// ---------- O aviso do gateway ----------

// Tipos de aviso que a loja trata (RN-081, RN-089). Os outros são gravados e ignorados.
const (
	AvisoDeOrder       = "order"
	AvisoDeContestacao = "chargebacks"
)

// AvisoDoGateway é a notificação recebida, já com a assinatura conferida.
type AvisoDoGateway struct {
	ID        uuid.UUID
	Gateway   string
	EventoID  string
	Tipo      string
	RecursoID string
	Payload   []byte
}
