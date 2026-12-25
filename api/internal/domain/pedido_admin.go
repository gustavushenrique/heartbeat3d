package domain

import (
	"strings"
	"time"
	"unicode/utf8"
)

// DataPrevistaDeEnvio é a data do pagamento mais os dias de produção, contando só de segunda a
// sexta, no fuso da loja (RN-077). Volta um dia inteiro, à meia-noite em UTC, como o banco devolve
// um date. Feriado não entra na conta: o admin ajusta com a nova previsão quando precisar.
func DataPrevistaDeEnvio(pagoEm time.Time, diasDeProducao int32) time.Time {
	dia := HojeNaLoja(pagoEm)
	for faltam := diasDeProducao; faltam > 0; {
		dia = dia.AddDate(0, 0, 1)
		if dia.Weekday() != time.Saturday && dia.Weekday() != time.Sunday {
			faltam--
		}
	}
	return dia
}

// NaoEnviado diz se o pedido pago ainda não saiu da loja: é nesses status que o atraso conta
// (RN-077). A etiqueta gerada sem postagem ainda não é envio.
func NaoEnviado(s StatusPedido) bool {
	return s == PedidoPago || s == PedidoNaFila || s == PedidoImprimindo || s == PedidoAguardandoPostagem
}

// PrevisaoDeEnvio é a data que vale para o pedido: a nova previsão do admin, quando houver, ou a
// calculada no pagamento.
func (p Pedido) PrevisaoDeEnvio() *time.Time {
	if p.NovaPrevisaoEnvioEm != nil {
		return p.NovaPrevisaoEnvioEm
	}
	return p.EnvioPrevistoEm
}

// Atrasado diz se a previsão de envio passou e o pedido ainda não foi enviado (RN-077).
func (p Pedido) Atrasado(hoje time.Time) bool {
	previsao := p.PrevisaoDeEnvio()
	return previsao != nil && NaoEnviado(p.Status) && previsao.Before(hoje)
}

// AcoesDoAdmin são as mudanças de status que o admin faz agora (RN-077). A ida a IMPRIMINDO não
// está aqui: é a primeira peça marcada como impressa que a faz (RN-179). Com tudo impresso, o
// pedido de entrega vai a AGUARDANDO_POSTAGEM gerando a etiqueta (RN-162), e o de retirada a
// AGUARDANDO_RETIRADA (RN-164). O pagamento é do gateway (RN-081), e a postagem e a entrega, do
// rastreio (RN-163).
func (p Pedido) AcoesDoAdmin() []StatusPedido {
	switch p.Status {
	case PedidoPago, PedidoNaFila:
		return []StatusPedido{PedidoCancelado}
	case PedidoImprimindo:
		if !p.TudoImpresso() {
			return nil
		}
		if p.Frete.Servico == ServicoRetirada {
			return []StatusPedido{PedidoAguardandoRetirada}
		}
		return []StatusPedido{PedidoAguardandoPostagem}
	case PedidoAguardandoRetirada:
		return []StatusPedido{PedidoEntregue}
	}
	return nil
}

// AdminPodeMudarPara diz se a mudança é uma das ações do admin feitas pela troca de status. A ida a
// AGUARDANDO_POSTAGEM fica de fora: ela só acontece com a etiqueta comprada (RN-162).
func (p Pedido) AdminPodeMudarPara(para StatusPedido) bool {
	if para == PedidoAguardandoPostagem {
		return false
	}
	for _, s := range p.AcoesDoAdmin() {
		if s == para {
			return true
		}
	}
	return false
}

// MotivoMax é o tamanho da observação do admin no histórico.
const MotivoMax = 300

// ConferirNovaPrevisao aplica RN-077 à nova previsão: só para pedido pago ainda não enviado, e a
// partir de hoje. Devolve todos os campos errados de uma vez.
func ConferirNovaPrevisao(status StatusPedido, data, hoje time.Time, motivo string) error {
	if !NaoEnviado(status) {
		return ErrTransicaoInvalida
	}
	campos := map[string]string{}
	if data.Before(hoje) {
		campos["data"] = "Escolha uma data a partir de hoje"
	}
	if utf8.RuneCountInString(strings.TrimSpace(motivo)) > MotivoMax {
		campos["motivo"] = "No máximo 300 caracteres"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	return nil
}

// FiltroDePedidosDoAdmin são os filtros da lista do admin. Vazio é "sem filtro".
type FiltroDePedidosDoAdmin struct {
	Status    StatusPedido
	Busca     string
	Atrasados bool
	Pagina    int
	PorPagina int
}

// PedidoNaLista é a linha da lista do admin: o pedido com o primeiro item e quantos mais há.
type PedidoNaLista struct {
	Pedido
	PrimeiroItem  ItemDoPedido
	QuantosItens  int
	PrimeiroTexto string
}

// ContagensDosPedidos são os números dos chips e dos indicadores da lista do admin.
type ContagensDosPedidos struct {
	PorStatus map[StatusPedido]int
	Atrasados int
	Total     int
}
