package pagamento

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

const (
	// Quem espera é uma pessoa no checkout; o cartão passa pelo emissor e pode demorar mais que
	// uma consulta comum.
	prazoDaChamada          = 20 * time.Second
	tamanhoMaximoDaResposta = 512 * 1024
)

// ConfigMercadoPago é o que o cliente precisa para falar com o Mercado Pago.
type ConfigMercadoPago struct {
	// Endereco é a base da API. Teste e produção usam o mesmo endereço; quem decide é o token.
	Endereco string
	// Token é o Access Token da aplicação. Vazio, toda cobrança responde ErrServicoIndisponivel
	// e a API sobe mesmo assim, como no frete.
	Token string
	// SegredoDoAviso é a assinatura secreta da tela de Webhooks (RN-081).
	SegredoDoAviso string
}

// MercadoPago é o cliente da API de Orders (Checkout Transparente).
type MercadoPago struct {
	cfg     ConfigMercadoPago
	cliente *http.Client
}

// NewMercadoPago recebe a configuração já validada.
func NewMercadoPago(cfg ConfigMercadoPago) *MercadoPago {
	cfg.Endereco = strings.TrimRight(cfg.Endereco, "/")
	return &MercadoPago{cfg: cfg, cliente: &http.Client{Timeout: prazoDaChamada}}
}

// ---------- Corpo das chamadas ----------

type pagadorMP struct {
	Email         string           `json:"email"`
	PrimeiroNome  string           `json:"first_name,omitempty"`
	Sobrenome     string           `json:"last_name,omitempty"`
	Identificacao *identificacaoMP `json:"identification,omitempty"`
}

type identificacaoMP struct {
	Tipo   string `json:"type"`
	Numero string `json:"number"`
}

type meioMP struct {
	ID       string `json:"id"`
	Tipo     string `json:"type"`
	Token    string `json:"token,omitempty"`
	Parcelas int    `json:"installments,omitempty"`
}

type pagamentoPedidoMP struct {
	Valor  string `json:"amount"`
	Meio   meioMP `json:"payment_method"`
	Expira string `json:"expiration_time,omitempty"`
}

type pedidoDeOrderMP struct {
	Tipo              string    `json:"type"`
	ModoDeProcessar   string    `json:"processing_mode"`
	Total             string    `json:"total_amount"`
	ReferenciaExterna string    `json:"external_reference"`
	Pagador           pagadorMP `json:"payer"`
	Transacoes        struct {
		Pagamentos []pagamentoPedidoMP `json:"payments"`
	} `json:"transactions"`
}

type orderMP struct {
	ID                string `json:"id"`
	Status            string `json:"status"`
	StatusDetalhe     string `json:"status_detail"`
	ReferenciaExterna string `json:"external_reference"`
	Transacoes        struct {
		Pagamentos []struct {
			ID            string          `json:"id"`
			Status        string          `json:"status"`
			StatusDetalhe string          `json:"status_detail"`
			Pago          json.RawMessage `json:"paid_amount"`
			Expira        *time.Time      `json:"date_of_expiration"`
			Meio          struct {
				QRCode       string `json:"qr_code"`
				QRCodeBase64 string `json:"qr_code_base64"`
			} `json:"payment_method"`
		} `json:"payments"`
		Estornos []struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"refunds"`
	} `json:"transactions"`
}

// ---------- Cobrança ----------

// CobrarPix cria a order de Pix. O prazo vai como duração, contada a partir de agora: o Pix
// gerado depois da criação do pedido vence no mesmo instante que ele (RN-082).
func (m *MercadoPago) CobrarPix(ctx context.Context, c Cobranca) (Situacao, error) {
	restante := time.Until(c.ExpiraEm)
	if restante < time.Minute {
		return Situacao{}, domain.ErrPedidoNaoAguardaPagamento
	}
	pedido := m.pedidoDeOrder(c)
	pedido.Transacoes.Pagamentos = []pagamentoPedidoMP{{
		Valor: reais(c.ValorCentavos), Meio: meioMP{ID: "pix", Tipo: "bank_transfer"},
		Expira: fmt.Sprintf("PT%dM", int(restante/time.Minute)),
	}}
	return m.criarOrder(ctx, pedido, c.Chave)
}

// CobrarCartao cria a order do cartão. O número de parcelas é conferido antes pela loja
// (RN-085); quais saem sem juros é a conta do gateway que decide, pelo valor.
func (m *MercadoPago) CobrarCartao(ctx context.Context, c Cobranca, cartao Cartao) (Situacao, error) {
	pedido := m.pedidoDeOrder(c)
	pedido.Transacoes.Pagamentos = []pagamentoPedidoMP{{
		Valor: reais(c.ValorCentavos),
		Meio:  meioMP{ID: cartao.Meio, Tipo: "credit_card", Token: cartao.Token, Parcelas: cartao.Parcelas},
	}}
	return m.criarOrder(ctx, pedido, c.Chave)
}

func (m *MercadoPago) pedidoDeOrder(c Cobranca) pedidoDeOrderMP {
	nome, sobrenome, _ := strings.Cut(strings.TrimSpace(c.Pagador.Nome), " ")
	p := pedidoDeOrderMP{
		Tipo: "online", ModoDeProcessar: "automatic", Total: reais(c.ValorCentavos), ReferenciaExterna: c.Referencia,
		Pagador: pagadorMP{Email: c.Pagador.Email, PrimeiroNome: nome, Sobrenome: sobrenome},
	}
	if c.Pagador.CPF != "" {
		p.Pagador.Identificacao = &identificacaoMP{Tipo: "CPF", Numero: c.Pagador.CPF}
	}
	return p
}

func (m *MercadoPago) criarOrder(ctx context.Context, pedido pedidoDeOrderMP, chave uuid.UUID) (Situacao, error) {
	status, bruto, err := m.chamar(ctx, http.MethodPost, "/v1/orders", pedido, chave)
	if err != nil {
		return Situacao{}, err
	}
	switch status {
	case http.StatusCreated, http.StatusOK:
		return lerOrder(bruto)
	case http.StatusPaymentRequired:
		// Recusa do emissor: a order existe, com o motivo, dentro de "data". Não é erro da loja.
		var recusa struct {
			Data json.RawMessage `json:"data"`
		}
		if err := json.Unmarshal(bruto, &recusa); err != nil || len(recusa.Data) == 0 {
			return Situacao{}, fmt.Errorf("%w: recusa do mercado pago ilegível: %s", domain.ErrServicoIndisponivel, resumo(bruto))
		}
		return lerOrder(recusa.Data)
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		// O corpo é montado pela loja e conferido antes; o que sobra é o token do cartão vencido
		// ou já usado, que o formulário refaz numa nova tentativa.
		return Situacao{}, fmt.Errorf("%w: mercado pago recusou a cobrança (%d): %s", domain.ErrCartaoInvalido, status, resumo(bruto))
	default:
		return Situacao{}, fmt.Errorf("%w: mercado pago respondeu %d: %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
}

// Consultar lê a order.
func (m *MercadoPago) Consultar(ctx context.Context, orderID string) (Situacao, error) {
	status, bruto, err := m.chamar(ctx, http.MethodGet, "/v1/orders/"+url.PathEscape(orderID), nil, uuid.Nil)
	if err != nil {
		return Situacao{}, err
	}
	if status != http.StatusOK {
		return Situacao{}, fmt.Errorf("%w: consulta da order respondeu %d: %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	return lerOrder(bruto)
}

func lerOrder(bruto []byte) (Situacao, error) {
	var o orderMP
	if err := json.Unmarshal(bruto, &o); err != nil {
		return Situacao{}, fmt.Errorf("%w: order ilegível: %w", domain.ErrServicoIndisponivel, err)
	}
	s := Situacao{OrderID: o.ID, Referencia: o.ReferenciaExterna, Detalhe: o.StatusDetalhe}
	statusDaTransacao, detalhe := o.Status, o.StatusDetalhe
	if len(o.Transacoes.Pagamentos) > 0 {
		p := o.Transacoes.Pagamentos[0]
		s.TransacaoID, s.ExpiraEm = p.ID, p.Expira
		statusDaTransacao, detalhe = p.Status, p.StatusDetalhe
		if v, ok := centavos(p.Pago); ok && v > 0 {
			s.ValorClienteCentavos = &v
		}
		if p.Meio.QRCode != "" {
			s.Pix = &domain.CobrancaPix{CopiaECola: p.Meio.QRCode, QRBase64: p.Meio.QRCodeBase64}
		}
	}
	s.Detalhe = detalhe
	s.Situacao = situacaoDoMP(o.Status, o.StatusDetalhe, statusDaTransacao, detalhe)
	return s, nil
}

// situacaoDoMP traduz o estado da order para o da loja. O estorno é lido na order, porque o
// pagamento continua "processed" depois de estornado.
func situacaoDoMP(statusOrder, detalheOrder, status, detalhe string) domain.SituacaoPagamento {
	switch {
	case statusOrder == "refunded" || detalheOrder == "refunded":
		return domain.PagamentoEstornado
	case detalheOrder == "partially_refunded":
		return domain.PagamentoEstornadoParcial
	}
	switch status {
	case "processed", "charged_back":
		return domain.PagamentoAprovado
	case "failed":
		return domain.PagamentoRecusado
	case "expired":
		return domain.PagamentoExpirado
	case "canceled", "cancelled":
		return domain.PagamentoCancelado
	case "refunded":
		return domain.PagamentoEstornado
	}
	// action_required (Pix esperando), processing (cartão em análise), created.
	return domain.PagamentoPendente
}

// ---------- Taxa e líquido ----------

type pagamentoLegadoMP struct {
	ID       int64           `json:"id"`
	Valor    json.RawMessage `json:"transaction_amount"`
	Detalhes struct {
		Liquido json.RawMessage `json:"net_received_amount"`
	} `json:"transaction_details"`
	Estornos []struct {
		Cobrancas []struct {
			Valor json.RawMessage `json:"amount"`
		} `json:"charges_details"`
	} `json:"refunds"`
	ReferenciaExterna string `json:"external_reference"`
}

// Valores lê o pagamento pela referência externa. A API de Orders não traz a taxa; a de
// pagamentos traz. A taxa é o valor menos o líquido: a lista de taxas do pagamento nem sempre
// tem todas as parcelas da cobrança (conferido no sandbox em 22/11). A taxa devolvida é a soma
// do que cada estorno devolveu à loja.
func (m *MercadoPago) Valores(ctx context.Context, referencia string) (Valores, error) {
	status, bruto, err := m.chamar(ctx, http.MethodGet, "/v1/payments/search?external_reference="+url.QueryEscape(referencia), nil, uuid.Nil)
	if err != nil {
		return Valores{}, err
	}
	var busca struct {
		Resultados []pagamentoLegadoMP `json:"results"`
	}
	if status != http.StatusOK || json.Unmarshal(bruto, &busca) != nil || len(busca.Resultados) == 0 {
		return Valores{}, fmt.Errorf("%w: pagamento %s não achado na busca (%d)", domain.ErrServicoIndisponivel, referencia, status)
	}
	// A busca não traz os estornos com o detalhe da taxa; a leitura do pagamento traz.
	status, bruto, err = m.chamar(ctx, http.MethodGet, "/v1/payments/"+strconv.FormatInt(busca.Resultados[0].ID, 10), nil, uuid.Nil)
	if err != nil {
		return Valores{}, err
	}
	var p pagamentoLegadoMP
	if status != http.StatusOK || json.Unmarshal(bruto, &p) != nil {
		return Valores{}, fmt.Errorf("%w: leitura do pagamento respondeu %d", domain.ErrServicoIndisponivel, status)
	}
	valor, ok1 := centavos(p.Valor)
	liquido, ok2 := centavos(p.Detalhes.Liquido)
	if !ok1 || !ok2 {
		return Valores{}, fmt.Errorf("%w: valores do pagamento ilegíveis", domain.ErrServicoIndisponivel)
	}
	v := Valores{TaxaCentavos: max(valor-liquido, 0), LiquidoCentavos: liquido}
	for _, e := range p.Estornos {
		for _, c := range e.Cobrancas {
			if d, ok := centavos(c.Valor); ok {
				v.TaxaDevolvidaCentavos += d
			}
		}
	}
	return v, nil
}

// ---------- Estorno ----------

// Estornar pede o estorno da transação. Sem valor, devolve tudo o que resta.
func (m *MercadoPago) Estornar(ctx context.Context, orderID, transacaoID string, valorCentavos *int64, chave uuid.UUID) (EstornoFeito, error) {
	var corpo any
	if valorCentavos != nil {
		corpo = map[string]any{"transactions": []map[string]string{{"id": transacaoID, "amount": reais(*valorCentavos)}}}
	}
	status, bruto, err := m.chamar(ctx, http.MethodPost, "/v1/orders/"+url.PathEscape(orderID)+"/refund", corpo, chave)
	if err != nil {
		return EstornoFeito{}, err
	}
	if status != http.StatusCreated && status != http.StatusOK {
		// Recusa do gateway (prazo vencido, saldo insuficiente na conta): o estorno fica como falho
		// e o admin resolve por fora (RN-083).
		return EstornoFeito{Situacao: domain.EstornoFalhou}, fmt.Errorf("mercado pago recusou o estorno (%d): %s", status, resumo(bruto))
	}
	var o struct {
		Transacoes struct {
			Estornos []struct {
				ID     string `json:"id"`
				Status string `json:"status"`
			} `json:"refunds"`
		} `json:"transactions"`
	}
	if err := json.Unmarshal(bruto, &o); err != nil || len(o.Transacoes.Estornos) == 0 {
		return EstornoFeito{}, fmt.Errorf("%w: resposta do estorno ilegível: %s", domain.ErrServicoIndisponivel, resumo(bruto))
	}
	// O último da lista é o que acabou de ser pedido.
	e := o.Transacoes.Estornos[len(o.Transacoes.Estornos)-1]
	feito := EstornoFeito{ID: e.ID, Situacao: domain.EstornoSolicitado}
	switch e.Status {
	case "processed":
		feito.Situacao = domain.EstornoConcluido
	case "failed":
		feito.Situacao = domain.EstornoFalhou
	}
	return feito, nil
}

// ---------- Contestação ----------

// ReferenciaDaContestacao lê a contestação e devolve a referência externa do pagamento dela.
func (m *MercadoPago) ReferenciaDaContestacao(ctx context.Context, contestacaoID string) (string, error) {
	status, bruto, err := m.chamar(ctx, http.MethodGet, "/v1/chargebacks/"+url.PathEscape(contestacaoID), nil, uuid.Nil)
	if err != nil {
		return "", err
	}
	var c struct {
		Pagamentos []int64 `json:"payments"`
	}
	if status != http.StatusOK || json.Unmarshal(bruto, &c) != nil || len(c.Pagamentos) == 0 {
		return "", fmt.Errorf("%w: contestação %s respondeu %d", domain.ErrServicoIndisponivel, contestacaoID, status)
	}
	status, bruto, err = m.chamar(ctx, http.MethodGet, "/v1/payments/"+strconv.FormatInt(c.Pagamentos[0], 10), nil, uuid.Nil)
	if err != nil {
		return "", err
	}
	var p pagamentoLegadoMP
	if status != http.StatusOK || json.Unmarshal(bruto, &p) != nil {
		return "", fmt.Errorf("%w: pagamento da contestação respondeu %d", domain.ErrServicoIndisponivel, status)
	}
	return p.ReferenciaExterna, nil
}

// ---------- Aviso (webhook) ----------

// ConferirAviso confere a assinatura x-signature do Mercado Pago (RN-081): HMAC-SHA256 do
// manifesto "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" com a assinatura secreta. O id
// alfanumérico entra em minúsculas, como manda a documentação deles.
func (m *MercadoPago) ConferirAviso(cabecalhos http.Header, consulta map[string]string, corpo []byte) (Aviso, error) {
	if m.cfg.SegredoDoAviso == "" {
		return Aviso{}, fmt.Errorf("%w: MERCADOPAGO_WEBHOOK_SECRET não configurado", domain.ErrAssinaturaInvalida)
	}
	var ts, v1 string
	for _, parte := range strings.Split(cabecalhos.Get("x-signature"), ",") {
		chave, valor, _ := strings.Cut(strings.TrimSpace(parte), "=")
		switch chave {
		case "ts":
			ts = valor
		case "v1":
			v1 = valor
		}
	}
	dataID := consulta["data.id"]
	var aviso struct {
		ID     json.RawMessage `json:"id"`
		Tipo   string          `json:"type"`
		Acao   string          `json:"action"`
		Criado string          `json:"date_created"`
		Data   struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(corpo, &aviso); err != nil {
		return Aviso{}, fmt.Errorf("%w: corpo ilegível", domain.ErrAssinaturaInvalida)
	}
	if dataID == "" {
		dataID = aviso.Data.ID
	}
	if ts == "" || v1 == "" || dataID == "" {
		return Aviso{}, fmt.Errorf("%w: faltam ts, v1 ou data.id", domain.ErrAssinaturaInvalida)
	}
	manifesto := fmt.Sprintf("id:%s;request-id:%s;ts:%s;", idDoManifesto(dataID), cabecalhos.Get("x-request-id"), ts)
	mac := hmac.New(sha256.New, []byte(m.cfg.SegredoDoAviso))
	mac.Write([]byte(manifesto))
	esperado := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(esperado), []byte(strings.ToLower(v1))) {
		return Aviso{}, domain.ErrAssinaturaInvalida
	}

	tipo := strings.ToLower(aviso.Tipo)
	if tipo == "" {
		tipo = strings.ToLower(consulta["type"])
	}
	if strings.Contains(tipo, "chargeback") {
		tipo = domain.AvisoDeContestacao
	}
	// O id do evento descarta o aviso repetido (RN-081). Sem id no corpo, o próprio corpo
	// identifica: a nova tentativa do mesmo aviso chega igual.
	eventoID := strings.Trim(string(aviso.ID), `"`)
	if eventoID == "" || eventoID == "null" {
		soma := sha256.Sum256(corpo)
		eventoID = hex.EncodeToString(soma[:])
	}
	return Aviso{EventoID: tipo + ":" + eventoID, Tipo: tipo, RecursoID: dataID}, nil
}

func idDoManifesto(id string) string {
	for _, r := range id {
		if !unicode.IsDigit(r) {
			return strings.ToLower(id)
		}
	}
	return id
}

// ---------- Transporte ----------

func (m *MercadoPago) chamar(ctx context.Context, metodo, caminho string, corpo any, chave uuid.UUID) (int, []byte, error) {
	if m.cfg.Token == "" {
		return 0, nil, fmt.Errorf("%w: MERCADOPAGO_ACCESS_TOKEN não configurado", domain.ErrServicoIndisponivel)
	}
	var leitor io.Reader
	if corpo != nil {
		bruto, err := json.Marshal(corpo)
		if err != nil {
			return 0, nil, fmt.Errorf("montar a chamada ao mercado pago: %w", err)
		}
		leitor = bytes.NewReader(bruto)
	}
	requisicao, err := http.NewRequestWithContext(ctx, metodo, m.cfg.Endereco+caminho, leitor)
	if err != nil {
		return 0, nil, fmt.Errorf("montar a chamada ao mercado pago: %w", err)
	}
	requisicao.Header.Set("Accept", "application/json")
	requisicao.Header.Set("Authorization", "Bearer "+m.cfg.Token)
	if corpo != nil || metodo == http.MethodPost {
		requisicao.Header.Set("Content-Type", "application/json")
	}
	if chave != uuid.Nil {
		requisicao.Header.Set("X-Idempotency-Key", chave.String())
	}
	resposta, err := m.cliente.Do(requisicao)
	if err != nil {
		return 0, nil, fmt.Errorf("%w: mercado pago: %w", domain.ErrServicoIndisponivel, err)
	}
	defer resposta.Body.Close()
	bruto, err := io.ReadAll(io.LimitReader(resposta.Body, tamanhoMaximoDaResposta))
	if err != nil {
		return 0, nil, fmt.Errorf("%w: ler a resposta do mercado pago: %w", domain.ErrServicoIndisponivel, err)
	}
	if resposta.StatusCode >= 500 {
		return 0, nil, fmt.Errorf("%w: mercado pago respondeu %d: %s", domain.ErrServicoIndisponivel, resposta.StatusCode, resumo(bruto))
	}
	return resposta.StatusCode, bruto, nil
}

// reais escreve centavos como o Mercado Pago lê: "120.00". Sem float.
func reais(c int64) string { return fmt.Sprintf("%d.%02d", c/100, c%100) }

// centavos lê um valor em reais, em texto ("120.00") ou número (110.99), sem passar por float.
// Mais de duas casas é arredondado para o centavo mais próximo: a taxa do gateway pode vir assim.
func centavos(bruto json.RawMessage) (int64, bool) {
	texto := strings.Trim(strings.TrimSpace(string(bruto)), `"`)
	if texto == "" || texto == "null" {
		return 0, false
	}
	negativo := strings.HasPrefix(texto, "-")
	texto = strings.TrimPrefix(texto, "-")
	inteiro, fracao, _ := strings.Cut(texto, ".")
	fracao += "000"
	r, err1 := strconv.ParseInt(inteiro, 10, 64)
	f, err2 := strconv.ParseInt(fracao[:3], 10, 64)
	if err1 != nil || err2 != nil {
		return 0, false
	}
	valor := r*100 + (f+5)/10
	if negativo {
		valor = -valor
	}
	return valor, true
}

func resumo(bruto []byte) string {
	const limite = 300
	if len(bruto) > limite {
		return string(bruto[:limite]) + "…"
	}
	return string(bruto)
}

// O compilador confere que o cliente cumpre a interface.
var _ Gateway = (*MercadoPago)(nil)
