package carrinho

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// RepositorioDeCupons é o que a aplicação do cupom lê do banco. O carrinho usa o pool; o pedido,
// a transação dele, com as linhas do cupom travadas (RN-069). Quem implementa é
// repository/postgres.CuponsRepo.
type RepositorioDeCupons interface {
	CupomPorCodigo(ctx context.Context, codigo string) (domain.Cupom, error)
	CuponsAutomaticos(ctx context.Context) ([]domain.Cupom, error)
	TravarCupons(ctx context.Context, ids []uuid.UUID) error
	UsosDosCupons(ctx context.Context, ids []uuid.UUID, usuarioID *uuid.UUID, cpf string) (map[uuid.UUID]domain.UsosDoCupom, error)
	ClienteTemPedidoPago(ctx context.Context, usuarioID *uuid.UUID, cpf string) (bool, error)
}

// ClienteDaCompra é quem compra, até onde se sabe: a conta da sessão e o CPF digitado (ou o da
// conta). Os dois vazios é o visitante que ainda não informou o CPF (RN-064).
type ClienteDaCompra struct {
	UsuarioID *uuid.UUID
	CPF       string
}

func (c ClienteDaCompra) conhecido() bool { return c.UsuarioID != nil || c.CPF != "" }

// ResultadoDoCupom é o cupom aplicado, o motivo da recusa do digitado e o aviso de primeira compra.
type ResultadoDoCupom struct {
	Aplicado                 *domain.CupomAplicado
	Recusa                   *domain.RecusaDoCupom
	PrimeiraCompraNoCheckout bool
}

// AplicarCupom escolhe o cupom do carrinho (RN-060 a RN-068): o digitado e os automáticos, e
// vence o de maior desconto. Com travar, as linhas dos candidatos ficam travadas até o fim da
// transação antes da contagem de usos: é o que impede o 201º pedido de "as 200 primeiras".
func AplicarCupom(ctx context.Context, r RepositorioDeCupons, codigo string, itens []domain.ItemCalculado, freteMaisBarato *int64, cliente ClienteDaCompra, hoje time.Time, travar bool) (ResultadoDoCupom, error) {
	var resultado ResultadoDoCupom
	var candidatos []domain.CandidatoACupom
	if codigo != "" {
		digitado, err := r.CupomPorCodigo(ctx, codigo)
		switch {
		case errors.Is(err, domain.ErrCupomInvalido):
			resultado.Recusa = &domain.RecusaDoCupom{Codigo: codigo, Erro: domain.ErrCupomInvalido}
		case err != nil:
			return resultado, err
		default:
			candidatos = append(candidatos, domain.CandidatoACupom{Cupom: digitado, Digitado: true})
		}
	}
	automaticos, err := r.CuponsAutomaticos(ctx)
	if err != nil {
		return resultado, err
	}
	for _, a := range automaticos {
		if len(candidatos) == 0 || a.ID != candidatos[0].Cupom.ID {
			candidatos = append(candidatos, domain.CandidatoACupom{Cupom: a})
		}
	}
	if len(candidatos) == 0 {
		return resultado, nil
	}

	ids := make([]uuid.UUID, 0, len(candidatos))
	for _, c := range candidatos {
		ids = append(ids, c.Cupom.ID)
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
	if travar {
		if err := r.TravarCupons(ctx, ids); err != nil {
			return resultado, err
		}
	}
	usos, err := r.UsosDosCupons(ctx, ids, cliente.UsuarioID, cliente.CPF)
	if err != nil {
		return resultado, err
	}
	for i := range candidatos {
		candidatos[i].Uso = usos[candidatos[i].Cupom.ID]
	}

	quem := domain.ClienteDoCupom{Conhecido: cliente.conhecido()}
	if quem.Conhecido {
		pago, err := r.ClienteTemPedidoPago(ctx, cliente.UsuarioID, cliente.CPF)
		if err != nil {
			return resultado, err
		}
		quem.PrimeiraCompra = !pago
	} else {
		// RN-064: o visitante vê o aviso; o desconto aparece no checkout, com o CPF.
		resultado.PrimeiraCompraNoCheckout = slices.ContainsFunc(automaticos, func(c domain.Cupom) bool { return c.SoPrimeiraCompra && c.Vigente(hoje) })
	}

	aplicado, recusa := domain.EscolherCupom(candidatos, itens, freteMaisBarato, quem, hoje)
	resultado.Aplicado = aplicado
	if recusa != nil {
		resultado.Recusa = recusa
	}
	return resultado, nil
}
