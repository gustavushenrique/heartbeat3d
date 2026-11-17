// Package cep consulta o endereço de um CEP num serviço público (RN-025). É ajuda de
// preenchimento, e não validação: CEP não encontrado ou serviço fora do ar não impedem
// ninguém de salvar um endereço.
package cep

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Endereco é o que o serviço sabe de um CEP. CEP único de cidade pequena volta sem rua e sem
// bairro: os campos vêm vazios.
type Endereco struct {
	CEP        string
	Logradouro string
	Bairro     string
	Cidade     string
	UF         string
}

// Consulta busca o endereço de um CEP de 8 dígitos. Devolve ErrCEPNaoEncontrado quando o
// serviço não conhece o CEP, e ErrServicoIndisponivel quando ele não responde.
type Consulta interface {
	Buscar(ctx context.Context, cep string) (Endereco, error)
}

// EnderecoDoViaCEP é a base da API pública do ViaCEP.
const EnderecoDoViaCEP = "https://viacep.com.br/ws"

const (
	// Quem espera é uma pessoa preenchendo um formulário: passou disso, ela digita à mão.
	prazoDaConsulta         = 3 * time.Second
	tamanhoMaximoDaResposta = 16 * 1024
)

// ViaCEP é o cliente do serviço. Fica atrás da interface para o provedor poder ser trocado
// sem mexer em quem consulta.
type ViaCEP struct {
	endereco string
	cliente  *http.Client
}

// NewViaCEP recebe a base da API.
func NewViaCEP(endereco string) *ViaCEP {
	return &ViaCEP{endereco: strings.TrimRight(endereco, "/"), cliente: &http.Client{Timeout: prazoDaConsulta}}
}

type respostaDoViaCEP struct {
	// O serviço manda "erro" como booleano ou como texto, conforme a versão.
	Erro       any    `json:"erro"`
	CEP        string `json:"cep"`
	Logradouro string `json:"logradouro"`
	Bairro     string `json:"bairro"`
	Localidade string `json:"localidade"`
	UF         string `json:"uf"`
}

// Buscar consulta o ViaCEP.
func (v *ViaCEP) Buscar(ctx context.Context, cep string) (Endereco, error) {
	if !domain.CEPValido(cep) {
		return Endereco{}, domain.ErrCEPNaoEncontrado
	}
	requisicao, err := http.NewRequestWithContext(ctx, http.MethodGet, v.endereco+"/"+cep+"/json/", nil)
	if err != nil {
		return Endereco{}, fmt.Errorf("montar a consulta de cep: %w", err)
	}
	resposta, err := v.cliente.Do(requisicao)
	if err != nil {
		return Endereco{}, fmt.Errorf("%w: viacep: %w", domain.ErrServicoIndisponivel, err)
	}
	defer resposta.Body.Close()

	if resposta.StatusCode != http.StatusOK {
		return Endereco{}, fmt.Errorf("%w: viacep respondeu %d", domain.ErrServicoIndisponivel, resposta.StatusCode)
	}
	var lida respostaDoViaCEP
	if err := json.NewDecoder(io.LimitReader(resposta.Body, tamanhoMaximoDaResposta)).Decode(&lida); err != nil {
		return Endereco{}, fmt.Errorf("%w: resposta do viacep ilegível: %w", domain.ErrServicoIndisponivel, err)
	}
	if lida.Erro == true || lida.Erro == "true" {
		return Endereco{}, domain.ErrCEPNaoEncontrado
	}
	return Endereco{
		CEP:        cep,
		Logradouro: strings.TrimSpace(lida.Logradouro),
		Bairro:     strings.TrimSpace(lida.Bairro),
		Cidade:     strings.TrimSpace(lida.Localidade),
		UF:         strings.ToUpper(strings.TrimSpace(lida.UF)),
	}, nil
}

const (
	// RN-025: a resposta fica guardada por 24 horas.
	validadeDoCache = 24 * time.Hour
	// CEP que o serviço não conhece é lembrado por menos tempo: CEP novo demora a aparecer lá.
	validadeDoNaoEncontrado = time.Hour
	// Teto de itens na memória. Passou disso, o cache esvazia e recomeça.
	capacidadeDoCache = 20000
)

type guardado struct {
	endereco Endereco
	achado   bool
	expiraEm time.Time
}

// ComCache guarda as respostas na memória do processo. CEP quase não muda: a maior parte das
// consultas não sai do servidor, e a loja continua preenchendo endereço quando o serviço
// externo oscila. Falha do serviço não é guardada.
type ComCache struct {
	origem Consulta
	agora  func() time.Time

	mu    sync.Mutex
	itens map[string]guardado
}

// NewComCache embrulha uma consulta com o cache.
func NewComCache(origem Consulta) *ComCache {
	return &ComCache{origem: origem, agora: time.Now, itens: make(map[string]guardado)}
}

// Buscar responde da memória quando pode.
func (c *ComCache) Buscar(ctx context.Context, cep string) (Endereco, error) {
	agora := c.agora()

	c.mu.Lock()
	item, existe := c.itens[cep]
	c.mu.Unlock()
	if existe && agora.Before(item.expiraEm) {
		if !item.achado {
			return Endereco{}, domain.ErrCEPNaoEncontrado
		}
		return item.endereco, nil
	}

	endereco, err := c.origem.Buscar(ctx, cep)
	switch {
	case err == nil:
		c.guardar(cep, guardado{endereco: endereco, achado: true, expiraEm: agora.Add(validadeDoCache)})
	case isNaoEncontrado(err):
		c.guardar(cep, guardado{expiraEm: agora.Add(validadeDoNaoEncontrado)})
	}
	return endereco, err
}

func (c *ComCache) guardar(cep string, item guardado) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.itens) >= capacidadeDoCache {
		c.itens = make(map[string]guardado)
	}
	c.itens[cep] = item
}

func isNaoEncontrado(err error) bool {
	return errors.Is(err, domain.ErrCEPNaoEncontrado)
}
