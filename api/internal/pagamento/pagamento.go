// Package pagamento fala com o gateway de pagamento (RN-080 a RN-089). Hoje o gateway é o
// Mercado Pago, pela API de Orders do Checkout Transparente (PN-060). Quem cobra depende só da
// interface Gateway: trocar de gateway é trocar a implementação, não o serviço de pagamentos.
//
// O gateway é a fonte da verdade (RN-081): tudo o que muda o pedido sai de uma leitura feita
// aqui, nunca do que o navegador ou o aviso contam.
package pagamento

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Gateway é o que o serviço de pagamentos precisa do gateway.
type Gateway interface {
	// CobrarPix cria a cobrança Pix, que vence em c.ExpiraEm (RN-082).
	CobrarPix(ctx context.Context, c Cobranca) (Situacao, error)
	// CobrarCartao cobra o cartão tokenizado no navegador (RN-084). Recusa do emissor não é erro:
	// volta como situação RECUSADO, com o motivo.
	CobrarCartao(ctx context.Context, c Cobranca, cartao Cartao) (Situacao, error)
	// Consultar lê a situação atual da cobrança no gateway.
	Consultar(ctx context.Context, orderID string) (Situacao, error)
	// Valores lê a taxa e o líquido do pagamento aprovado, e quanto da taxa já voltou nos
	// estornos. referencia é o id do nosso pagamento, enviado como referência externa.
	Valores(ctx context.Context, referencia string) (Valores, error)
	// Estornar devolve o valor (nil é tudo o que resta) da transação (RN-083).
	Estornar(ctx context.Context, orderID, transacaoID string, valorCentavos *int64, chave uuid.UUID) (EstornoFeito, error)
	// ReferenciaDaContestacao acha o nosso pagamento de uma contestação (RN-089).
	ReferenciaDaContestacao(ctx context.Context, contestacaoID string) (string, error)
	// ConferirAviso confere a assinatura do aviso e devolve o que ele diz (RN-081). Aviso sem
	// assinatura válida é domain.ErrAssinaturaInvalida.
	ConferirAviso(cabecalhos http.Header, consulta map[string]string, corpo []byte) (Aviso, error)
}

// Pagador é quem paga, como o checkout informou (RN-072).
type Pagador struct {
	Nome  string
	Email string
	CPF   string
}

// Cobranca é o que a loja pede ao gateway. Valor é o total do pedido: os juros do parcelamento
// com juros são do gateway, por cima dele (RN-085).
type Cobranca struct {
	// Referencia é o id do nosso pagamento: liga o que o gateway guarda ao que a loja guarda.
	Referencia    string
	ValorCentavos int64
	Pagador       Pagador
	// ExpiraEm é o prazo do pedido, para o Pix (RN-082).
	ExpiraEm time.Time
	// Chave vai como X-Idempotency-Key: repetir a chamada não cobra duas vezes.
	Chave uuid.UUID
}

// Cartao é o que o formulário do gateway devolve no navegador (RN-084): nada do cartão em si.
type Cartao struct {
	Token    string
	Meio     string
	Parcelas int
}

// Situacao é a cobrança como o gateway a vê.
type Situacao struct {
	OrderID     string
	TransacaoID string
	Situacao    domain.SituacaoPagamento
	// Detalhe é o motivo do gateway (ex.: insufficient_amount), para a tela e o suporte.
	Detalhe string
	// ValorClienteCentavos é o que o cliente pagou, com os juros do parcelamento.
	ValorClienteCentavos *int64
	Pix                  *domain.CobrancaPix
	ExpiraEm             *time.Time
	// Referencia é a referência externa, para o aviso achar o nosso pagamento.
	Referencia string
}

// Valores são os números do pagamento aprovado, para o custo de transação (módulo 11).
type Valores struct {
	TaxaCentavos    int64
	LiquidoCentavos int64
	// TaxaDevolvidaCentavos é quanto da taxa já voltou à loja, somando todos os estornos.
	TaxaDevolvidaCentavos int64
}

// EstornoFeito é a resposta do gateway ao pedido de estorno.
type EstornoFeito struct {
	ID       string
	Situacao domain.SituacaoEstorno
}

// Aviso é a notificação já conferida.
type Aviso struct {
	EventoID  string
	Tipo      string
	RecursoID string
}
