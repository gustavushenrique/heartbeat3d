// Package email cuida da saída de e-mails: o envio por SMTP e a rotina do worker que esvazia
// a fila. Os modelos de cada e-mail entram aqui junto com o módulo que os usa.
package email

import (
	"bytes"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Remetente entrega um e-mail. A fila fala com esta interface, e não com o SMTP, para o
// teste simular a falha sem servidor.
type Remetente interface {
	Enviar(ctx context.Context, email domain.Email) error
}

// Prazo de uma entrega inteira. Sem ele, um servidor que aceita a conexão e não responde
// prende o worker para sempre.
const prazoDeEnvio = 30 * time.Second

// RemetenteSMTP envia por SMTP com a biblioteca padrão.
type RemetenteSMTP struct {
	endereco  string
	host      string
	usuario   string
	senha     string
	remetente *mail.Address
}

// NewRemetenteSMTP confere o endereço do servidor e o remetente na subida.
func NewRemetenteSMTP(endereco, usuario, senha, remetente string) (*RemetenteSMTP, error) {
	host, _, err := net.SplitHostPort(endereco)
	if err != nil {
		return nil, fmt.Errorf("endereço do SMTP: %w", err)
	}
	de, err := mail.ParseAddress(remetente)
	if err != nil {
		return nil, fmt.Errorf("remetente dos e-mails: %w", err)
	}
	return &RemetenteSMTP{endereco: endereco, host: host, usuario: usuario, senha: senha, remetente: de}, nil
}

// Enviar entrega um e-mail com as versões em texto e em HTML.
func (r *RemetenteSMTP) Enviar(ctx context.Context, email domain.Email) error {
	para, err := mail.ParseAddress(email.Destinatario)
	if err != nil {
		return fmt.Errorf("destinatário inválido: %w", err)
	}
	mensagem, err := r.montar(email, para)
	if err != nil {
		return fmt.Errorf("montar a mensagem: %w", err)
	}

	ctx, cancelar := context.WithTimeout(ctx, prazoDeEnvio)
	defer cancelar()

	conexao, err := (&net.Dialer{}).DialContext(ctx, "tcp", r.endereco)
	if err != nil {
		return fmt.Errorf("conectar ao SMTP: %w", err)
	}
	if prazo, ok := ctx.Deadline(); ok {
		_ = conexao.SetDeadline(prazo)
	}
	cliente, err := smtp.NewClient(conexao, r.host)
	if err != nil {
		_ = conexao.Close()
		return fmt.Errorf("abrir a sessão SMTP: %w", err)
	}
	defer cliente.Close()

	if ok, _ := cliente.Extension("STARTTLS"); ok {
		if err := cliente.StartTLS(&tls.Config{ServerName: r.host, MinVersion: tls.VersionTLS12}); err != nil {
			return fmt.Errorf("negociar TLS: %w", err)
		}
	}
	if r.usuario != "" {
		// O PlainAuth da biblioteca padrão recusa mandar a senha por conexão sem TLS, a não
		// ser para localhost. É a proteção que se quer.
		if err := cliente.Auth(smtp.PlainAuth("", r.usuario, r.senha, r.host)); err != nil {
			return fmt.Errorf("autenticar no SMTP: %w", err)
		}
	}
	if err := cliente.Mail(r.remetente.Address); err != nil {
		return fmt.Errorf("informar o remetente: %w", err)
	}
	if err := cliente.Rcpt(para.Address); err != nil {
		return fmt.Errorf("informar o destinatário: %w", err)
	}
	corpo, err := cliente.Data()
	if err != nil {
		return fmt.Errorf("abrir o corpo: %w", err)
	}
	if _, err := corpo.Write(mensagem); err != nil {
		return fmt.Errorf("escrever o corpo: %w", err)
	}
	if err := corpo.Close(); err != nil {
		return fmt.Errorf("fechar o corpo: %w", err)
	}
	if err := cliente.Quit(); err != nil {
		return fmt.Errorf("encerrar a sessão SMTP: %w", err)
	}
	return nil
}

// montar escreve a mensagem em multipart/alternative: o leitor de e-mail escolhe o HTML e
// cai no texto puro quando não sabe mostrar HTML.
func (r *RemetenteSMTP) montar(email domain.Email, para *mail.Address) ([]byte, error) {
	// Quebra de linha no assunto permitiria injetar cabeçalho na mensagem.
	if strings.ContainsAny(email.Assunto, "\r\n") {
		return nil, errors.New("assunto com quebra de linha")
	}

	var corpo bytes.Buffer
	partes := multipart.NewWriter(&corpo)
	for _, parte := range []struct{ tipo, conteudo string }{
		{"text/plain; charset=utf-8", email.CorpoTexto},
		{"text/html; charset=utf-8", email.CorpoHTML},
	} {
		cabecalho := textproto.MIMEHeader{}
		cabecalho.Set("Content-Type", parte.tipo)
		cabecalho.Set("Content-Transfer-Encoding", "quoted-printable")
		w, err := partes.CreatePart(cabecalho)
		if err != nil {
			return nil, err
		}
		qp := quotedprintable.NewWriter(w)
		if _, err := qp.Write([]byte(parte.conteudo)); err != nil {
			return nil, err
		}
		if err := qp.Close(); err != nil {
			return nil, err
		}
	}
	if err := partes.Close(); err != nil {
		return nil, err
	}

	dominio := r.remetente.Address[strings.LastIndex(r.remetente.Address, "@")+1:]
	var mensagem bytes.Buffer
	for _, linha := range [][2]string{
		{"From", r.remetente.String()},
		{"To", para.String()},
		{"Subject", mime.QEncoding.Encode("utf-8", email.Assunto)},
		{"Date", time.Now().UTC().Format(time.RFC1123Z)},
		// O id do e-mail na fila vira o Message-ID: um reenvio depois de falha parcial chega
		// com o mesmo identificador.
		{"Message-ID", fmt.Sprintf("<%s@%s>", email.ID, dominio)},
		{"MIME-Version", "1.0"},
		{"Content-Type", fmt.Sprintf("multipart/alternative; boundary=%q", partes.Boundary())},
	} {
		fmt.Fprintf(&mensagem, "%s: %s\r\n", linha[0], linha[1])
	}
	mensagem.WriteString("\r\n")
	mensagem.Write(corpo.Bytes())
	return mensagem.Bytes(), nil
}
