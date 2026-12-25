// Package frete cota o envio numa transportadora ou num agregador (RN-160). Hoje o provedor é o
// Melhor Envio (PN-062); quem cota depende só da interface Cotador, e o provedor pode ser
// trocado sem mexer no carrinho.
package frete

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Cotador cota os pacotes de um carrinho de um CEP de origem para um de destino. Devolve só as
// entregas: a retirada e o frete grátis são regra da loja, aplicada por quem chama (RN-159,
// RN-161). A origem é o CEP do remetente da configuração (RN-176).
type Cotador interface {
	Cotar(ctx context.Context, cepOrigem, cepDestino string, pacotes []domain.Pacote) ([]domain.OpcaoDeFrete, error)
}

const (
	// Quem espera é uma pessoa no carrinho: passou disso, a tela oferece tentar de novo.
	prazoDaCotacao          = 8 * time.Second
	tamanhoMaximoDaResposta = 256 * 1024
	// Prefixo do id da opção. O id do serviço do Melhor Envio sozinho ("1") não diz de onde veio.
	prefixoDoID = "me-"
)

// ConfigMelhorEnvio é o que o cliente precisa para falar com a API.
type ConfigMelhorEnvio struct {
	// Endereco é a base da API: o sandbox no desenvolvimento, a de produção perto do lançamento.
	Endereco string
	// Token é o token do painel, com permissão de cotação (shipping-calculate). Vazio, toda
	// cotação responde ErrServicoIndisponivel, e a API sobe mesmo assim.
	Token string
	// UserAgent é exigido pelo Melhor Envio: nome da aplicação e e-mail de contato técnico.
	UserAgent string
	// Servicos são os ids dos serviços oferecidos (PAC 1, SEDEX 2, Jadlog .Package 3, ...).
	Servicos []int
}

// MelhorEnvio é o cliente da cotação por produtos (POST /api/v2/me/shipment/calculate) e da
// etiqueta (etiqueta.go). O prazo é de cada chamada: quem cota é uma pessoa no carrinho, e quem
// gera a etiqueta pode esperar mais.
type MelhorEnvio struct {
	cfg     ConfigMelhorEnvio
	cliente *http.Client
}

// NewMelhorEnvio recebe a configuração já validada.
func NewMelhorEnvio(cfg ConfigMelhorEnvio) *MelhorEnvio {
	cfg.Endereco = strings.TrimRight(cfg.Endereco, "/")
	return &MelhorEnvio{cfg: cfg, cliente: &http.Client{}}
}

// chamar faz uma requisição autenticada e devolve o status e o corpo, limitado. Falha de rede ou
// de leitura vira ErrServicoIndisponivel; o status fica para quem chama interpretar.
func (m *MelhorEnvio) chamar(ctx context.Context, prazo time.Duration, metodo, caminho string, corpo any) (int, []byte, error) {
	if m.cfg.Token == "" {
		return 0, nil, fmt.Errorf("%w: MELHORENVIO_TOKEN não configurado", domain.ErrServicoIndisponivel)
	}
	ctx, cancelar := context.WithTimeout(ctx, prazo)
	defer cancelar()
	var leitor io.Reader
	if corpo != nil {
		bruto, err := json.Marshal(corpo)
		if err != nil {
			return 0, nil, fmt.Errorf("montar a chamada ao melhor envio: %w", err)
		}
		leitor = bytes.NewReader(bruto)
	}
	requisicao, err := http.NewRequestWithContext(ctx, metodo, m.cfg.Endereco+caminho, leitor)
	if err != nil {
		return 0, nil, fmt.Errorf("montar a chamada ao melhor envio: %w", err)
	}
	requisicao.Header.Set("Accept", "application/json")
	requisicao.Header.Set("Content-Type", "application/json")
	requisicao.Header.Set("Authorization", "Bearer "+m.cfg.Token)
	requisicao.Header.Set("User-Agent", m.cfg.UserAgent)

	resposta, err := m.cliente.Do(requisicao)
	if err != nil {
		return 0, nil, fmt.Errorf("%w: melhor envio: %w", domain.ErrServicoIndisponivel, err)
	}
	defer resposta.Body.Close()
	bruto, err := io.ReadAll(io.LimitReader(resposta.Body, tamanhoMaximoDaResposta))
	if err != nil {
		return 0, nil, fmt.Errorf("%w: ler a resposta do melhor envio: %w", domain.ErrServicoIndisponivel, err)
	}
	return resposta.StatusCode, bruto, nil
}

// decimal é um número que vai no JSON sem passar por float: dinheiro e peso nunca são float no
// projeto, nem na hora de sair para um serviço externo.
type decimal string

func (d decimal) MarshalJSON() ([]byte, error) { return []byte(d), nil }

type produtoCotado struct {
	ID             string  `json:"id"`
	Largura        int32   `json:"width"`
	Altura         int32   `json:"height"`
	Comprimento    int32   `json:"length"`
	Peso           decimal `json:"weight"`
	ValorDeclarado decimal `json:"insurance_value"`
	Quantidade     int32   `json:"quantity"`
}

type pedidoDeCotacao struct {
	De       cepDoPedido     `json:"from"`
	Para     cepDoPedido     `json:"to"`
	Produtos []produtoCotado `json:"products"`
	Opcoes   struct {
		AvisoDeRecebimento bool `json:"receipt"`
		MaoPropria         bool `json:"own_hand"`
	} `json:"options"`
	Servicos string `json:"services"`
}

type cepDoPedido struct {
	CEP string `json:"postal_code"`
}

type servicoCotado struct {
	ID   int    `json:"id"`
	Nome string `json:"name"`
	// O preço vem como texto ("37.79"); custom_price já tem as taxas e os descontos da conta,
	// e é o que a documentação manda usar.
	Preco     json.RawMessage `json:"custom_price"`
	Prazo     int32           `json:"custom_delivery_time"`
	Erro      string          `json:"error"`
	Companhia struct {
		Nome string `json:"name"`
	} `json:"company"`
}

// Cotar pede a cotação ao Melhor Envio. Serviço que não atende o trecho volta com "error" e é
// deixado de fora; sem nenhum, a lista sai vazia e a loja oferece só a retirada.
func (m *MelhorEnvio) Cotar(ctx context.Context, cepOrigem, cepDestino string, pacotes []domain.Pacote) ([]domain.OpcaoDeFrete, error) {
	status, bruto, err := m.chamar(ctx, prazoDaCotacao, http.MethodPost, "/api/v2/me/shipment/calculate", m.montarPedido(cepOrigem, cepDestino, pacotes))
	if err != nil {
		return nil, err
	}
	switch {
	case status == http.StatusUnprocessableEntity && strings.Contains(string(bruto), "to.postal_code"):
		// O destino é o único dado que vem do cliente; o resto é nosso e já foi conferido.
		return nil, domain.ErrCEPInvalido
	case status != http.StatusOK:
		return nil, fmt.Errorf("%w: melhor envio respondeu %d: %s", domain.ErrServicoIndisponivel, status, resumo(bruto))
	}

	var servicos []servicoCotado
	if err := json.Unmarshal(bruto, &servicos); err != nil {
		return nil, fmt.Errorf("%w: resposta do melhor envio ilegível: %w", domain.ErrServicoIndisponivel, err)
	}
	opcoes := make([]domain.OpcaoDeFrete, 0, len(servicos))
	for _, s := range servicos {
		if s.Erro != "" {
			slog.DebugContext(ctx, "serviço de frete sem cotação para o trecho", "servico", s.ID, "motivo", s.Erro)
			continue
		}
		valor, ok := centavos(s.Preco)
		if !ok {
			slog.WarnContext(ctx, "preço do frete ilegível, serviço deixado de fora", "servico", s.ID, "preco", string(s.Preco))
			continue
		}
		prazo := s.Prazo
		opcoes = append(opcoes, domain.OpcaoDeFrete{
			ID: prefixoDoID + strconv.Itoa(s.ID), Transportadora: s.Companhia.Nome, Nome: s.Nome,
			PrazoDias: &prazo, ValorCentavos: valor,
		})
	}
	if len(opcoes) == 0 && len(servicos) > 0 {
		// Nenhum serviço atende: a loja oferece só a retirada. Se acontece com todo CEP, o mais
		// provável é a origem (CEP geral de cidade é recusado pelas transportadoras).
		slog.WarnContext(ctx, "nenhum serviço de frete atende o trecho", "origem", cepOrigem, "destino", cepDestino)
	}
	return opcoes, nil
}

func (m *MelhorEnvio) montarPedido(cepOrigem, cepDestino string, pacotes []domain.Pacote) pedidoDeCotacao {
	servicos := make([]string, 0, len(m.cfg.Servicos))
	for _, s := range m.cfg.Servicos {
		servicos = append(servicos, strconv.Itoa(s))
	}
	pedido := pedidoDeCotacao{
		De: cepDoPedido{CEP: cepOrigem}, Para: cepDoPedido{CEP: cepDestino},
		Servicos: strings.Join(servicos, ","),
	}
	for _, p := range pacotes {
		e := p.Embalagem
		pedido.Produtos = append(pedido.Produtos, produtoCotado{
			ID: p.Ref,
			// A API recebe centímetros inteiros: arredonda para cima, porque a caixa não encolhe.
			Largura: cm(e.LarguraMm), Altura: cm(e.AlturaMm), Comprimento: cm(e.ProfundidadeMm),
			Peso:           quilos(e.PesoG),
			ValorDeclarado: reais(p.ValorDeclaradoCentavos),
			Quantidade:     p.Quantidade,
		})
	}
	return pedido
}

func cm(mm int32) int32 { return (mm + 9) / 10 }

// quilos escreve gramas como quilos com três casas ("0.250"), sem float.
func quilos(g int32) decimal { return decimal(fmt.Sprintf("%d.%03d", g/1000, g%1000)) }

// reais escreve centavos como reais com duas casas ("99.90"), sem float.
func reais(c int64) decimal { return decimal(fmt.Sprintf("%d.%02d", c/100, c%100)) }

// centavos lê um valor em reais ("37.79", "37.7" ou 37.79) sem passar por float.
func centavos(bruto json.RawMessage) (int64, bool) {
	texto := strings.Trim(strings.TrimSpace(string(bruto)), `"`)
	if texto == "" || texto == "null" {
		return 0, false
	}
	reais, fracao, _ := strings.Cut(texto, ".")
	if len(fracao) > 2 {
		// Mais de duas casas não existe em reais; o que sobrar é descartado para cima, para a
		// loja não cobrar menos do que vai pagar pela etiqueta.
		resto := strings.TrimRight(fracao[2:], "0")
		fracao = fracao[:2]
		if resto != "" {
			valor, ok := centavos(json.RawMessage(reais + "." + fracao))
			return valor + 1, ok
		}
	}
	fracao = (fracao + "00")[:2]
	r, err1 := strconv.ParseInt(reais, 10, 64)
	f, err2 := strconv.ParseInt(fracao, 10, 64)
	if err1 != nil || err2 != nil || r < 0 {
		return 0, false
	}
	return r*100 + f, true
}

// resumo corta a resposta de erro para caber no log sem despejar a página inteira.
func resumo(bruto []byte) string {
	const limite = 300
	if len(bruto) > limite {
		return string(bruto[:limite]) + "…"
	}
	return string(bruto)
}
