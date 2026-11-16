package acesso

import (
	"context"
	"log/slog"
	"time"
)

const (
	// O código encerrado (usado, substituído ou vencido) fica um dia, para investigar um
	// problema de entrega, e sai.
	guardaDosCodigos = 24 * time.Hour
	// A sessão revogada ou vencida fica 30 dias: é o que permite reconhecer o reuso de um
	// refresh antigo e explicar à pessoa por que ela foi desconectada.
	guardaDasSessoes = 30 * 24 * time.Hour
)

// RepositorioDaFaxina é o que as rotinas de limpeza precisam do banco.
type RepositorioDaFaxina interface {
	ApagarCodigosEncerrados(ctx context.Context, antesDe time.Time) (int64, error)
	ApagarSessoesEncerradas(ctx context.Context, antesDe time.Time) (int64, error)
	ApagarCadastrosPendentesVencidos(ctx context.Context) (int64, error)
}

// Faxina reúne as rotinas do worker que impedem as tabelas de acesso de crescer sem teto
// (docs/base/stack.md). Cada método é uma rotina, testável sem esperar o horário.
type Faxina struct {
	repositorio RepositorioDaFaxina
	agora       func() time.Time
}

// NewFaxina monta as rotinas com o relógio do sistema.
func NewFaxina(repositorio RepositorioDaFaxina) *Faxina {
	return &Faxina{repositorio: repositorio, agora: time.Now}
}

// LimparCodigos apaga os códigos encerrados há mais de um dia.
func (f *Faxina) LimparCodigos(ctx context.Context) error {
	quantos, err := f.repositorio.ApagarCodigosEncerrados(ctx, f.agora().Add(-guardaDosCodigos))
	if err != nil {
		return err
	}
	if quantos > 0 {
		slog.InfoContext(ctx, "códigos de verificação apagados", "quantidade", quantos)
	}
	return nil
}

// LimparSessoes apaga as sessões vencidas ou revogadas há mais de 30 dias.
func (f *Faxina) LimparSessoes(ctx context.Context) error {
	quantas, err := f.repositorio.ApagarSessoesEncerradas(ctx, f.agora().Add(-guardaDasSessoes))
	if err != nil {
		return err
	}
	if quantas > 0 {
		slog.InfoContext(ctx, "sessões encerradas apagadas", "quantidade", quantas)
	}
	return nil
}

// ApagarCadastrosPendentes remove os cadastros não verificados há 7 dias: e-mail digitado
// errado não pode travar o cadastro de quem é dono dele (docs/features/acesso.md).
func (f *Faxina) ApagarCadastrosPendentes(ctx context.Context) error {
	quantos, err := f.repositorio.ApagarCadastrosPendentesVencidos(ctx)
	if err != nil {
		return err
	}
	if quantos > 0 {
		slog.InfoContext(ctx, "cadastros pendentes apagados", "quantidade", quantos)
	}
	return nil
}
