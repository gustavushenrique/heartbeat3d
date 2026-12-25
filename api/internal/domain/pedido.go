package domain

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// StatusPedido é o estado do pedido (RN-077). Os valores são os do CHECK de pedido.status.
type StatusPedido string

const (
	PedidoAguardandoPagamento StatusPedido = "AGUARDANDO_PAGAMENTO"
	PedidoPago                StatusPedido = "PAGO"
	PedidoNaFila              StatusPedido = "NA_FILA"
	PedidoImprimindo          StatusPedido = "IMPRIMINDO"
	PedidoAguardandoPostagem  StatusPedido = "AGUARDANDO_POSTAGEM"
	PedidoAguardandoRetirada  StatusPedido = "AGUARDANDO_RETIRADA"
	PedidoEnviado             StatusPedido = "ENVIADO"
	PedidoEntregue            StatusPedido = "ENTREGUE"
	PedidoCancelado           StatusPedido = "CANCELADO"
)

// transicoes é a tabela de RN-077. Fora dela, a mudança é recusada.
var transicoes = map[StatusPedido][]StatusPedido{
	PedidoAguardandoPagamento: {PedidoPago, PedidoCancelado},
	PedidoPago:                {PedidoNaFila, PedidoCancelado},
	PedidoNaFila:              {PedidoImprimindo, PedidoCancelado},
	PedidoImprimindo:          {PedidoAguardandoPostagem, PedidoAguardandoRetirada},
	PedidoAguardandoPostagem:  {PedidoEnviado},
	PedidoAguardandoRetirada:  {PedidoEntregue},
	PedidoEnviado:             {PedidoEntregue},
}

// PodeMudar diz se a transição está na tabela de RN-077.
func PodeMudar(de, para StatusPedido) bool { return slices.Contains(transicoes[de], para) }

// TextoCorrigivel diz se o cliente ainda pode corrigir o texto (RN-075): até a impressão
// começar. Antes do pagamento o pedido nem entrou na produção, e a correção também vale.
func TextoCorrigivel(s StatusPedido) bool {
	return s == PedidoAguardandoPagamento || s == PedidoPago || s == PedidoNaFila
}

// Formas de pagamento (RN-080), iguais ao CHECK de pedido.forma_pagamento. Não há boleto.
const (
	PagamentoPix    = "PIX"
	PagamentoCartao = "CARTAO"
)

// Origens do histórico do pedido.
const (
	OrigemHistoricoCliente = "CLIENTE"
	OrigemHistoricoAdmin   = "ADMIN"
	OrigemHistoricoSistema = "SISTEMA"
	// OrigemHistoricoWebhook é a mudança feita pelo aviso do gateway (RN-081).
	OrigemHistoricoWebhook = "WEBHOOK"
)

// Erros do pedido (docs/api/conventions.md §3.2).
var (
	// RN-016 e RN-078: inexistente e de outra pessoa são o mesmo 404.
	ErrPedidoNaoEncontrado = errors.New("order not found")
	// RN-079: a mesma chave de idempotência com outro conteúdo.
	ErrIdempotenciaConflito = errors.New("idempotency key reused with another request")
	// RN-075: a impressão já começou.
	ErrTextoTravado = errors.New("custom text is locked")
	// RN-077: a mudança de status não está na tabela, ou não é do admin.
	ErrTransicaoInvalida = errors.New("status transition not allowed")
)

// ErroPedidoDuplicado é a segunda compra com a mesma cotação de frete (RN-079). Leva o pedido
// já feito, para a tela levar a pessoa até ele.
type ErroPedidoDuplicado struct {
	PedidoID uuid.UUID
}

func (e *ErroPedidoDuplicado) Error() string { return "order already created for this quote" }

// ErroItensRecusados é o pedido recusado por itens que não podem ser vendidos (RN-071). Erro é
// o motivo do primeiro item, que vira o código da resposta; Campos aponta cada item.
type ErroItensRecusados struct {
	Erro   error
	Campos map[string]string
}

func (e *ErroItensRecusados) Error() string { return "order has items that cannot be sold" }
func (e *ErroItensRecusados) Unwrap() error { return e.Erro }

// DadosDoCliente é o contato do checkout, copiado no pedido (RN-072, RN-075).
type DadosDoCliente struct {
	Nome     string
	Email    string
	CPF      string
	Telefone string
}

// Entrega é o endereço do checkout. Fica nulo na retirada (RN-161).
type Entrega struct {
	Destinatario string
	CEP          string
	Logradouro   string
	Numero       string
	Complemento  string
	Bairro       string
	Cidade       string
	UF           string
}

// Presente é a mensagem e o embrulho (RN-074).
type Presente struct {
	Mensagem string
	Embrulho bool
}

// NovoPedido é o que o checkout manda, sem nenhum valor (RN-070).
type NovoPedido struct {
	Cliente        DadosDoCliente
	Entrega        *Entrega
	CotacaoID      uuid.UUID
	FreteOpcaoID   string
	FormaPagamento string
	Itens          []ItemPedido
	Presente       *Presente
	// TextoConferido é a confirmação de RN-165.
	TextoConferido bool
	// Cupom é o código digitado (RN-065), vazio quando não há.
	Cupom string
	// Chave e RequisicaoHash são a idempotência de RN-079.
	Chave          uuid.UUID
	RequisicaoHash string
}

// MensagemDoPresenteMax é o tamanho da mensagem do cartão (RN-074).
const MensagemDoPresenteMax = 200

// TemTextoPersonalizado diz se algum item leva texto do cliente: produto com texto ou placa
// com frase própria. É o que pede a conferência de RN-165.
func TemTextoPersonalizado(itens []ItemPedido) bool {
	for _, i := range itens {
		if strings.TrimSpace(i.TextoPersonalizado) != "" || (i.Placa != nil && i.Placa.Frase == "") {
			return true
		}
	}
	return false
}

// ConferirNovoPedido aplica RN-072 e RN-165 ao que não depende do banco, e devolve todos os
// campos errados de uma vez. A entrega é conferida depois, quando se sabe pela cotação se a
// opção é retirada.
func ConferirNovoPedido(n NovoPedido) error {
	campos := map[string]string{}
	c := n.Cliente
	if !NomeCompleto(c.Nome) {
		campos["cliente.nome"] = "Informe nome e sobrenome"
	}
	if !strings.Contains(c.Email, "@") || utf8.RuneCountInString(c.Email) > 254 {
		campos["cliente.email"] = "E-mail inválido. Confira o endereço"
	}
	if !CPFValido(c.CPF) {
		campos["cliente.cpf"] = "CPF inválido. Confira os números"
	}
	if !TelefoneValido(c.Telefone) {
		campos["cliente.telefone"] = "WhatsApp inválido. Use DDD e número"
	}
	if !slices.Contains([]string{PagamentoPix, PagamentoCartao}, n.FormaPagamento) {
		campos["forma_pagamento"] = "Escolha a forma de pagamento"
	}
	if n.Presente != nil && utf8.RuneCountInString(n.Presente.Mensagem) > MensagemDoPresenteMax {
		campos["presente.mensagem"] = fmt.Sprintf("No máximo %d caracteres", MensagemDoPresenteMax)
	}
	if TemTextoPersonalizado(n.Itens) && !n.TextoConferido {
		campos["texto_conferido"] = "Confira o texto da placa e marque que está como você quer"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	return nil
}

// ConferirEntrega exige o endereço completo quando a opção é de entrega (RN-072), e o mesmo
// CEP da cotação: o frete foi cotado para ele (RN-160).
func ConferirEntrega(e *Entrega, cotacao Cotacao) error {
	if e == nil {
		return &ErroDeValidacao{Campos: map[string]string{"entrega": "Informe o endereço de entrega"}}
	}
	campos := map[string]string{}
	obrigatorio := func(campo, valor, mensagem string) {
		if strings.TrimSpace(valor) == "" {
			campos["entrega."+campo] = mensagem
		}
	}
	obrigatorio("destinatario", e.Destinatario, "Informe quem recebe")
	obrigatorio("logradouro", e.Logradouro, "Informe a rua")
	obrigatorio("numero", e.Numero, "Informe o número (ou \"s/n\")")
	obrigatorio("bairro", e.Bairro, "Informe o bairro")
	obrigatorio("cidade", e.Cidade, "Informe a cidade")
	if !UFValida(e.UF) {
		campos["entrega.uf"] = "Escolha o estado"
	}
	if !CEPValido(e.CEP) {
		campos["entrega.cep"] = "CEP inválido. Informe os 8 dígitos"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	if e.CEP != cotacao.CEP {
		return ErrCotacaoExpirada
	}
	return nil
}

// FreteDoPedido acha a opção escolhida na cotação e recalcula o frete grátis sobre o subtotal
// do pedido (RN-159): o grátis é da entrega mais barata da cotação, e o subtotal pode ter
// mudado desde a cotação (o cupom do módulo 7.2 desconta antes).
func FreteDoPedido(cotacao Cotacao, opcaoID string, subtotalCentavos int64) (OpcaoDeFrete, error) {
	opcao, existe := cotacao.Opcao(opcaoID)
	if !existe {
		return OpcaoDeFrete{}, &ErroDeValidacao{Campos: map[string]string{"frete_opcao_id": "Escolha uma das opções de frete"}}
	}
	if opcao.Servico == ServicoRetirada {
		opcao.ValorCentavos = 0
		return opcao, nil
	}
	maisBarata := slices.IndexFunc(cotacao.Opcoes, func(o OpcaoDeFrete) bool { return o.Servico == ServicoEntrega })
	opcao.ValorCentavos = opcao.ValorOriginalCentavos
	opcao.Gratis = maisBarata >= 0 && cotacao.Opcoes[maisBarata].ID == opcao.ID && subtotalCentavos >= FreteGratisAPartirDeCentavos
	if opcao.Gratis {
		opcao.ValorCentavos = 0
	}
	return opcao, nil
}

// EntregaMaisBarata diz se a opção é a entrega mais barata da cotação, a que o frete grátis zera
// (RN-060, RN-159).
func EntregaMaisBarata(cotacao Cotacao, opcaoID string) bool {
	i := slices.IndexFunc(cotacao.Opcoes, func(o OpcaoDeFrete) bool { return o.Servico == ServicoEntrega })
	return i >= 0 && cotacao.Opcoes[i].ID == opcaoID
}

// ---------- O pedido ----------

// ItemDoPedido é a cópia de um item vendido (RN-075).
type ItemDoPedido struct {
	ID                    uuid.UUID
	Ordem                 int
	Tipo                  string
	ProdutoOpcaoID        uuid.UUID
	KitID                 uuid.UUID
	Titulo                string
	Descricao             string
	Material              string
	Paleta                string
	TextoPersonalizado    string
	Detalhe               DetalheDoItem
	Quantidade            int32
	PrecoUnitarioCentavos int64
	DescontoCentavos      int64
	// DescontoPagamentoCentavos é a parte do desconto do Pix neste item (RN-086), copiada para
	// o estorno parcial sugerir o valor pago (RN-083).
	DescontoPagamentoCentavos int64
	DiasProducao              int32
	TextoCorrigidoEm          *time.Time
	// ImpressoEm é quando o admin marcou o item como impresso (RN-179); nil enquanto não saiu.
	ImpressoEm *time.Time
}

// TotalCentavos é o valor da linha depois do desconto.
func (i ItemDoPedido) TotalCentavos() int64 {
	return i.PrecoUnitarioCentavos*int64(i.Quantidade) - i.DescontoCentavos
}

// TemTexto diz se o item tem texto que o cliente pode corrigir.
func (i ItemDoPedido) TemTexto() bool { return i.Detalhe.RegraDoTexto != nil }

// EventoDoPedido é uma linha do histórico.
type EventoDoPedido struct {
	StatusAnterior StatusPedido
	StatusNovo     StatusPedido
	Origem         string
	Observacao     string
	CriadoEm       time.Time
}

// Pedido é o pedido gravado.
type Pedido struct {
	ID                        uuid.UUID
	Numero                    int64
	UsuarioID                 uuid.UUID
	Status                    StatusPedido
	Cliente                   DadosDoCliente
	CPFEmOutraConta           bool
	Entrega                   *Entrega
	CotacaoID                 uuid.UUID
	Frete                     OpcaoDeFrete
	SubtotalCentavos          int64
	DescontoCentavos          int64
	DescontoPagamentoCentavos int64
	FreteCentavos             int64
	EmbrulhoCentavos          int64
	FormaPagamento            string
	DiasProducao              int32
	Presente                  *Presente
	TextoConferidoEm          *time.Time
	// CupomCodigo é a cópia do código do cupom aplicado (RN-075).
	CupomCodigo    string
	Chave          uuid.UUID
	RequisicaoHash string
	Itens          []ItemDoPedido
	Historico      []EventoDoPedido
	// PagamentoExpiraEm é o prazo para pagar (RN-082); PagoEm, quando o webhook confirmou.
	PagamentoExpiraEm time.Time
	PagoEm            *time.Time
	// EnvioPrevistoEm é calculada no pagamento; NovaPrevisaoEnvioEm, informada pelo admin no
	// atraso (RN-077). Dias inteiros, à meia-noite em UTC.
	EnvioPrevistoEm     *time.Time
	NovaPrevisaoEnvioEm *time.Time
	// Rastreio é o código e os eventos da entrega, depois da etiqueta gerada (RN-163).
	Rastreio *RastreioDoPedido
	// Contestacoes são as contestações do cartão avisadas pelo gateway (RN-089). Só o admin as vê.
	Contestacoes []Contestacao
	CriadoEm     time.Time
}

// TotalCentavos segue o CHECK da tabela: subtotal menos os descontos, mais frete e embrulho.
func (p Pedido) TotalCentavos() int64 {
	return p.SubtotalCentavos - p.DescontoCentavos - p.DescontoPagamentoCentavos + p.FreteCentavos + p.EmbrulhoCentavos
}

// NumeroExibido é o número como o cliente vê (RN-076): "#0014".
func (p Pedido) NumeroExibido() string { return fmt.Sprintf("#%04d", p.Numero) }

// ItensDoPedido copia o carrinho calculado para o pedido (RN-075). Item que não pode ser
// vendido recusa o pedido inteiro, com o caminho de cada um (RN-071).
func ItensDoPedido(itens []ItemPedido, calculados []ItemCalculado) ([]ItemDoPedido, error) {
	recusa := &ErroItensRecusados{Campos: map[string]string{}}
	copias := make([]ItemDoPedido, 0, len(calculados))
	for i, c := range calculados {
		if p := c.Problema; p != nil {
			campo := fmt.Sprintf("itens[%d]", i)
			if p.Campo != "" {
				campo += "." + p.Campo
			}
			recusa.Campos[campo] = p.Mensagem
			if recusa.Erro == nil {
				recusa.Erro = p.Erro
			}
			continue
		}
		pedido := itens[i]
		copia := ItemDoPedido{
			ID: NovoID(), Ordem: i, Tipo: c.Tipo, Titulo: c.Titulo, Descricao: c.Descricao,
			Detalhe: c.Detalhe, Quantidade: c.Quantidade, PrecoUnitarioCentavos: c.PrecoUnitarioCentavos,
			DiasProducao: c.DiasProducao,
		}
		switch c.Tipo {
		case ItemProduto:
			copia.ProdutoOpcaoID, copia.Material, copia.Paleta = pedido.OpcaoID, pedido.Material, pedido.Paleta
			copia.TextoPersonalizado = strings.TrimSpace(pedido.TextoPersonalizado)
		case ItemKit:
			copia.KitID, copia.Paleta = pedido.KitID, pedido.Paleta
		case ItemPlacaMontada:
			copia.Material = pedido.Placa.Material
			if pedido.Placa.Frase == "" {
				copia.TextoPersonalizado = strings.Join(LimparLinhas(pedido.Placa.Linhas), "\n")
			}
		}
		copias = append(copias, copia)
	}
	if len(recusa.Campos) > 0 {
		return nil, recusa
	}
	return copias, nil
}

// CorrigirTexto confere o texto novo pela regra gravada no item na hora da compra (RN-044,
// RN-075) e devolve o texto como será gravado. Na frase própria da placa, as linhas vêm
// separadas por quebra de linha.
func CorrigirTexto(status StatusPedido, item ItemDoPedido, texto string) (string, error) {
	if !TextoCorrigivel(status) {
		return "", ErrTextoTravado
	}
	regra := item.Detalhe.RegraDoTexto
	if regra == nil {
		return "", &ErroDeValidacao{Campos: map[string]string{"texto": "Este item não tem texto personalizado"}}
	}
	if item.Tipo == ItemPlacaMontada {
		linhas := LimparLinhas(strings.Split(texto, "\n"))
		if msg := ConferirFrasePropria(linhas, regra.MaxLinhas, regra.MaxCaracteres); msg != "" {
			return "", &ErroDeValidacao{Campos: map[string]string{"texto": msg}}
		}
		return strings.Join(linhas, "\n"), nil
	}
	p := Personalizacao{Ativa: true, Obrigatoria: regra.Obrigatorio, Padrao: regra.Padrao}
	if msg := ConferirTextoPersonalizado(texto, p, regra.MaxCaracteres); msg != "" {
		return "", &ErroDeValidacao{Campos: map[string]string{"texto": msg}}
	}
	return strings.TrimSpace(texto), nil
}
