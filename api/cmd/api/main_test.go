package main

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/gustavushenrique/heartbeat3d/api/internal/bancoteste"
)

// Os testes de acesso passam pela cadeia inteira (rotas, serviço e repositório) contra um
// Postgres real: contagem de tentativas, unicidade e permissões só existem no banco.
var banco *bancoteste.Banco

func TestMain(m *testing.M) {
	ctx := context.Background()
	var err error
	if banco, err = bancoteste.Subir(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "banco de teste:", err)
		os.Exit(1)
	}
	codigo := m.Run()
	if err := banco.Encerrar(ctx); err != nil {
		fmt.Fprintln(os.Stderr, "encerrar o banco de teste:", err)
	}
	os.Exit(codigo)
}
