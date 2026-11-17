package domain

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

// RN-020: CPF conferido pelo dígito verificador.
func TestCPFValido(t *testing.T) {
	for _, cpf := range []string{"52998224725", "11144477735", "00000000191"} {
		assert.True(t, CPFValido(cpf), cpf)
	}
	for _, cpf := range []string{
		"", "529.982.247-25", "5299822472", "529982247250",
		"52998224724", "52998224735", "11111111111", "00000000000", "abcdefghijk",
	} {
		assert.False(t, CPFValido(cpf), cpf)
	}
}

// RN-021: celular com 11 dígitos e 9 depois do DDD, ou fixo com 10 e de 2 a 5 depois do DDD.
func TestTelefoneValido(t *testing.T) {
	for _, numero := range []string{"34991234567", "11987654321", "3432110000", "1155551234"} {
		assert.True(t, TelefoneValido(numero), numero)
	}
	for _, numero := range []string{
		"", "991234567", "(34) 99123-4567", "34891234567", "04991234567", "30991234567",
		"3492110000", "3462110000", "3412110000", "349912345678", "+5534991234567",
	} {
		assert.False(t, TelefoneValido(numero), numero)
	}
}

func TestCEPEUF(t *testing.T) {
	assert.True(t, CEPValido("38400000"))
	for _, cep := range []string{"", "38400-000", "3840000", "384000000", "abcdefgh"} {
		assert.False(t, CEPValido(cep), cep)
	}
	assert.True(t, UFValida("MG"))
	assert.False(t, UFValida("mg"))
	assert.False(t, UFValida("XX"))
	assert.Len(t, UFs(), 27)
}

// RN-023: exatamente um principal; o servidor corrige em vez de recusar.
func TestAjustarPrincipal(t *testing.T) {
	principais := func(telefones []Telefone) []bool {
		marcas := make([]bool, len(telefones))
		for i, telefone := range telefones {
			marcas[i] = telefone.Principal
		}
		return marcas
	}

	nenhum := []Telefone{{}, {}, {}}
	AjustarTelefonePrincipal(nenhum)
	assert.Equal(t, []bool{true, false, false}, principais(nenhum), "sem nenhum marcado, o primeiro assume")

	dois := []Telefone{{}, {Principal: true}, {Principal: true}}
	AjustarTelefonePrincipal(dois)
	assert.Equal(t, []bool{false, true, false}, principais(dois), "com dois marcados, vale o primeiro marcado")

	um := []Telefone{{}, {}, {Principal: true}}
	AjustarTelefonePrincipal(um)
	assert.Equal(t, []bool{false, false, true}, principais(um))

	var vazia []Telefone
	AjustarTelefonePrincipal(vazia)
	assert.Empty(t, vazia)

	enderecos := []Endereco{{}, {}}
	AjustarEnderecoPrincipal(enderecos)
	assert.True(t, enderecos[0].Principal)
	assert.False(t, enderecos[1].Principal)
}
