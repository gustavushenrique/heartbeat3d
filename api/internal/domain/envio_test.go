package domain

import (
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func remetenteValido() RemetenteDaLoja {
	return RemetenteDaLoja{
		Nome: " Rafael Lima ", CPF: "529.982.247-25", Telefone: "(34) 99123-4567", Email: " Rafael@Exemplo.com ",
		CEP: "38400-100", Logradouro: "Avenida Afonso Pena", Numero: "100", Bairro: "Centro", Cidade: "Uberlândia", UF: "mg",
	}
}

// RN-176: o remetente é limpo e conferido inteiro; só o complemento é opcional.
func TestConferirRemetente(t *testing.T) {
	r, err := ConferirRemetente(remetenteValido())
	require.NoError(t, err)
	assert.Equal(t, "Rafael Lima", r.Nome)
	assert.Equal(t, "52998224725", r.CPF)
	assert.Equal(t, "34991234567", r.Telefone)
	assert.Equal(t, "rafael@exemplo.com", r.Email)
	assert.Equal(t, "38400100", r.CEP)
	assert.Equal(t, "MG", r.UF)
	assert.True(t, r.Completo())

	_, err = ConferirRemetente(RemetenteDaLoja{CPF: "11111111111", UF: "XX"})
	var v *ErroDeValidacao
	require.True(t, errors.As(err, &v))
	for _, campo := range []string{"nome", "cpf", "telefone", "email", "cep", "logradouro", "numero", "bairro", "cidade", "uf"} {
		assert.Contains(t, v.Campos, campo)
	}
	assert.NotContains(t, v.Campos, "complemento")
}

// RN-176: sem remetente, a cotação parte do CEP provisório.
func TestCEPDeOrigem(t *testing.T) {
	assert.Equal(t, CEPDeOrigemProvisorio, RemetenteDaLoja{}.CEPDeOrigem())
	assert.Equal(t, "38400999", RemetenteDaLoja{CEP: "38400999"}.CEPDeOrigem())
	assert.False(t, RemetenteDaLoja{CEP: "38400999"}.Completo())
}

// RN-177: a etiqueta pesa o conteúdo informado mais a caixa vazia, até 30 kg.
func TestPesoDaEtiqueta(t *testing.T) {
	caixa := EmbalagemDeEnvio{PesoG: 120}
	total, err := PesoDaEtiqueta(480, caixa)
	require.NoError(t, err)
	assert.Equal(t, int32(600), total)

	_, err = PesoDaEtiqueta(0, caixa)
	assert.Error(t, err)
	_, err = PesoDaEtiqueta(29900, caixa)
	assert.Error(t, err, "com a caixa passa de 30 kg")
}

func TestConferirEmbalagemDeEnvio(t *testing.T) {
	e, err := ConferirEmbalagemDeEnvio(EmbalagemDeEnvio{Nome: " Caixa P ", LarguraMm: 250, AlturaMm: 50, ProfundidadeMm: 160, PesoG: 90})
	require.NoError(t, err)
	assert.Equal(t, "Caixa P", e.Nome)

	_, err = ConferirEmbalagemDeEnvio(EmbalagemDeEnvio{Nome: "P", PesoG: -1})
	var v *ErroDeValidacao
	require.True(t, errors.As(err, &v))
	assert.Len(t, v.Campos, 5)
}

// RN-163: postado leva a ENVIADO, entregue a ENTREGUE, e a consulta atrasada pula direto.
func TestStatusPeloRastreio(t *testing.T) {
	quando := time.Date(2026, 11, 24, 15, 0, 0, 0, time.UTC)
	postado := SituacaoDoEnvio{GeradaEm: &quando, PostadaEm: &quando}
	entregue := SituacaoDoEnvio{GeradaEm: &quando, PostadaEm: &quando, EntregueEm: &quando}

	assert.Equal(t, PedidoAguardandoPostagem, StatusPeloRastreio(PedidoAguardandoPostagem, SituacaoDoEnvio{GeradaEm: &quando}))
	assert.Equal(t, PedidoEnviado, StatusPeloRastreio(PedidoAguardandoPostagem, postado))
	assert.Equal(t, PedidoEntregue, StatusPeloRastreio(PedidoEnviado, entregue))
	assert.Equal(t, PedidoEntregue, StatusPeloRastreio(PedidoAguardandoPostagem, entregue))
	assert.Equal(t, PedidoEnviado, StatusPeloRastreio(PedidoEnviado, postado), "nada muda")
	assert.Equal(t, PedidoCancelado, StatusPeloRastreio(PedidoCancelado, entregue), "o rastreio não mexe em outros status")

	eventos := entregue.Eventos()
	require.Len(t, eventos, 3)
	assert.Equal(t, RastreioGerada, eventos[0].Evento)
	assert.Equal(t, RastreioEntregue, eventos[2].Evento)
}
