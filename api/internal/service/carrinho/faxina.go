package carrinho

import (
	"context"
	"log/slog"
	"time"
)

// guardaDasCotacoes é quanto a cotação vencida fica no banco: um dia, para investigar a
// reclamação de quem viu um frete e pagou outro; depois disso ela não serve a ninguém
// (docs/features/pedidos.md).
const guardaDasCotacoes = 24 * time.Hour

// RepositorioDaFaxina é o que a limpeza precisa do banco.
type RepositorioDaFaxina interface {
	ApagarCotacoesVencidas(ctx context.Context, antesDe time.Time) (int64, error)
}

// Faxina é a rotina do worker que impede a tabela de cotações de crescer sem teto: toda visita
// ao carrinho com CEP grava uma.
type Faxina struct {
	repositorio RepositorioDaFaxina
	agora       func() time.Time
}

// NewFaxina monta a rotina com o relógio do sistema.
func NewFaxina(repositorio RepositorioDaFaxina) *Faxina {
	return &Faxina{repositorio: repositorio, agora: time.Now}
}

// LimparCotacoes apaga as cotações vencidas há mais de um dia.
func (f *Faxina) LimparCotacoes(ctx context.Context) error {
	quantas, err := f.repositorio.ApagarCotacoesVencidas(ctx, f.agora().Add(-guardaDasCotacoes))
	if err != nil {
		return err
	}
	if quantas > 0 {
		slog.InfoContext(ctx, "cotações de frete vencidas apagadas", "quantidade", quantas)
	}
	return nil
}
