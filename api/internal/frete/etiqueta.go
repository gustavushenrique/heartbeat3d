package frete

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Etiquetador compra e acompanha a etiqueta de envio (RN-162, RN-163). A compra tem três passos no
// Melhor Envio, e cada um é uma chamada: quem usa grava o resultado de cada passo antes do próximo,
// para continuar de onde parou se um falhar.
type Etiquetador interface {
	// ColocarNoCarrinho cria o envio no carrinho do Melhor Envio e devolve o id, o protocolo e o
	// preço cotado.
	ColocarNoCarrinho(ctx context.Context, e EnvioParaEtiqueta) (EnvioNoCarrinho, error)
	// TirarDoCarrinho apaga o envio ainda não pago, quando o admin troca a caixa ou o peso.
	TirarDoCarrinho(ctx context.Context, envioID string) error
	// Comprar paga o envio com o saldo da conta. Sem saldo, devolve domain.ErrSaldoInsuficiente.
	Comprar(ctx context.Context, envioID string) error
	// Gerar pede a geração da etiqueta, que o Melhor Envio faz em segundos, fora da chamada.
	Gerar(ctx context.Context, envioID string) error
	// Consultar devolve o código de rastreio, o preço e as datas do envio.
	Consultar(ctx context.Context, envioID string) (domain.SituacaoDoEnvio, error)
	// LinkDeImpressao devolve o endereço do PDF da etiqueta.
	LinkDeImpressao(ctx context.Context, envioID string) (string, error)
}

// Quem gera a etiqueta é o admin, que pode esperar mais que o cliente no carrinho.
const prazoDaEtiqueta = 20 * time.Second

// EnvioParaEtiqueta é o que a etiqueta leva: o serviço que o cliente escolheu, quem envia, quem
// recebe, o que vai dentro (a declaração de conteúdo da pessoa física, RN-176) e a caixa (RN-177).
type EnvioParaEtiqueta struct {
	// ServicoID é o id do serviço no Melhor Envio (1 PAC, 2 SEDEX...), tirado da opção de frete.
	ServicoID      int
	Remetente      domain.RemetenteDaLoja
	Destinatario   Destinatario
	Itens          []ItemDeclarado
	LarguraMm      int32
	AlturaMm       int32
	ProfundidadeMm int32
	PesoG          int32
	// ValorDeclaradoCentavos é o seguro: o que a loja perde se o pacote sumir.
	ValorDeclaradoCentavos int64
	// Etiqueta é o número do pedido, que aparece no painel do Melhor Envio ("#0014").
	Etiqueta string
}

// Destinatario é quem recebe, com o endereço de entrega do pedido.
type Destinatario struct {
	Nome        string
	CPF         string
	Telefone    string
	Email       string
	CEP         string
	Logradouro  string
	Numero      string
	Complemento string
	Bairro      string
	Cidade      string
	UF          string
}

// ItemDeclarado é uma linha da declaração de conteúdo.
type ItemDeclarado struct {
	Nome                  string
	Quantidade            int32
	ValorUnitarioCentavos int64
}

// EnvioNoCarrinho é o envio criado no carrinho do Melhor Envio.
type EnvioNoCarrinho struct {
	ID            string
	Protocolo     string
	CustoCentavos *int64
}

// ServicoDaOpcao tira o id do serviço do Melhor Envio do id da opção de frete ("me-2" → 2).
func ServicoDaOpcao(opcaoID string) (int, bool) {
	numero, ok := strings.CutPrefix(opcaoID, prefixoDoID)
	if !ok {
		return 0, false
	}
	id, err := strconv.Atoi(numero)
	return id, err == nil && id > 0
}

type pessoaDoEnvio struct {
	Nome        string `json:"name"`
	Telefone    string `json:"phone"`
	Email       string `json:"email"`
	Documento   string `json:"document"`
	Endereco    string `json:"address"`
	Complemento string `json:"complement"`
	Numero      string `json:"number"`
	Bairro      string `json:"district"`
	Cidade      string `json:"city"`
	Pais        string `json:"country_id"`
	CEP         string `json:"postal_code"`
	UF          string `json:"state_abbr"`
	Nota        string `json:"note"`
}

type produtoDoEnvio struct {
	Nome          string  `json:"name"`
	Quantidade    int32   `json:"quantity"`
	ValorUnitario decimal `json:"unitary_value"`
}

type volumeDoEnvio struct {
	Altura      int32   `json:"height"`
	Largura     int32   `json:"width"`
	Comprimento int32   `json:"length"`
	Peso        decimal `json:"weight"`
}

type marcaDoEnvio struct {
	Tag string  `json:"tag"`
	URL *string `json:"url"`
}

type opcoesDoEnvio struct {
	Seguro             decimal        `json:"insurance_value"`
	AvisoDeRecebimento bool           `json:"receipt"`
	MaoPropria         bool           `json:"own_hand"`
	Reversa            bool           `json:"reverse"`
	NaoComercial       bool           `json:"non_commercial"`
	Plataforma         string         `json:"platform"`
	Marcas             []marcaDoEnvio `json:"tags"`
}

type pedidoDoCarrinho struct {
	Servico  int              `json:"service"`
	De       pessoaDoEnvio    `json:"from"`
	Para     pessoaDoEnvio    `json:"to"`
	Produtos []produtoDoEnvio `json:"products"`
	Volumes  []volumeDoEnvio  `json:"volumes"`
	Opcoes   opcoesDoEnvio    `json:"options"`
}

// envioDoMelhorEnvio é o envio como o Melhor Envio devolve no carrinho e na consulta. O preço vem
// como número JSON (18.74) e as datas como "2026-11-23 01:03:37", em UTC (conferido no sandbox em
// 22/11/2026).
type envioDoMelhorEnvio struct {
	ID         string          `json:"id"`
	Protocolo  string          `json:"protocol"`
	Preco      json.RawMessage `json:"price"`
	Rastreio   *string         `json:"tracking"`
	GeradaEm   *string         `json:"generated_at"`
	PostadaEm  *string         `json:"posted_at"`
	EntregueEm *string         `json:"delivered_at"`
}

// ColocarNoCarrinho cria o envio (POST /api/v2/me/cart). A loja é pessoa física: a etiqueta vai
// com declaração de conteúdo, sem nota (RN-176, PN-088).
func (m *MelhorEnvio) ColocarNoCarrinho(ctx context.Context, e EnvioParaEtiqueta) (EnvioNoCarrinho, error) {
	r, d := e.Remetente, e.Destinatario
	pedido := pedidoDoCarrinho{
		Servico: e.ServicoID,
		De: pessoaDoEnvio{
			Nome: r.Nome, Telefone: r.Telefone, Email: r.Email, Documento: r.CPF, Endereco: r.Logradouro,
			Complemento: r.Complemento, Numero: r.Numero, Bairro: r.Bairro, Cidade: r.Cidade, Pais: "BR", CEP: r.CEP, UF: r.UF,
		},
		Para: pessoaDoEnvio{
			Nome: d.Nome, Telefone: d.Telefone, Email: d.Email, Documento: d.CPF, Endereco: d.Logradouro,
			Complemento: d.Complemento, Numero: d.Numero, Bairro: d.Bairro, Cidade: d.Cidade, Pais: "BR", CEP: d.CEP, UF: d.UF,
		},
		Volumes: []volumeDoEnvio{{
			// Centímetros inteiros arredondados para cima, como na cotação: a caixa não encolhe.
			Altura: cm(e.AlturaMm), Largura: cm(e.LarguraMm), Comprimento: cm(e.ProfundidadeMm), Peso: quilos(e.PesoG),
		}},
		Opcoes: opcoesDoEnvio{
			Seguro: reais(e.ValorDeclaradoCentavos), NaoComercial: true, Plataforma: "Heartbeat 3D",
			Marcas: []marcaDoEnvio{{Tag: e.Etiqueta}},
		},
	}
	for _, i := range e.Itens {
		pedido.Produtos = append(pedido.Produtos, produtoDoEnvio{Nome: i.Nome, Quantidade: i.Quantidade, ValorUnitario: reais(i.ValorUnitarioCentavos)})
	}
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodPost, "/api/v2/me/cart", pedido)
	if err != nil {
		return EnvioNoCarrinho{}, err
	}
	if status != http.StatusOK && status != http.StatusCreated {
		return EnvioNoCarrinho{}, fmt.Errorf("%w: melhor envio recusou o envio (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	var envio envioDoMelhorEnvio
	if err := json.Unmarshal(bruto, &envio); err != nil || envio.ID == "" {
		return EnvioNoCarrinho{}, fmt.Errorf("%w: resposta do carrinho ilegível: %s", domain.ErrServicoIndisponivel, resumo(bruto))
	}
	resultado := EnvioNoCarrinho{ID: envio.ID, Protocolo: envio.Protocolo}
	if custo, ok := centavos(envio.Preco); ok {
		resultado.CustoCentavos = &custo
	}
	return resultado, nil
}

// TirarDoCarrinho apaga o envio do carrinho (DELETE /api/v2/me/cart/:id). Envio que já não está lá
// conta como apagado.
func (m *MelhorEnvio) TirarDoCarrinho(ctx context.Context, envioID string) error {
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodDelete, "/api/v2/me/cart/"+envioID, nil)
	if err != nil {
		return err
	}
	if status >= 300 && status != http.StatusNotFound {
		return fmt.Errorf("%w: melhor envio não tirou o envio do carrinho (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	return nil
}

type compraDoMelhorEnvio struct {
	Compra struct {
		Status string `json:"status"`
	} `json:"purchase"`
}

// Comprar paga o envio com o saldo (POST /api/v2/me/shipment/checkout). A compra que não volta
// "paid" é tratada como falta de saldo (RN-178): sem saldo, o Melhor Envio deixa a compra pendente
// esperando outro pagamento, e a loja não paga etiqueta por outro meio. TODO(decisão): conferir na
// conta de produção a resposta exata da falta de saldo (PT-070).
func (m *MelhorEnvio) Comprar(ctx context.Context, envioID string) error {
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodPost, "/api/v2/me/shipment/checkout", map[string][]string{"orders": {envioID}})
	if err != nil {
		return err
	}
	texto := strings.ToLower(string(bruto))
	if status >= 300 {
		if strings.Contains(texto, "saldo") || strings.Contains(texto, "balance") {
			return domain.ErrSaldoInsuficiente
		}
		return fmt.Errorf("%w: melhor envio recusou a compra (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	var compra compraDoMelhorEnvio
	if err := json.Unmarshal(bruto, &compra); err != nil {
		return fmt.Errorf("%w: resposta da compra ilegível: %s", domain.ErrServicoIndisponivel, resumo(bruto))
	}
	if compra.Compra.Status != "paid" {
		return domain.ErrSaldoInsuficiente
	}
	return nil
}

// Gerar pede a etiqueta (POST /api/v2/me/shipment/generate). O Melhor Envio só confirma que
// recebeu o pedido: o código de rastreio aparece na consulta segundos depois.
func (m *MelhorEnvio) Gerar(ctx context.Context, envioID string) error {
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodPost, "/api/v2/me/shipment/generate", map[string][]string{"orders": {envioID}})
	if err != nil {
		return err
	}
	if status >= 300 {
		return fmt.Errorf("%w: melhor envio não gerou a etiqueta (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	return nil
}

// Consultar lê o envio (GET /api/v2/me/orders/:id). É daqui que saem o código de rastreio e as
// datas: a rota de rastreio em lote demorou a refletir a geração no sandbox.
func (m *MelhorEnvio) Consultar(ctx context.Context, envioID string) (domain.SituacaoDoEnvio, error) {
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodGet, "/api/v2/me/orders/"+envioID, nil)
	if err != nil {
		return domain.SituacaoDoEnvio{}, err
	}
	if status != http.StatusOK {
		return domain.SituacaoDoEnvio{}, fmt.Errorf("%w: melhor envio não achou o envio (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	var envio envioDoMelhorEnvio
	if err := json.Unmarshal(bruto, &envio); err != nil {
		return domain.SituacaoDoEnvio{}, fmt.Errorf("%w: resposta da consulta ilegível: %s", domain.ErrServicoIndisponivel, resumo(bruto))
	}
	s := domain.SituacaoDoEnvio{GeradaEm: dataDoMelhorEnvio(envio.GeradaEm), PostadaEm: dataDoMelhorEnvio(envio.PostadaEm), EntregueEm: dataDoMelhorEnvio(envio.EntregueEm)}
	if envio.Rastreio != nil {
		s.CodigoRastreio = strings.TrimSpace(*envio.Rastreio)
	}
	if custo, ok := centavos(envio.Preco); ok {
		s.CustoCentavos = &custo
	}
	return s, nil
}

// LinkDeImpressao pede o PDF da etiqueta (POST /api/v2/me/shipment/print). O link é do Melhor
// Envio e abre sem login.
func (m *MelhorEnvio) LinkDeImpressao(ctx context.Context, envioID string) (string, error) {
	status, bruto, err := m.chamar(ctx, prazoDaEtiqueta, http.MethodPost, "/api/v2/me/shipment/print", map[string]any{"mode": "public", "orders": []string{envioID}})
	if err != nil {
		return "", err
	}
	var resposta struct {
		URL string `json:"url"`
	}
	if status != http.StatusOK || json.Unmarshal(bruto, &resposta) != nil || resposta.URL == "" {
		return "", fmt.Errorf("%w: melhor envio não devolveu o link da etiqueta (%d): %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}
	return resposta.URL, nil
}

// dataDoMelhorEnvio lê "2026-11-23 01:03:37" como UTC. Data ausente ou ilegível vira nula: o
// evento só entra quando a data existe.
func dataDoMelhorEnvio(texto *string) *time.Time {
	if texto == nil || *texto == "" {
		return nil
	}
	t, err := time.ParseInLocation(time.DateTime, *texto, time.UTC)
	if err != nil {
		return nil
	}
	return &t
}
