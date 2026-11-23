package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// PedidosAdminRepo lê e altera pedidos pelo admin (módulo 9.1). A mudança de status, o histórico, a
// auditoria e o e-mail vêm do repositório de pagamentos, na mesma transação.
type PedidosAdminRepo struct {
	*PagamentosRepo
	q *sqlc.Queries
}

// NewPedidosAdminRepo recebe o pool ou uma transação.
func NewPedidosAdminRepo(db sqlc.DBTX) *PedidosAdminRepo {
	return &PedidosAdminRepo{PagamentosRepo: NewPagamentosRepo(db), q: sqlc.New(db)}
}

// ListarDoAdmin devolve uma página da lista do admin, do mais novo para o mais antigo, e o total
// com os mesmos filtros.
func (r *PedidosAdminRepo) ListarDoAdmin(ctx context.Context, f domain.FiltroDePedidosDoAdmin, hoje time.Time) ([]domain.PedidoNaLista, int, error) {
	status, busca := texto(string(f.Status)), texto(f.Busca)
	dia := pgtype.Date{Time: hoje, Valid: true}
	total, err := r.q.ContarPedidosDoAdmin(ctx, sqlc.ContarPedidosDoAdminParams{Status: status, Busca: busca, SoAtrasados: f.Atrasados, Hoje: dia})
	if err != nil {
		return nil, 0, fmt.Errorf("contar pedidos do admin: %w", traduzir(err))
	}
	linhas, err := r.q.ListarPedidosDoAdmin(ctx, sqlc.ListarPedidosDoAdminParams{
		Status: status, Busca: busca, SoAtrasados: f.Atrasados, Hoje: dia,
		Limite: int32(f.PorPagina), Deslocamento: int32((f.Pagina - 1) * f.PorPagina),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("listar pedidos do admin: %w", traduzir(err))
	}
	pedidos := make([]domain.PedidoNaLista, 0, len(linhas))
	for _, l := range linhas {
		item, err := itemDoBanco(l.PedidoItem)
		if err != nil {
			return nil, 0, err
		}
		pedidos = append(pedidos, domain.PedidoNaLista{Pedido: pedidoDoBanco(l.Pedido), PrimeiroItem: item, QuantosItens: int(l.QuantosItens)})
	}
	return pedidos, int(total), nil
}

// Contagens devolve quantos pedidos há em cada status e quantos estão atrasados.
func (r *PedidosAdminRepo) Contagens(ctx context.Context, hoje time.Time) (domain.ContagensDosPedidos, error) {
	linhas, err := r.q.ContarPedidosPorStatus(ctx)
	if err != nil {
		return domain.ContagensDosPedidos{}, fmt.Errorf("contar pedidos por status: %w", traduzir(err))
	}
	c := domain.ContagensDosPedidos{PorStatus: map[domain.StatusPedido]int{}}
	for _, l := range linhas {
		c.PorStatus[domain.StatusPedido(l.Status)] = int(l.Quantidade)
		c.Total += int(l.Quantidade)
	}
	atrasados, err := r.q.ContarPedidosAtrasados(ctx, pgtype.Date{Time: hoje, Valid: true})
	if err != nil {
		return domain.ContagensDosPedidos{}, fmt.Errorf("contar pedidos atrasados: %w", traduzir(err))
	}
	c.Atrasados = int(atrasados)
	return c, nil
}

// DefinirNovaPrevisao grava a nova previsão de envio do admin (RN-077).
func (r *PedidosAdminRepo) DefinirNovaPrevisao(ctx context.Context, pedidoID uuid.UUID, data time.Time) error {
	err := r.q.DefinirNovaPrevisaoDeEnvio(ctx, sqlc.DefinirNovaPrevisaoDeEnvioParams{ID: pedidoID, Data: pgtype.Date{Time: data, Valid: true}})
	if err != nil {
		return fmt.Errorf("definir nova previsão de envio: %w", traduzir(err))
	}
	return nil
}
