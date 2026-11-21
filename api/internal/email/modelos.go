package email

import (
	"bytes"
	"fmt"
	"html/template"
	"strings"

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

// DadosDaSessaoSuspeita descreve o navegador da sessão encerrada, para a pessoa reconhecer.
type DadosDaSessaoSuspeita struct {
	IP        string
	UserAgent string
}

// SessaoSuspeita avisa que uma sessão foi encerrada por reuso de refresh (RN-012).
func SessaoSuspeita(nome, destinatario, appURL string, dados DadosDaSessaoSuspeita) (domain.Email, error) {
	paragrafos := []string{
		"Encerramos um acesso à sua conta porque ele se comportou como uma cópia de outro. Isso pode acontecer quando alguém obtém os dados de acesso de um navegador.",
	}
	if dados.IP != "" || dados.UserAgent != "" {
		var detalhes []string
		if dados.IP != "" {
			detalhes = append(detalhes, "endereço "+dados.IP)
		}
		if dados.UserAgent != "" {
			detalhes = append(detalhes, "navegador "+dados.UserAgent)
		}
		paragrafos = append(paragrafos, "O acesso encerrado foi aberto por: "+strings.Join(detalhes, ", ")+".")
	}
	paragrafos = append(paragrafos,
		"Entre de novo e troque a sua senha. Trocar a senha encerra todos os outros acessos: "+appURL+"/conta/entrar")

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
func Reais(centavos int64) string {
	sinal := ""
	if centavos < 0 {
		sinal, centavos = "-", -centavos
	}
	inteiro := fmt.Sprintf("%d", centavos/100)
	for i := len(inteiro) - 3; i > 0; i -= 3 {
		inteiro = inteiro[:i] + "." + inteiro[i:]
	}
	return fmt.Sprintf("%sR$ %s,%02d", sinal, inteiro, centavos%100)
}
