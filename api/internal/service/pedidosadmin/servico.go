// Package pedidosadmin é o admin de pedidos (módulo 9.1, RN-077): a lista com os filtros e as
// contagens, o detalhe, as mudanças de status que o admin faz à mão e a nova previsão de envio do
// pedido atrasado. O cancelamento, que devolve o dinheiro, é do serviço de pagamentos.
package pedidosadmin

import (
	"context"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.PedidosAdminRepo.
type Repositorio interface {
	ListarDoAdmin(ctx context.Context, f domain.FiltroDePedidosDoAdmin, hoje time.Time) ([]domain.PedidoNaLista, int, error)
	Contagens(ctx context.Context, hoje time.Time) (domain.ContagensDosPedidos, error)
	BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	MudarStatus(ctx context.Context, pedidoID uuid.UUID, status domain.StatusPedido) error
	DefinirNovaPrevisao(ctx context.Context, pedidoID uuid.UUID, data time.Time) error
	RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
	EnfileirarEmail(ctx context.Context, e domain.Email) error
}

// Cancelamento é o cancelamento pela loja, com o estorno (RN-087, RN-088). Quem implementa é
// service/pagamentos.Servico.
type Cancelamento interface {
	CancelarPeloAdmin(ctx context.Context, pedidoID uuid.UUID, motivo string, autor domain.AutorDaEscrita) (domain.Pedido, error)
}

// Links monta o endereço do pedido com o token, para os e-mails (RN-078). Quem implementa é
// service/pedidos.Servico.
type Links interface {
	Link(id uuid.UUID) string
}

// Dependencias do serviço.
type Dependencias struct {
	Transacao    func(ctx context.Context, operacao func(Repositorio) error) error
	Leitura      Repositorio
	Cancelamento Cancelamento
	Links        Links
	Agora        func() time.Time
}

// Servico é o admin de pedidos.
type Servico struct {
	d Dependencias
}

// New monta o serviço.
func New(d Dependencias) *Servico {
	if d.Agora == nil {
		d.Agora = time.Now
	}
	return &Servico{d: d}
}

// Hoje é a data de hoje na loja, a referência do atraso (RN-077).
func (s *Servico) Hoje() time.Time { return domain.HojeNaLoja(s.d.Agora()) }

// Lista é uma página da lista do admin, com as contagens para os chips e os indicadores.
type Lista struct {
	Pedidos   []domain.PedidoNaLista
	Total     int
	Contagens domain.ContagensDosPedidos
	Hoje      time.Time
}

// Listar devolve a página pedida e as contagens de todos os pedidos.
func (s *Servico) Listar(ctx context.Context, f domain.FiltroDePedidosDoAdmin) (Lista, error) {
	hoje := s.Hoje()
	f.Busca = strings.TrimSpace(f.Busca)
	pedidos, total, err := s.d.Leitura.ListarDoAdmin(ctx, f, hoje)
	if err != nil {
		return Lista{}, err
	}
	contagens, err := s.d.Leitura.Contagens(ctx, hoje)
	if err != nil {
		return Lista{}, err
	}
	return Lista{Pedidos: pedidos, Total: total, Contagens: contagens, Hoje: hoje}, nil
}

// Obter devolve o pedido inteiro ao admin, inclusive o CPF e o telefone que o cliente não vê.
func (s *Servico) Obter(ctx context.Context, id uuid.UUID) (domain.Pedido, error) {
	return s.d.Leitura.BuscarPedido(ctx, id)
}

// Contadores são os números ao lado de "Pedidos" no menu do admin (PT-038).
type Contadores struct {
	AProduzir int
	Atrasados int
}

// Contar devolve os contadores do menu.
func (s *Servico) Contar(ctx context.Context) (Contadores, error) {
	c, err := s.d.Leitura.Contagens(ctx, s.Hoje())
	if err != nil {
		return Contadores{}, err
	}
	return Contadores{AProduzir: c.PorStatus[domain.PedidoPago] + c.PorStatus[domain.PedidoNaFila], Atrasados: c.Atrasados}, nil
}

// MudarStatus faz uma das mudanças que o admin pode fazer agora (RN-077). O cancelamento devolve
// o dinheiro e o cupom; o pronto para retirada avisa o cliente por e-mail (RN-164); as outras só
// mudam o status, com histórico e auditoria. A ida a AGUARDANDO_POSTAGEM é da etiqueta (RN-162).
func (s *Servico) MudarStatus(ctx context.Context, id uuid.UUID, para domain.StatusPedido, observacao string, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	observacao = strings.TrimSpace(observacao)
	if len([]rune(observacao)) > domain.MotivoMax {
		return domain.Pedido{}, &domain.ErroDeValidacao{Campos: map[string]string{"observacao": "No máximo 300 caracteres"}}
	}
	if para == domain.PedidoCancelado {
		return s.d.Cancelamento.CancelarPeloAdmin(ctx, id, observacao, autor)
	}
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		// RN-179: a retirada espera todos os itens impressos, como a etiqueta.
		if para == domain.PedidoAguardandoRetirada && p.Status == domain.PedidoImprimindo && !p.TudoImpresso() {
			return domain.ErrPecasPorImprimir
		}
		if !p.AdminPodeMudarPara(para) {
			return domain.ErrTransicaoInvalida
		}
		if err := r.MudarStatus(ctx, p.ID, para); err != nil {
			return err
		}
		usuario := autor.UsuarioID
		if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: para, Origem: domain.OrigemHistoricoAdmin, Observacao: observacao,
		}, &usuario); err != nil {
			return err
		}
		if err := r.RegistrarAuditoria(ctx, autor.Evento("pedido", p.ID, domain.AuditoriaStatus, map[string]domain.Alteracao{
			"status": {De: string(p.Status), Para: string(para)},
		})); err != nil {
			return err
		}
		if para != domain.PedidoAguardandoRetirada {
			return nil
		}
		// RN-164: o cliente fica sabendo que pode buscar a peça, e o local se combina pelo WhatsApp.
		e, err := email.ProntoParaRetirada(p.Cliente.Nome, p.Cliente.Email, p.NumeroExibido(), s.d.Links.Link(p.ID))
		if err != nil {
			return err
		}
		e.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: p.ID}
		return r.EnfileirarEmail(ctx, e)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	return s.d.Leitura.BuscarPedido(ctx, id)
}

// DefinirNovaPrevisao grava a nova previsão de envio do pedido atrasado (RN-077), no histórico e
// por e-mail ao cliente.
func (s *Servico) DefinirNovaPrevisao(ctx context.Context, id uuid.UUID, data time.Time, motivo string, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	motivo = strings.TrimSpace(motivo)
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, id)
		if err != nil {
			return err
		}
		if err := domain.ConferirNovaPrevisao(p.Status, data, s.Hoje(), motivo); err != nil {
			return err
		}
		if err := r.DefinirNovaPrevisao(ctx, p.ID, data); err != nil {
			return err
		}
		dataExibida := data.Format("02/01/2006")
		observacao := "Nova previsão de envio: " + dataExibida
		if motivo != "" {
			observacao += " (" + motivo + ")"
		}
		usuario := autor.UsuarioID
		if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: p.Status, Origem: domain.OrigemHistoricoAdmin, Observacao: observacao,
		}, &usuario); err != nil {
			return err
		}
		var antes any
		if anterior := p.PrevisaoDeEnvio(); anterior != nil {
			antes = anterior.Format(time.DateOnly)
		}
		if err := r.RegistrarAuditoria(ctx, autor.Evento("pedido", p.ID, domain.AuditoriaAlterar, map[string]domain.Alteracao{
			"previsao_de_envio": {De: antes, Para: data.Format(time.DateOnly)},
		})); err != nil {
			return err
		}
		e, err := email.PrevisaoAtualizada(p.Cliente.Nome, p.Cliente.Email, p.NumeroExibido(), s.d.Links.Link(p.ID), dataExibida, motivo)
		if err != nil {
			return err
		}
		e.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: p.ID}
		return r.EnfileirarEmail(ctx, e)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	return s.d.Leitura.BuscarPedido(ctx, id)
}
