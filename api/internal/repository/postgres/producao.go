package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// ProducaoRepo lê os itens para os lotes e a fila pública e grava o andamento da impressão e a
// configuração de produção (módulo 9.3). O pedido, o status, o histórico, a auditoria, a etiqueta e
// o remetente vêm do repositório de envio, na mesma transação.
type ProducaoRepo struct {
	*EnvioRepo
	q *sqlc.Queries
}

// NewProducaoRepo recebe o pool ou uma transação.
func NewProducaoRepo(db sqlc.DBTX) *ProducaoRepo {
	return &ProducaoRepo{EnvioRepo: NewEnvioRepo(db), q: sqlc.New(db)}
}

// ItensParaProduzir devolve os itens dos pedidos nos status pedidos, do pagamento mais antigo para o
// mais novo (RN-090). Com soNaoImpressos, só os que ainda não saíram da impressora.
func (r *ProducaoRepo) ItensParaProduzir(ctx context.Context, status []domain.StatusPedido, soNaoImpressos bool) ([]domain.ItemParaProduzir, error) {
	textos := make([]string, 0, len(status))
	for _, s := range status {
		textos = append(textos, string(s))
	}
	linhas, err := r.q.ItensParaProduzir(ctx, sqlc.ItensParaProduzirParams{Status: textos, SoNaoImpressos: soNaoImpressos})
	if err != nil {
		return nil, fmt.Errorf("listar os itens para produzir: %w", traduzir(err))
	}
	itens := make([]domain.ItemParaProduzir, 0, len(linhas))
	for _, l := range linhas {
		item, err := itemDoBanco(sqlc.PedidoItem{ID: l.ID, Detalhe: l.Detalhe})
		if err != nil {
			return nil, err
		}
		itens = append(itens, domain.ItemParaProduzir{
			ItemID: l.ID, PedidoID: l.PedidoID, Numero: l.Numero, StatusPedido: domain.StatusPedido(l.Status),
			PagoEm: ponteiroDeMomento(l.PagoEm), Tipo: l.Tipo, Titulo: l.Titulo, TipoRotulo: l.TipoRotulo,
			Material: l.Material.String, Paleta: l.PaletaNome, TextoPersonalizado: l.TextoPersonalizado.String,
			Detalhe: item.Detalhe, Quantidade: l.Quantidade, ImpressoEm: ponteiroDeMomento(l.ImpressoEm),
			Cidade: l.EntregaCidade.String, UF: l.EntregaUf.String,
			NomesDasCores: [3]string{l.CorBaseNome, l.CorTextoNome, l.CorDestaqueNome},
		})
	}
	return itens, nil
}

// MarcarItemImpresso grava o item como impresso por quem marcou (RN-179). Devolve false quando ele
// já estava marcado.
func (r *ProducaoRepo) MarcarItemImpresso(ctx context.Context, pedidoID, itemID, usuarioID uuid.UUID, em time.Time) (bool, error) {
	linhas, err := r.q.MarcarItemImpresso(ctx, sqlc.MarcarItemImpressoParams{
		ID: itemID, PedidoID: pedidoID, ImpressoEm: pgtype.Timestamptz{Time: em, Valid: true},
		ImpressoPor: uuid.NullUUID{UUID: usuarioID, Valid: true},
	})
	if err != nil {
		return false, fmt.Errorf("marcar o item impresso: %w", traduzir(err))
	}
	return linhas > 0, nil
}

// DesmarcarItemImpresso volta o item para "por imprimir" (RN-179). Devolve false quando ele não
// estava marcado.
func (r *ProducaoRepo) DesmarcarItemImpresso(ctx context.Context, pedidoID, itemID uuid.UUID) (bool, error) {
	linhas, err := r.q.DesmarcarItemImpresso(ctx, sqlc.DesmarcarItemImpressoParams{ID: itemID, PedidoID: pedidoID})
	if err != nil {
		return false, fmt.Errorf("desmarcar o item impresso: %w", traduzir(err))
	}
	return linhas > 0, nil
}

// TemEtiqueta diz se o pedido já tem etiqueta, em qualquer passo: com ela começada, o andamento da
// impressão não volta (RN-179).
func (r *ProducaoRepo) TemEtiqueta(ctx context.Context, pedidoID uuid.UUID) (bool, error) {
	_, err := r.BuscarEtiqueta(ctx, pedidoID)
	if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return false, nil
	}
	return err == nil, err
}

// ConfiguracaoDeProducao lê a capacidade e o prazo base da configuração da loja (RN-091).
func (r *ProducaoRepo) ConfiguracaoDeProducao(ctx context.Context) (domain.ConfiguracaoDeProducao, error) {
	c, err := r.q.ConfiguracaoDaLoja(ctx)
	if err != nil {
		return domain.ConfiguracaoDeProducao{}, fmt.Errorf("ler a configuração de produção: %w", traduzir(err))
	}
	return domain.ConfiguracaoDeProducao{PecasPorDia: c.PecasPorDia, PrazoBaseDias: c.PrazoBaseDias}, nil
}

// SalvarConfiguracaoDeProducao grava a capacidade e o prazo base já conferidos.
func (r *ProducaoRepo) SalvarConfiguracaoDeProducao(ctx context.Context, c domain.ConfiguracaoDeProducao) error {
	err := r.q.SalvarConfiguracaoDeProducao(ctx, sqlc.SalvarConfiguracaoDeProducaoParams{
		PecasPorDia: c.PecasPorDia, PrazoBaseDias: c.PrazoBaseDias,
	})
	if err != nil {
		return fmt.Errorf("salvar a configuração de produção: %w", traduzir(err))
	}
	return nil
}
