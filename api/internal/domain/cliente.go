package domain

import (
	"regexp"
	"slices"
	"strings"

	"github.com/google/uuid"
)

// Teto de itens por pessoa (RN-021, RN-022).
const (
	MaximoTelefones = 5
	MaximoEnderecos = 5
)

// Telefone é um número de contato do cliente, só com dígitos.
type Telefone struct {
	// ID zerado quer dizer telefone novo, ainda não gravado.
	ID        uuid.UUID
	Numero    string
	Rotulo    string
	WhatsApp  bool
	Principal bool
}

// Endereco é um endereço de entrega guardado na conta. O pedido não aponta para ele: copia
// (RN-075).
type Endereco struct {
	ID           uuid.UUID
	Rotulo       string
	Destinatario string
	CEP          string
	Logradouro   string
	Numero       string
	Complemento  string
	Bairro       string
	Cidade       string
	UF           string
	Principal    bool
}

// Perfil é o que a pessoa vê e edita em "Meus dados" e "Endereços".
type Perfil struct {
	Usuario   Usuario
	Telefones []Telefone
	Enderecos []Endereco
}

// As 27 unidades da federação. Os valores são os do CHECK de endereco.uf.
var ufs = []string{
	"AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
	"PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
}

// UFs devolve as siglas aceitas.
func UFs() []string { return slices.Clone(ufs) }

// UFValida confere a sigla, em maiúsculas (RN-022).
func UFValida(uf string) bool { return slices.Contains(ufs, uf) }

var (
	// RN-021: DDD de dois dígitos sem zero; celular com 9 e mais oito dígitos, ou fixo
	// começando de 2 a 5 e mais sete. É a mesma expressão do CHECK de telefone.numero.
	formatoTelefone = regexp.MustCompile(`^[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$`)
	formatoCEP      = regexp.MustCompile(`^[0-9]{8}$`)
	formatoCPF      = regexp.MustCompile(`^[0-9]{11}$`)
)

// TelefoneValido confere o número, só com dígitos (RN-021).
func TelefoneValido(numero string) bool { return formatoTelefone.MatchString(numero) }

// CEPValido confere o formato: 8 dígitos (RN-022). Não diz se o CEP existe nem se tem entrega.
func CEPValido(cep string) bool { return formatoCEP.MatchString(cep) }

// CPFValido confere os 11 dígitos e os dois dígitos verificadores (RN-020). Sequência de um
// número só (111.111.111-11) passa na conta e não é CPF de ninguém: é recusada.
func CPFValido(cpf string) bool {
	if !formatoCPF.MatchString(cpf) || strings.Count(cpf, cpf[:1]) == len(cpf) {
		return false
	}
	verificador := func(quantos int) byte {
		soma := 0
		for i := 0; i < quantos; i++ {
			soma += int(cpf[i]-'0') * (quantos + 1 - i)
		}
		resto := soma * 10 % 11
		if resto == 10 {
			resto = 0
		}
		return byte('0' + resto)
	}
	return verificador(9) == cpf[9] && verificador(10) == cpf[10]
}

// AjustarTelefonePrincipal deixa exatamente um principal na lista (RN-023).
func AjustarTelefonePrincipal(telefones []Telefone) {
	ajustarPrincipal(len(telefones),
		func(i int) bool { return telefones[i].Principal },
		func(i int, principal bool) { telefones[i].Principal = principal })
}

// AjustarEnderecoPrincipal deixa exatamente um principal na lista (RN-023).
func AjustarEnderecoPrincipal(enderecos []Endereco) {
	ajustarPrincipal(len(enderecos),
		func(i int) bool { return enderecos[i].Principal },
		func(i int, principal bool) { enderecos[i].Principal = principal })
}

// ajustarPrincipal aplica RN-023 a uma lista: vale o primeiro marcado, e sem nenhum marcado o
// primeiro da lista assume. O servidor corrige em vez de recusar.
func ajustarPrincipal(quantos int, ehPrincipal func(int) bool, marcar func(int, bool)) {
	escolhido := 0
	for i := 0; i < quantos; i++ {
		if ehPrincipal(i) {
			escolhido = i
			break
		}
	}
	for i := 0; i < quantos; i++ {
		marcar(i, i == escolhido)
	}
}
