package email

import (
	"bytes"
	"fmt"
	"html/template"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Nome da loja nos e-mails. No front ele vive em app/src/config/brand.ts; aqui, só neste
// arquivo.
const nomeDaLoja = "Heartbeat 3D"

// conteudo é o que muda de um e-mail para outro. O texto é montado na hora de enfileirar e
// gravado pronto (docs/features/emails.md).
type conteudo struct {
	Saudacao   string
	Paragrafos []string
	// Destaque aparece grande e sozinho: é o código de verificação.
	Destaque string
	// Rodape é a frase de segurança no fim.
	Rodape string
}

var modeloHTML = template.Must(template.New("email").Parse(`<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5">
<p>{{.Saudacao}}</p>
{{range .Paragrafos}}<p>{{.}}</p>
{{end}}{{if .Destaque}}<p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:24px 0">{{.Destaque}}</p>
{{end}}{{if .Rodape}}<p style="font-size:14px">{{.Rodape}}</p>
{{end}}<p style="font-size:14px">` + nomeDaLoja + `</p>
</body>
</html>
`))

// montar gera as duas versões do e-mail a partir do mesmo conteúdo, para o texto e o HTML
// nunca dizerem coisas diferentes.
func montar(tipo domain.TipoEmail, destinatario, assunto string, c conteudo) (domain.Email, error) {
	var html bytes.Buffer
	if err := modeloHTML.Execute(&html, c); err != nil {
		return domain.Email{}, fmt.Errorf("montar o e-mail %s: %w", tipo, err)
	}

	linhas := []string{c.Saudacao, ""}
	for _, paragrafo := range c.Paragrafos {
		linhas = append(linhas, paragrafo, "")
	}
	if c.Destaque != "" {
		linhas = append(linhas, c.Destaque, "")
	}
	if c.Rodape != "" {
		linhas = append(linhas, c.Rodape, "")
	}
	linhas = append(linhas, nomeDaLoja)

	return domain.Email{
		ID:           domain.NovoID(),
		Tipo:         tipo,
		Destinatario: destinatario,
		Assunto:      assunto,
		CorpoTexto:   strings.Join(linhas, "\n") + "\n",
		CorpoHTML:    html.String(),
	}, nil
}

func saudacao(nome string) string {
	if primeiro := domain.PrimeiroNome(nome); primeiro != "" {
		return "Oi, " + primeiro + "!"
	}
	return "Oi!"
}

// RN-157: o e-mail diz a validade do código.
func validadeDoCodigo() string {
	return fmt.Sprintf("O código vale por %d minutos e só pode ser usado uma vez.", int(domain.ValidadeDoCodigo.Minutes()))
}

// CodigoDeCadastro é o e-mail da primeira etapa do cadastro (RN-004).
func CodigoDeCadastro(nome, destinatario, codigo string) (domain.Email, error) {
	return montar(domain.EmailCodigoCadastro, destinatario, "Seu código para criar a conta", conteudo{
		Saudacao:   saudacao(nome),
		Paragrafos: []string{"Para concluir o cadastro na " + nomeDaLoja + ", informe este código na tela da loja:"},
		Destaque:   codigo,
		Rodape:     validadeDoCodigo() + " Se não foi você quem pediu, é só ignorar este e-mail.",
	})
}

// CodigoDeAcesso é o e-mail do "esqueci minha senha" e da conta sem senha (RN-009).
func CodigoDeAcesso(nome, destinatario, codigo string) (domain.Email, error) {
	return montar(domain.EmailCodigoAcesso, destinatario, "Seu código para entrar", conteudo{
		Saudacao:   saudacao(nome),
		Paragrafos: []string{"Para entrar na sua conta da " + nomeDaLoja + ", informe este código na tela da loja:"},
		Destaque:   codigo,
		Rodape:     validadeDoCodigo() + " Se não foi você quem pediu, ignore este e-mail: sem o código ninguém entra na sua conta.",
	})
}

// ContaExistente avisa quem tentou se cadastrar com um e-mail que já tem conta. A tela do
// cadastro responde igual nos dois casos (RN-006); só o dono do e-mail fica sabendo.
func ContaExistente(nome, destinatario, appURL string) (domain.Email, error) {
	return montar(domain.EmailContaExistente, destinatario, "Você já tem conta na "+nomeDaLoja, conteudo{
		Saudacao: saudacao(nome),
		Paragrafos: []string{
			"Alguém tentou criar uma conta com este e-mail, mas ele já tem conta na loja. Nada foi alterado.",
			"Se foi você, entre com a sua senha. Se não lembra dela, ou se a conta nasceu numa compra e ainda não tem senha, use \"Esqueci minha senha\": " + appURL + "/conta/esqueci",
		},
		Rodape: "Se não foi você, não precisa fazer nada.",
	})
}

// DadosDaSessaoSuspeita descreve o acesso encerrado, para a pessoa reconhecer se foi ela.
type DadosDaSessaoSuspeita struct {
	IP        string
	UserAgent string
	AbertaEm  time.Time
}

// SessaoSuspeita avisa que uma sessão foi encerrada por reuso de refresh (RN-012). O texto
// evita termo técnico: quem lê precisa reconhecer o acesso e saber o que fazer.
func SessaoSuspeita(nome, destinatario, appURL string, dados DadosDaSessaoSuspeita) (domain.Email, error) {
	paragrafos := []string{
		"Encerramos um acesso à sua conta porque um dado de entrada antigo dele foi usado de novo. Isso pode indicar que alguém copiou esse dado do navegador.",
	}
	var detalhes []string
	if !dados.AbertaEm.IsZero() {
		detalhes = append(detalhes, "aberto em "+domain.HoraNaLoja(dados.AbertaEm).Format("02/01/2006 às 15h04"))
	}
	if navegador := DescreverNavegador(dados.UserAgent); navegador != "" {
		detalhes = append(detalhes, "pelo "+navegador)
	}
	if dados.IP != "" {
		detalhes = append(detalhes, "no endereço "+dados.IP)
	}
	if len(detalhes) > 0 {
		paragrafos = append(paragrafos, "O acesso encerrado foi "+strings.Join(detalhes, ", ")+".")
	}
	paragrafos = append(paragrafos,
		"Se não reconhece esse acesso, entre de novo e troque a sua senha. Trocar a senha encerra todos os outros acessos: "+appURL+"/conta/entrar")

	return montar(domain.EmailSessaoSuspeita, destinatario, "Encerramos um acesso à sua conta", conteudo{
		Saudacao:   saudacao(nome),
		Paragrafos: paragrafos,
		Rodape:     "Nunca pedimos a sua senha por e-mail.",
	})
}

// DadosDoPedidoConfirmado é o que o e-mail de confirmação mostra: o pedido como foi gravado.
type DadosDoPedidoConfirmado struct {
	Numero string
	// Itens são as linhas "2× HTTP/1.1 200 OK · 24 × 12 cm · PLA".
	Itens []string
	// Textos são os textos personalizados, para o cliente conferir (RN-075, RN-165).
	Textos        []string
	TotalCentavos int64
	// Link é o acompanhamento com o token (RN-078): funciona sem login.
	Link string
}

// PedidoConfirmado é o e-mail de pedido criado. Repete o texto personalizado e diz que dá para
// corrigir até a impressão começar (RN-075).
func PedidoConfirmado(nome, destinatario string, d DadosDoPedidoConfirmado) (domain.Email, error) {
	paragrafos := []string{
		"Recebemos o seu pedido " + d.Numero + ". Assim que o pagamento for confirmado, ele entra na fila de impressão.",
		"Itens: " + strings.Join(d.Itens, "; ") + ". Total: " + Reais(d.TotalCentavos) + ".",
	}
	if len(d.Textos) > 0 {
		paragrafos = append(paragrafos,
			"Confira o texto personalizado: "+strings.Join(d.Textos, "; ")+". A placa é feita exatamente assim. Algo errado? Dá para corrigir na página do pedido até a impressão começar.")
	}
	paragrafos = append(paragrafos, "Acompanhe o pedido por aqui, mesmo sem entrar na conta: "+d.Link)
	return montar(domain.EmailPedidoConfirmado, destinatario, "Pedido "+d.Numero+" recebido", conteudo{
		Saudacao:   saudacao(nome),
		Paragrafos: paragrafos,
		Rodape:     "Guarde este e-mail: o link acima dá acesso ao pedido.",
	})
}

// Reais escreve centavos como o brasileiro lê: "R$ 1.234,56".
func Reais(centavos int64) string { return domain.Reais(centavos) }

// DadosDoPagamento é o que os e-mails do pagamento contam (RN-081 a RN-088).
type DadosDoPagamento struct {
	Numero string
	// Link é o acompanhamento com o token (RN-078): funciona sem login.
	Link string
	// ValorCentavos é o total pago, ou o valor devolvido no estorno.
	ValorCentavos int64
	// Forma é "PIX" ou "CARTAO": o prazo de devolução depende dela (RN-083).
	Forma string
	// PelaLoja diz que quem cancelou foi a loja, e Motivo é o que ela informou (RN-077).
	PelaLoja bool
	Motivo   string
}

// PagamentoAprovado é o aviso de que o pagamento entrou e o pedido foi para a fila (RN-081).
func PagamentoAprovado(nome, destinatario string, d DadosDoPagamento) (domain.Email, error) {
	return montar(domain.EmailPagamentoAprovado, destinatario, "Pagamento do pedido "+d.Numero+" confirmado", conteudo{
		Saudacao: saudacao(nome),
		Paragrafos: []string{
			"O pagamento de " + Reais(d.ValorCentavos) + " do pedido " + d.Numero + " foi confirmado, e ele já está na fila de impressão.",
			"O texto personalizado ainda pode ser corrigido na página do pedido até a impressão começar. Até lá, também dá para cancelar por lá, com o dinheiro devolvido.",
			"Acompanhe o pedido por aqui, mesmo sem entrar na conta: " + d.Link,
		},
		Rodape: "Guarde este e-mail: o link acima dá acesso ao pedido.",
	})
}

// PagamentoExpirado avisa que o prazo para pagar venceu e o pedido foi cancelado (RN-082).
func PagamentoExpirado(nome, destinatario string, d DadosDoPagamento) (domain.Email, error) {
	return montar(domain.EmailPagamentoExpirado, destinatario, "Pedido "+d.Numero+" cancelado: o prazo para pagar venceu", conteudo{
		Saudacao: saudacao(nome),
		Paragrafos: []string{
			"O prazo para pagar o pedido " + d.Numero + " venceu antes de o pagamento ser confirmado, e ele foi cancelado. Nenhum valor foi cobrado.",
			"Se ainda quiser as peças, é só fazer o pedido de novo na loja. Se usou cupom, ele volta a valer.",
		},
		Rodape: "Não fez esse pedido? Pode ignorar este e-mail.",
	})
}

// PedidoCancelado confirma o cancelamento feito pelo cliente (RN-087). Com valor, diz que o
// dinheiro volta e por onde.
func PedidoCancelado(nome, destinatario string, d DadosDoPagamento) (domain.Email, error) {
	paragrafos := []string{"O pedido " + d.Numero + " foi cancelado, como você pediu."}
	if d.PelaLoja {
		paragrafos = []string{"Precisamos cancelar o pedido " + d.Numero + "."}
		if d.Motivo != "" {
			paragrafos = append(paragrafos, "Motivo: "+d.Motivo+".")
		}
	}
	if d.ValorCentavos > 0 {
		paragrafos = append(paragrafos, devolucao(d))
	}
	paragrafos = append(paragrafos, "Detalhes do pedido: "+d.Link)
	return montar(domain.EmailPedidoCancelado, destinatario, "Pedido "+d.Numero+" cancelado", conteudo{
		Saudacao: saudacao(nome), Paragrafos: paragrafos,
		Rodape: rodapeDoCancelamento(d.PelaLoja),
	})
}

func rodapeDoCancelamento(pelaLoja bool) string {
	if pelaLoja {
		return "Ficou alguma dúvida? Responda este e-mail."
	}
	return "Não pediu o cancelamento? Responda este e-mail."
}

// PrevisaoAtualizada avisa da nova previsão de envio do pedido atrasado (RN-077).
func PrevisaoAtualizada(nome, destinatario, numero, link, novaData, motivo string) (domain.Email, error) {
	paragrafos := []string{"O pedido " + numero + " vai sair um pouco depois do previsto. A nova previsão de envio é " + novaData + "."}
	if motivo != "" {
		paragrafos = append(paragrafos, "Motivo: "+motivo+".")
	}
	paragrafos = append(paragrafos, "Desculpe pela espera. Acompanhe o pedido por aqui: "+link)
	return montar(domain.EmailPrevisaoAtualizada, destinatario, "Nova previsão de envio do pedido "+numero, conteudo{
		Saudacao: saudacao(nome), Paragrafos: paragrafos,
		Rodape: "Ficou alguma dúvida? Responda este e-mail.",
	})
}

// PedidoEnviado avisa que a caixa foi postada, com o código e o link do rastreio (RN-094). Sai na
// postagem, e não na etiqueta: antes disso o código ainda não mostra andamento.
func PedidoEnviado(nome, destinatario, numero, link, codigo, linkDoRastreio string) (domain.Email, error) {
	return montar(domain.EmailPedidoEnviado, destinatario, "O pedido "+numero+" foi enviado", conteudo{
		Saudacao: saudacao(nome),
		Paragrafos: []string{
			"O pedido " + numero + " saiu daqui e está a caminho. O código de rastreio é " + codigo + ".",
			"Acompanhe a entrega por aqui: " + linkDoRastreio,
			"Os detalhes do pedido continuam aqui: " + link,
		},
		Rodape: "Ficou alguma dúvida? Responda este e-mail.",
	})
}

// ProntoParaRetirada avisa que a peça está pronta para buscar em Uberlândia (RN-164). O local e o
// horário são combinados pelo WhatsApp do pedido (RN-161).
func ProntoParaRetirada(nome, destinatario, numero, link string) (domain.Email, error) {
	return montar(domain.EmailProntoParaRetirada, destinatario, "O pedido "+numero+" está pronto para retirada", conteudo{
		Saudacao: saudacao(nome),
		Paragrafos: []string{
			"O pedido " + numero + " está pronto para ser retirado em Uberlândia/MG.",
			"Vamos chamar você no WhatsApp informado no pedido para combinar o local e o horário.",
			"Os detalhes do pedido estão aqui: " + link,
		},
		Rodape: "Ficou alguma dúvida? Responda este e-mail.",
	})
}

// EstornoFeito avisa da devolução feita pela loja (RN-083).
func EstornoFeito(nome, destinatario string, d DadosDoPagamento) (domain.Email, error) {
	return montar(domain.EmailEstornoFeito, destinatario, "Devolução no pedido "+d.Numero, conteudo{
		Saudacao:   saudacao(nome),
		Paragrafos: []string{devolucao(d), "Detalhes do pedido: " + d.Link},
		Rodape:     "Alguma dúvida sobre a devolução? Responda este e-mail.",
	})
}

func devolucao(d DadosDoPagamento) string {
	if d.Forma == domain.PagamentoPix {
		return "Devolvemos " + Reais(d.ValorCentavos) + " para a conta que pagou o Pix. Costuma cair em instantes."
	}
	return "Devolvemos " + Reais(d.ValorCentavos) + " no cartão. O valor aparece na fatura em até duas faturas, conforme o banco emissor."
}
