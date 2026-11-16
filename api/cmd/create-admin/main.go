// Comando create-admin: o único caminho para o papel ADMIN (RN-015). Ninguém vira admin pela
// interface; o primeiro e os seguintes são criados por aqui, no servidor.
//
//	create-admin -email ana@exemplo.com -nome "Ana Souza"
//
// Conta existente é promovida. E-mail novo ganha uma conta sem senha: a pessoa entra pela
// loja com "Esqueci minha senha", recebe o código e define a senha. Nenhuma senha passa pela
// linha de comando.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net/mail"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/gustavushenrique/heartbeat3d/api/internal/config"
	"github.com/gustavushenrique/heartbeat3d/api/internal/credencial"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/acesso"
	"github.com/gustavushenrique/heartbeat3d/api/internal/token"
)

func main() {
	if err := executar(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "create-admin:", err)
		os.Exit(1)
	}
}

func executar(argumentos []string) error {
	opcoes := flag.NewFlagSet("create-admin", flag.ContinueOnError)
	endereco := opcoes.String("email", "", "e-mail da conta (obrigatório)")
	nome := opcoes.String("nome", "", "nome e sobrenome, exigido quando a conta ainda não existe")
	if err := opcoes.Parse(argumentos); err != nil {
		return err
	}
	if _, err := mail.ParseAddress(*endereco); err != nil || *endereco == "" {
		return errors.New("informe um e-mail válido em -email")
	}

	cfg, err := config.Carregar()
	if err != nil {
		return err
	}
	ctx, cancelar := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancelar()

	pool, err := postgres.Conectar(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	servico, err := acesso.New(acesso.Dependencias{
		Transacao: func(ctx context.Context, operacao func(acesso.Repositorio) error) error {
			return postgres.EmTransacao(ctx, pool, func(tx pgx.Tx) error {
				return operacao(postgres.NewAcessoRepo(tx))
			})
		},
		Leitura: postgres.NewAcessoRepo(pool),
		Cofre:   credencial.NewCofre(cfg.PasswordPepper),
		Emissor: token.NewEmissor(cfg.JWTSecret, cfg.ValidadeDoToken),
		AppURL:  cfg.AppURL,
	})
	if err != nil {
		return err
	}

	resultado, err := servico.CriarAdmin(ctx, *nome, *endereco)
	var deValidacao *domain.ErroDeValidacao
	if errors.As(err, &deValidacao) {
		return errors.New("a conta ainda não existe: informe nome e sobrenome em -nome")
	}
	if err != nil {
		return err
	}

	switch resultado {
	case acesso.AdminCriado:
		fmt.Printf("Conta de admin criada para %s, sem senha.\nPara entrar: na loja, use \"Esqueci minha senha\" em %s/conta/esqueci, informe o código do e-mail e defina a senha.\n", *endereco, cfg.AppURL)
	case acesso.AdminPromovido:
		fmt.Printf("%s agora é admin. Vale na próxima requisição, sem novo login.\n", *endereco)
	case acesso.AdminJaExistia:
		fmt.Printf("%s já era admin. Nada mudou.\n", *endereco)
	}
	return nil
}
