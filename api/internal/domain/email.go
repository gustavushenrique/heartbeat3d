package domain

import (
	"time"

	"github.com/google/uuid"
)

// TipoEmail identifica o modelo do e-mail. Os valores são os do CHECK de email_saida.tipo.
type TipoEmail string

const (
	EmailCodigoCadastro     TipoEmail = "CODIGO_CADASTRO"
	EmailCodigoAcesso       TipoEmail = "CODIGO_ACESSO"
	EmailContaExistente     TipoEmail = "CONTA_EXISTENTE"
	EmailSessaoSuspeita     TipoEmail = "SESSAO_SUSPEITA"
	EmailPedidoConfirmado   TipoEmail = "PEDIDO_CONFIRMADO"
	EmailPedidoEnviado      TipoEmail = "PEDIDO_ENVIADO"
	EmailPagamentoExpirado  TipoEmail = "PAGAMENTO_EXPIRADO"
	EmailPagamentoAprovado  TipoEmail = "PAGAMENTO_APROVADO"
	EmailPedidoCancelado    TipoEmail = "PEDIDO_CANCELADO"
	EmailEstornoFeito       TipoEmail = "ESTORNO_FEITO"
	EmailPrevisaoAtualizada TipoEmail = "PREVISAO_ATUALIZADA"
	EmailProntoParaRetirada TipoEmail = "PRONTO_PARA_RETIRADA"
	EmailChamadoRespondido  TipoEmail = "CHAMADO_RESPONDIDO"
	EmailProdutoDisponivel  TipoEmail = "PRODUTO_DISPONIVEL"
	EmailOrcamentoNovo      TipoEmail = "ORCAMENTO_NOVO"
	EmailOrcamentoRecebido  TipoEmail = "ORCAMENTO_RECEBIDO"
)

// SituacaoEmail é o estado do e-mail na fila. Os valores são os do CHECK de
// email_saida.situacao.
type SituacaoEmail string

const (
	EmailPendente SituacaoEmail = "PENDENTE"
	EmailEnviando SituacaoEmail = "ENVIANDO"
	EmailEnviado  SituacaoEmail = "ENVIADO"
	EmailFalhou   SituacaoEmail = "FALHOU"
)

// RN-156: o worker tenta até 5 vezes.
const MaximoTentativasEmail = 5

// Espera depois de cada falha: 1, 5, 15 e 60 minutos. A quinta falha encerra.
var esperasEmail = [...]time.Duration{time.Minute, 5 * time.Minute, 15 * time.Minute, 60 * time.Minute}

// Email é uma mensagem pronta para a fila de saída. O texto já vem montado: o e-mail mostra
// o pedido como ele era quando foi enfileirado, e o worker não precisa ler o domínio.
type Email struct {
	ID           uuid.UUID
	Tipo         TipoEmail
	Destinatario string
	Assunto      string
	CorpoTexto   string
	CorpoHTML    string
	// Referencia diz o que originou o e-mail (pedido, chamado). É opcional.
	Referencia *ReferenciaEmail
	// Tentativas é quantas vezes o envio já falhou.
	Tentativas int
}

// ReferenciaEmail liga o e-mail ao registro que o originou.
type ReferenciaEmail struct {
	Tipo string
	ID   uuid.UUID
}

// ProximaTentativaEmail diz o que fazer depois de uma falha de envio (RN-156). Recebe quantas
// falhas já existiam antes desta e devolve a nova contagem, a situação e a espera até a
// próxima tentativa. Quando a situação é FALHOU, a espera é zero e o e-mail não volta à fila.
func ProximaTentativaEmail(falhasAnteriores int) (tentativas int, situacao SituacaoEmail, espera time.Duration) {
	tentativas = falhasAnteriores + 1
	if tentativas >= MaximoTentativasEmail {
		return MaximoTentativasEmail, EmailFalhou, 0
	}
	return tentativas, EmailPendente, esperasEmail[tentativas-1]
}
