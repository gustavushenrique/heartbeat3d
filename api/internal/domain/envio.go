package domain

import (
	"errors"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Erros do envio (módulo 9.2).
var (
	// RN-176: falta algum dado do remetente na configuração da loja.
	ErrRemetenteIncompleto = errors.New("sender incomplete")
	// RN-178: o Melhor Envio recusou a compra por falta de saldo.
	ErrSaldoInsuficiente = errors.New("insufficient shipping balance")
	// RN-177: a embalagem escolhida não existe ou foi excluída.
	ErrEmbalagemNaoEncontrada = errors.New("package not found")
	// RN-177: outra embalagem já usa o nome.
	ErrNomeDeEmbalagemEmUso = errors.New("package name already in use")
	// RN-162: a etiqueta está paga e pedida, e o Melhor Envio ainda não devolveu o código.
	ErrEtiquetaEmGeracao = errors.New("label still being generated")
)

// EnvioParaConsultar é um pedido que o worker consulta no Melhor Envio (RN-163).
type EnvioParaConsultar struct {
	PedidoID uuid.UUID
	EnvioID  string
}

// CEPDeOrigemProvisorio é a origem da cotação enquanto o remetente não foi configurado (RN-176):
// um CEP de rua do Centro de Uberlândia, porque o CEP geral da cidade é recusado pelas
// transportadoras.
const CEPDeOrigemProvisorio = "38400100"

// RemetenteDaLoja é quem envia os pacotes (RN-176). A loja começa como pessoa física, com CPF.
type RemetenteDaLoja struct {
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

// Completo diz se a etiqueta pode sair com este remetente. O complemento é o único opcional.
func (r RemetenteDaLoja) Completo() bool {
	return r.Nome != "" && r.CPF != "" && r.Telefone != "" && r.Email != "" && r.CEP != "" &&
		r.Logradouro != "" && r.Numero != "" && r.Bairro != "" && r.Cidade != "" && r.UF != ""
}

// CEPDeOrigem é de onde a cotação parte: o CEP do remetente, ou o provisório enquanto ele não foi
// salvo (RN-176).
func (r RemetenteDaLoja) CEPDeOrigem() string {
	if r.CEP != "" {
		return r.CEP
	}
	return CEPDeOrigemProvisorio
}

// ConferirRemetente limpa e confere o remetente que o admin salvou. Devolve todos os campos
// errados de uma vez. O remetente é salvo inteiro: todos os campos, menos o complemento, são
// obrigatórios.
func ConferirRemetente(r RemetenteDaLoja) (RemetenteDaLoja, error) {
	r = RemetenteDaLoja{
		Nome: strings.TrimSpace(r.Nome), CPF: SoDigitos(r.CPF), Telefone: SoDigitos(r.Telefone),
		Email: strings.ToLower(strings.TrimSpace(r.Email)), CEP: SoDigitos(r.CEP),
		Logradouro: strings.TrimSpace(r.Logradouro), Numero: strings.TrimSpace(r.Numero),
		Complemento: strings.TrimSpace(r.Complemento), Bairro: strings.TrimSpace(r.Bairro),
		Cidade: strings.TrimSpace(r.Cidade), UF: strings.ToUpper(strings.TrimSpace(r.UF)),
	}
	campos := map[string]string{}
	entre := func(campo, valor string, minimo, maximo int, mensagem string) {
		if n := utf8.RuneCountInString(valor); n < minimo || n > maximo {
			campos[campo] = mensagem
		}
	}
	entre("nome", r.Nome, 3, 100, "Informe o nome de quem envia, de 3 a 100 caracteres")
	if !CPFValido(r.CPF) {
		campos["cpf"] = "CPF inválido"
	}
	if !TelefoneValido(r.Telefone) {
		campos["telefone"] = "Telefone com DDD, só números"
	}
	if _, err := mail.ParseAddress(r.Email); err != nil || utf8.RuneCountInString(r.Email) > 254 || strings.ContainsAny(r.Email, "<> ") {
		campos["email"] = "E-mail inválido"
	}
	if !CEPValido(r.CEP) {
		campos["cep"] = "CEP com 8 dígitos"
	}
	entre("logradouro", r.Logradouro, 2, 120, "Informe a rua")
	entre("numero", r.Numero, 1, 20, "Informe o número")
	entre("complemento", r.Complemento, 0, 60, "No máximo 60 caracteres")
	entre("bairro", r.Bairro, 2, 80, "Informe o bairro")
	entre("cidade", r.Cidade, 2, 80, "Informe a cidade")
	if !UFValida(r.UF) {
		campos["uf"] = "UF inválida"
	}
	if len(campos) > 0 {
		return RemetenteDaLoja{}, &ErroDeValidacao{Campos: campos}
	}
	return r, nil
}

// SoDigitos tira pontos, traços, parênteses e espaços de CPF, CEP e telefone.
func SoDigitos(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// EmbalagemDeEnvio é uma caixa que a loja usa (RN-177): medidas internas e o peso vazia. É o que o
// admin escolhe ao gerar a etiqueta; Embalagem, sem "de envio", é a de cada peça, usada na cotação.
type EmbalagemDeEnvio struct {
	ID             uuid.UUID
	Nome           string
	LarguraMm      int32
	AlturaMm       int32
	ProfundidadeMm int32
	PesoG          int32
	CriadoEm       time.Time
	AtualizadoEm   time.Time
}

// PesoMaximoDaEtiquetaG é o limite de peso dos Correios por pacote. O Melhor Envio recusaria acima
// disso; a loja recusa antes, com a mensagem no campo.
const PesoMaximoDaEtiquetaG = 30000

// ConferirEmbalagemDeEnvio confere a caixa cadastrada. Devolve todos os campos errados de uma vez.
func ConferirEmbalagemDeEnvio(e EmbalagemDeEnvio) (EmbalagemDeEnvio, error) {
	e.Nome = strings.TrimSpace(e.Nome)
	campos := map[string]string{}
	if n := utf8.RuneCountInString(e.Nome); n < 2 || n > 60 {
		campos["nome"] = "De 2 a 60 caracteres"
	}
	medida := func(campo string, mm int32) {
		if mm < 1 || mm > 2000 {
			campos[campo] = "Entre 1 e 2000 mm"
		}
	}
	medida("largura_mm", e.LarguraMm)
	medida("altura_mm", e.AlturaMm)
	medida("profundidade_mm", e.ProfundidadeMm)
	if e.PesoG < 0 || e.PesoG > PesoMaximoDaEtiquetaG {
		campos["peso_g"] = "Entre 0 e 30000 g"
	}
	if len(campos) > 0 {
		return EmbalagemDeEnvio{}, &ErroDeValidacao{Campos: campos}
	}
	return e, nil
}

// PesoDaEtiqueta é o peso que vai na etiqueta: o conteúdo que o admin informa, já com plástico
// bolha e brindes, mais a caixa vazia (RN-177).
func PesoDaEtiqueta(conteudoG int32, caixa EmbalagemDeEnvio) (int32, error) {
	total := conteudoG + caixa.PesoG
	switch {
	case conteudoG < 1:
		return 0, &ErroDeValidacao{Campos: map[string]string{"peso_conteudo_g": "Informe o peso do conteúdo, em gramas"}}
	case total > PesoMaximoDaEtiquetaG:
		return 0, &ErroDeValidacao{Campos: map[string]string{"peso_conteudo_g": "Com a caixa, o pacote passa de 30 kg"}}
	}
	return total, nil
}

// SituacaoDaEtiqueta é o passo da compra no Melhor Envio em que a etiqueta está (RN-162).
type SituacaoDaEtiqueta string

const (
	EtiquetaNoCarrinho SituacaoDaEtiqueta = "NO_CARRINHO"
	EtiquetaPaga       SituacaoDaEtiqueta = "PAGA"
	EtiquetaGerada     SituacaoDaEtiqueta = "GERADA"
)

// Etiqueta é a etiqueta de envio do pedido (RN-162), com cópia da caixa e do peso usados (RN-177).
type Etiqueta struct {
	ID             uuid.UUID
	PedidoID       uuid.UUID
	Situacao       SituacaoDaEtiqueta
	EnvioID        string
	Protocolo      string
	CodigoRastreio string
	CustoCentavos  *int64
	EmbalagemNome  string
	LarguraMm      int32
	AlturaMm       int32
	ProfundidadeMm int32
	PesoConteudoG  int32
	PesoTotalG     int32
	CriadoPor      uuid.UUID
	CriadoEm       time.Time
	AtualizadoEm   time.Time
}

// EventoDeRastreio é o que aconteceu com o pacote, pelas datas que o Melhor Envio devolve (RN-163).
type EventoDeRastreio string

const (
	RastreioGerada   EventoDeRastreio = "GERADA"
	RastreioPostada  EventoDeRastreio = "POSTADA"
	RastreioEntregue EventoDeRastreio = "ENTREGUE"
)

// EventoDoRastreio é um evento gravado no pedido, com a data do Melhor Envio.
type EventoDoRastreio struct {
	Evento     EventoDeRastreio
	OcorridoEm time.Time
}

// RastreioDoPedido é o que o pedido mostra da entrega (RN-163): o código e os eventos gravados.
type RastreioDoPedido struct {
	Codigo  string
	Eventos []EventoDoRastreio
}

// SituacaoDoEnvio é o que a consulta ao Melhor Envio devolve de um envio.
type SituacaoDoEnvio struct {
	CodigoRastreio string
	CustoCentavos  *int64
	GeradaEm       *time.Time
	PostadaEm      *time.Time
	EntregueEm     *time.Time
}

// Eventos são as datas da situação como eventos, na ordem em que acontecem.
func (s SituacaoDoEnvio) Eventos() []EventoDoRastreio {
	var eventos []EventoDoRastreio
	for _, e := range []struct {
		evento EventoDeRastreio
		quando *time.Time
	}{{RastreioGerada, s.GeradaEm}, {RastreioPostada, s.PostadaEm}, {RastreioEntregue, s.EntregueEm}} {
		if e.quando != nil {
			eventos = append(eventos, EventoDoRastreio{Evento: e.evento, OcorridoEm: *e.quando})
		}
	}
	return eventos
}

// StatusPeloRastreio é para onde o rastreio leva o pedido (RN-163): postado vai a ENVIADO e
// entregue a ENTREGUE. Devolve o status atual quando nada muda. Um pedido em AGUARDANDO_POSTAGEM
// que a consulta já mostra entregue passa direto a ENTREGUE.
func StatusPeloRastreio(atual StatusPedido, s SituacaoDoEnvio) StatusPedido {
	switch {
	case (atual == PedidoAguardandoPostagem || atual == PedidoEnviado) && s.EntregueEm != nil:
		return PedidoEntregue
	case atual == PedidoAguardandoPostagem && s.PostadaEm != nil:
		return PedidoEnviado
	}
	return atual
}

// LinkDeRastreio é a página pública de rastreio do código, com o caminho completo do pacote, que a
// consulta da loja não traz (RN-163).
func LinkDeRastreio(codigo string) string {
	if codigo == "" {
		return ""
	}
	return "https://www.melhorrastreio.com.br/rastreio/" + codigo
}
