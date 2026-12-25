// Package pagamentos cobra o pedido, recebe o aviso do gateway, expira o pedido não pago, cancela
// a pedido do cliente e estorna (RN-080 a RN-089).
//
// Ordem das travas, sempre a mesma: primeiro o pedido, depois o pagamento. Cobrança, aviso,
// cancelamento, estorno e expiração esperam uns pelos outros, e nenhum par se trava em círculo.
package pagamentos

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
	"github.com/gustavushenrique/heartbeat3d/api/internal/pagamento"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.PagamentosRepo.
type Repositorio interface {
	BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error
	RegistrarContestacao(ctx context.Context, pag domain.Pagamento, contestacaoID string) (bool, error)
	EnfileirarEmail(ctx context.Context, e domain.Email) error
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error

	CriarPagamento(ctx context.Context, p domain.Pagamento) error
	AtualizarPagamento(ctx context.Context, p domain.Pagamento) error
	BuscarPagamentoPorChave(ctx context.Context, chave uuid.UUID) (domain.Pagamento, error)
	BuscarPagamentoPorOrder(ctx context.Context, gateway, orderID string) (domain.Pagamento, error)
	BuscarPagamentoPorID(ctx context.Context, id uuid.UUID) (domain.Pagamento, error)
	BuscarPagamentoParaEstornar(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error)
	UltimoPagamento(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error)
	PagamentoPendente(ctx context.Context, pedidoID uuid.UUID) (domain.Pagamento, error)
	ListarPagamentos(ctx context.Context, pedidoID uuid.UUID) ([]domain.Pagamento, error)
	EncerrarPagamentosPendentes(ctx context.Context, pedidoID uuid.UUID, situacao domain.SituacaoPagamento) error

	CriarEstorno(ctx context.Context, e domain.Estorno) error
	BuscarEstornoPorChave(ctx context.Context, chave uuid.UUID) (domain.Estorno, error)
	ListarEstornos(ctx context.Context, pagamentoID uuid.UUID) ([]domain.Estorno, error)
	ListarEstornosDoPedido(ctx context.Context, pedidoID uuid.UUID) ([]domain.Estorno, error)
	TaxaDevolvida(ctx context.Context, pagamentoID uuid.UUID) (int64, error)

	RegistrarAviso(ctx context.Context, a domain.AvisoDoGateway) (uuid.UUID, bool, error)
	MarcarAvisoProcessado(ctx context.Context, id uuid.UUID) error
	MarcarAvisoComErro(ctx context.Context, id uuid.UUID, motivo string) error
	AvisosParaReprocessar(ctx context.Context, maximoTentativas, limite int32) ([]domain.AvisoDoGateway, error)

	CobrancasParaConferir(ctx context.Context, gateway string, limite int32) ([]domain.CobrancaAConferir, error)
	CobrancasDePedidosVencidos(ctx context.Context, gateway string, limite int32) ([]domain.CobrancaAConferir, error)

	MarcarPedidoPago(ctx context.Context, pedidoID uuid.UUID, envioPrevisto time.Time) error
	MudarStatus(ctx context.Context, pedidoID uuid.UUID, status domain.StatusPedido) error
	PedidosVencidos(ctx context.Context, limite int32) ([]uuid.UUID, error)
	ConfirmarUsoDoCupom(ctx context.Context, pedidoID uuid.UUID) error
	LiberarUsoDoPedidoCancelado(ctx context.Context, pedidoID uuid.UUID) error
}

// Pedidos é a regra de acesso ao pedido e o link dos e-mails, do módulo de pedidos (RN-078).
// Quem implementa é service/pedidos.Servico.
type Pedidos interface {
	Alcanca(p domain.Pedido, atual *sessao.Atual, token string) bool
	Link(id uuid.UUID) string
}

// Dependencias do serviço.
type Dependencias struct {
	Transacao func(ctx context.Context, operacao func(Repositorio) error) error
	Leitura   Repositorio
	Gateway   pagamento.Gateway
	Pedidos   Pedidos
}

// Servico é o módulo de pagamentos.
type Servico struct {
	transacao func(ctx context.Context, operacao func(Repositorio) error) error
	leitura   Repositorio
	gateway   pagamento.Gateway
	pedidos   Pedidos
}

// New monta o serviço.
func New(d Dependencias) *Servico {
	return &Servico{transacao: d.Transacao, leitura: d.Leitura, gateway: d.Gateway, pedidos: d.Pedidos}
}

const (
	// Avisos que falharam são tentados de novo pelo worker até este limite.
	tentativasDoAviso = 10
	// Quantos pedidos vencidos e avisos a rotina trata por rodada.
	lotePorRodada = 50
)

// O espaço dos ids derivados: a mesma operação automática gera sempre a mesma chave de
// idempotência, e a nova tentativa não estorna duas vezes.
var espacoDasChaves = uuid.MustParse("6f1c2b8e-4d3a-4e5f-9a7b-1c2d3e4f5a6b")

func chaveDerivada(rotulo string, id uuid.UUID) uuid.UUID {
	return uuid.NewSHA1(espacoDasChaves, []byte(rotulo+":"+id.String()))
}

// ---------- Cobrança ----------

// Cobrar cria a cobrança do pedido na forma escolhida no checkout (RN-080). Pix pendente devolve
// o mesmo Pix; cartão recusado pode ser tentado de novo dentro do prazo (RN-082). O pedido fica
// travado durante a chamada ao gateway: o segundo clique espera e encontra a cobrança do primeiro,
// e a expiração não cancela um pedido no meio do pagamento.
func (s *Servico) Cobrar(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token string, chave uuid.UUID, cartao *pagamento.Cartao) (domain.Pagamento, error) {
	var cobrado domain.Pagamento
	err := s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if !s.pedidos.Alcanca(p, atual, token) {
			return domain.ErrPedidoNaoEncontrado
		}
		// O mesmo clique repetido devolve a mesma cobrança.
		if feito, err := r.BuscarPagamentoPorChave(ctx, chave); err == nil {
			if feito.PedidoID != p.ID {
				return domain.ErrIdempotenciaConflito
			}
			cobrado = feito
			return nil
		} else if !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return err
		}
		if !domain.AguardaPagamento(p, time.Now()) {
			return domain.ErrPedidoNaoAguardaPagamento
		}
		parcelas := 0
		if cartao != nil {
			parcelas = cartao.Parcelas
		}
		if (p.FormaPagamento == domain.PagamentoCartao) != (cartao != nil) {
			return &domain.ErroDeValidacao{Campos: map[string]string{"token_cartao": "Preencha os dados do cartão"}}
		}
		if err := domain.ConferirParcelas(p.FormaPagamento, parcelas); err != nil {
			return err
		}
		if pendente, err := r.PagamentoPendente(ctx, p.ID); err == nil {
			// RN-082: o Pix gerado vale até o prazo; o cartão em análise espera a resposta.
			if pendente.Forma == domain.PagamentoPix {
				cobrado = pendente
				return nil
			}
			return domain.ErrPagamentoJaIniciado
		} else if !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return err
		}

		novo := domain.Pagamento{
			ID: domain.NovoID(), PedidoID: p.ID, Forma: p.FormaPagamento, Gateway: domain.GatewayMercadoPago,
			ValorCentavos: p.TotalCentavos(), Parcelas: parcelas, Chave: chave,
		}
		pedido := pagamento.Cobranca{
			Referencia: novo.ID.String(), ValorCentavos: novo.ValorCentavos, ExpiraEm: p.PagamentoExpiraEm, Chave: chave,
			Pagador: pagamento.Pagador{Nome: p.Cliente.Nome, Email: p.Cliente.Email, CPF: p.Cliente.CPF},
		}
		var situacao pagamento.Situacao
		if cartao != nil {
			situacao, err = s.gateway.CobrarCartao(ctx, pedido, *cartao)
		} else {
			situacao, err = s.gateway.CobrarPix(ctx, pedido)
		}
		if err != nil {
			return err
		}
		aplicarLeitura(&novo, situacao)
		// RN-081: mesmo aprovado na hora, o pedido só muda com o aviso do gateway.
		if err := r.CriarPagamento(ctx, novo); err != nil {
			return err
		}
		cobrado = novo
		return nil
	})
	return cobrado, err
}

// aplicarLeitura copia para o pagamento o que o gateway disse.
func aplicarLeitura(p *domain.Pagamento, s pagamento.Situacao) {
	p.GatewayOrderID = s.OrderID
	if s.TransacaoID != "" {
		p.GatewayPagamentoID = s.TransacaoID
	}
	p.Situacao, p.SituacaoDetalhe = s.Situacao, s.Detalhe
	if s.ValorClienteCentavos != nil {
		p.ValorClienteCentavos = s.ValorClienteCentavos
	}
	if s.Pix != nil {
		p.Pix = s.Pix
	}
	if s.ExpiraEm != nil {
		p.ExpiraEm = s.ExpiraEm
	}
	if s.Situacao.Aprovado() && p.AprovadoEm == nil {
		agora := time.Now().UTC()
		p.AprovadoEm = &agora
	}
}

// SituacaoDoPagamento é o que a página do pedido consulta enquanto espera (RN-081).
type SituacaoDoPagamento struct {
	Pedido    domain.Pedido
	Pagamento *domain.Pagamento
}

// Situacao devolve o pedido e a última cobrança dele a quem alcança o pedido.
func (s *Servico) Situacao(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token string) (SituacaoDoPagamento, error) {
	p, err := s.leitura.BuscarPedido(ctx, pedidoID)
	if err != nil {
		return SituacaoDoPagamento{}, err
	}
	if !s.pedidos.Alcanca(p, atual, token) {
		return SituacaoDoPagamento{}, domain.ErrPedidoNaoEncontrado
	}
	resultado := SituacaoDoPagamento{Pedido: p}
	ultimo, err := s.leitura.UltimoPagamento(ctx, p.ID)
	switch {
	case err == nil:
		resultado.Pagamento = &ultimo
	case !errors.Is(err, domain.ErrRegistroNaoEncontrado):
		return SituacaoDoPagamento{}, err
	}
	return resultado, nil
}

// ---------- Aviso do gateway ----------

// ReceberAviso confere a assinatura, grava o aviso e tenta tratá-lo (RN-081). Falha no
// tratamento não volta como erro: o aviso fica gravado, e o worker tenta de novo. Só a
// assinatura inválida é recusada.
func (s *Servico) ReceberAviso(ctx context.Context, cabecalhos http.Header, consulta map[string]string, corpo []byte) error {
	conferido, err := s.gateway.ConferirAviso(cabecalhos, consulta, corpo)
	if err != nil {
		return err
	}
	aviso := domain.AvisoDoGateway{
		ID: domain.NovoID(), Gateway: domain.GatewayMercadoPago, EventoID: conferido.EventoID,
		Tipo: conferido.Tipo, RecursoID: conferido.RecursoID, Payload: corpo,
	}
	id, tratar, err := s.leitura.RegistrarAviso(ctx, aviso)
	if err != nil {
		return err
	}
	if !tratar {
		return nil
	}
	aviso.ID = id
	s.tratarAviso(ctx, aviso)
	return nil
}

// ReprocessarAvisos tenta de novo os avisos que falharam. Roda no worker.
func (s *Servico) ReprocessarAvisos(ctx context.Context) (int, error) {
	avisos, err := s.leitura.AvisosParaReprocessar(ctx, tentativasDoAviso, lotePorRodada)
	if err != nil {
		return 0, err
	}
	for _, a := range avisos {
		s.tratarAviso(ctx, a)
	}
	return len(avisos), nil
}

func (s *Servico) tratarAviso(ctx context.Context, a domain.AvisoDoGateway) {
	var err error
	switch a.Tipo {
	case domain.AvisoDeOrder:
		err = s.tratarOrder(ctx, a.RecursoID)
	case domain.AvisoDeContestacao:
		err = s.tratarContestacao(ctx, a.RecursoID)
	default:
		// Outro tipo de aviso (marcado por engano no painel): fica gravado, sem efeito.
		slog.InfoContext(ctx, "aviso do gateway sem tratamento", "tipo", a.Tipo, "recurso", a.RecursoID)
	}
	if err != nil {
		slog.WarnContext(ctx, "aviso do gateway não tratado; o worker tenta de novo", "tipo", a.Tipo, "recurso", a.RecursoID, "erro", err)
		if errMarcar := s.leitura.MarcarAvisoComErro(ctx, a.ID, err.Error()); errMarcar != nil {
			slog.ErrorContext(ctx, "falha ao marcar o aviso com erro", "erro", errMarcar)
		}
		return
	}
	if err := s.leitura.MarcarAvisoProcessado(ctx, a.ID); err != nil {
		slog.ErrorContext(ctx, "falha ao marcar o aviso processado", "erro", err)
	}
}

// tratarOrder lê a order no gateway e leva o pedido ao que ela diz (RN-081). O aviso só avisa: a
// situação é sempre a lida aqui.
func (s *Servico) tratarOrder(ctx context.Context, orderID string) error {
	situacao, err := s.gateway.Consultar(ctx, orderID)
	if err != nil {
		return err
	}
	referencia, err := uuid.Parse(situacao.Referencia)
	if err != nil {
		return fmt.Errorf("order %s sem referência da loja: %q", orderID, situacao.Referencia)
	}
	// Leitura sem trava, só para achar o pedido: as travas vêm na ordem pedido → pagamento.
	atual, err := s.leitura.BuscarPagamentoPorID(ctx, referencia)
	if err != nil {
		// A cobrança ainda não foi gravada (o aviso chegou antes do fim da transação): o worker
		// tenta de novo.
		return err
	}
	var valores *pagamento.Valores
	if situacao.Situacao.Aprovado() {
		// A taxa só existe no pagamento aprovado. Fora da transação: é uma chamada externa.
		if v, err := s.gateway.Valores(ctx, referencia.String()); err == nil {
			valores = &v
		} else {
			slog.WarnContext(ctx, "taxa do pagamento não lida; fica para a próxima leitura", "pagamento", referencia, "erro", err)
		}
	}
	return s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, atual.PedidoID)
		if err != nil {
			return err
		}
		pag, err := r.BuscarPagamentoPorOrder(ctx, domain.GatewayMercadoPago, orderID)
		if err != nil {
			return err
		}
		eraAprovado := pag.Situacao.Aprovado()
		aplicarLeitura(&pag, situacao)
		if valores != nil {
			pag.TaxaCentavos, pag.LiquidoCentavos = &valores.TaxaCentavos, &valores.LiquidoCentavos
		}

		switch {
		case situacao.Situacao.Aprovado() && p.Status == domain.PedidoAguardandoPagamento:
			// O cartão aprovado na hora já chegou gravado como aprovado; é o aviso que muda o
			// pedido (RN-081).
			if err := r.AtualizarPagamento(ctx, pag); err != nil {
				return err
			}
			return s.confirmarPagamento(ctx, r, p, pag)
		case situacao.Situacao == domain.PagamentoAprovado && (p.Status == domain.PedidoCancelado || !eraAprovado):
			// Pago com o pedido já cancelado (o prazo venceu antes do aviso), ou um segundo
			// pagamento do pedido já pago: devolve tudo sozinho (docs/features/pagamentos.md).
			return s.devolverPagamentoTardio(ctx, r, p, pag)
		default:
			return r.AtualizarPagamento(ctx, pag)
		}
	})
}

// confirmarPagamento leva o pedido a PAGO e daí à fila (RN-081, RN-165), confirma o cupom
// (RN-069) e avisa o cliente.
func (s *Servico) confirmarPagamento(ctx context.Context, r Repositorio, p domain.Pedido, pag domain.Pagamento) error {
	// RN-077: a previsão de envio conta a partir da confirmação do pagamento.
	if err := r.MarcarPedidoPago(ctx, p.ID, domain.DataPrevistaDeEnvio(time.Now(), p.DiasProducao)); err != nil {
		return err
	}
	detalhe := "Pix"
	if pag.Forma == domain.PagamentoCartao {
		detalhe = fmt.Sprintf("Cartão em %dx", pag.Parcelas)
	}
	if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
		StatusAnterior: p.Status, StatusNovo: domain.PedidoPago, Origem: domain.OrigemHistoricoWebhook,
		Observacao: "Pagamento confirmado: " + detalhe,
	}, nil); err != nil {
		return err
	}
	if err := r.MudarStatus(ctx, p.ID, domain.PedidoNaFila); err != nil {
		return err
	}
	if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
		StatusAnterior: domain.PedidoPago, StatusNovo: domain.PedidoNaFila, Origem: domain.OrigemHistoricoSistema,
		Observacao: "Entrou na fila de impressão",
	}, nil); err != nil {
		return err
	}
	if err := r.ConfirmarUsoDoCupom(ctx, p.ID); err != nil {
		return err
	}
	e, err := email.PagamentoAprovado(p.Cliente.Nome, p.Cliente.Email, s.dadosDoEmail(p, pag.ValorCentavos, pag.Forma))
	if err != nil {
		return err
	}
	return r.EnfileirarEmail(ctx, comReferencia(e, p.ID))
}

// devolverPagamentoTardio estorna o pagamento que chegou com o pedido já cancelado ou já pago por
// outra cobrança. A chave vem do pagamento: a nova tentativa do aviso não estorna duas vezes.
func (s *Servico) devolverPagamentoTardio(ctx context.Context, r Repositorio, p domain.Pedido, pag domain.Pagamento) error {
	chave := chaveDerivada("estorno-tardio", pag.ID)
	feito, err := s.gateway.Estornar(ctx, pag.GatewayOrderID, pag.GatewayPagamentoID, nil, chave)
	if err != nil {
		return fmt.Errorf("estornar pagamento tardio: %w", err)
	}
	pag.Situacao = domain.PagamentoEstornado
	if err := r.AtualizarPagamento(ctx, pag); err != nil {
		return err
	}
	motivo := "Pagamento recebido com o pedido já cancelado"
	if p.Status != domain.PedidoCancelado {
		motivo = "Pagamento em duplicidade"
	}
	estorno := domain.Estorno{
		ID: domain.NovoID(), PagamentoID: pag.ID, ValorCentavos: pag.ValorCentavos, IncluiFrete: true,
		Motivo: motivo, Origem: domain.EstornoPeloSistema, Situacao: feito.Situacao, GatewayID: feito.ID, Chave: chave,
	}
	// A taxa que voltou entra no custo de transação do painel financeiro, como nos outros estornos.
	estorno.TaxaDevolvidaCentavos = s.taxaDevolvidaAgora(ctx, r, pag)
	if err := r.CriarEstorno(ctx, estorno); err != nil {
		return err
	}
	if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
		StatusAnterior: p.Status, StatusNovo: p.Status, Origem: domain.OrigemHistoricoSistema,
		Observacao: motivo + ": " + domain.Reais(pag.ValorCentavos) + " devolvidos",
	}, nil); err != nil {
		return err
	}
	e, err := email.EstornoFeito(p.Cliente.Nome, p.Cliente.Email, s.dadosDoEmail(p, pag.ValorCentavos, pag.Forma))
	if err != nil {
		return err
	}
	return r.EnfileirarEmail(ctx, comReferencia(e, p.ID))
}

// tratarContestacao registra a contestação no pedido (RN-089), uma vez só: o gateway avisa de novo a
// cada mudança dela, e o aviso repetido não grava outra linha nem outro histórico. O tratamento é
// da PT-068.
func (s *Servico) tratarContestacao(ctx context.Context, contestacaoID string) error {
	referencia, err := s.gateway.ReferenciaDaContestacao(ctx, contestacaoID)
	if err != nil {
		return err
	}
	id, err := uuid.Parse(referencia)
	if err != nil {
		return fmt.Errorf("contestação %s sem referência da loja: %q", contestacaoID, referencia)
	}
	pag, err := s.leitura.BuscarPagamentoPorID(ctx, id)
	if err != nil {
		return err
	}
	return s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pag.PedidoID)
		if err != nil {
			return err
		}
		nova, err := r.RegistrarContestacao(ctx, pag, contestacaoID)
		if err != nil || !nova {
			return err
		}
		return r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: p.Status, Origem: domain.OrigemHistoricoWebhook,
			Observacao: "Contestação aberta no cartão (" + contestacaoID + ")",
		}, nil)
	})
}

// ---------- Expiração ----------

// ConferirSemAviso é a rede de segurança de RN-081: consulta no gateway as cobranças que ficaram
// sem confirmação (o aviso se perdeu, o servidor estava fora do ar) e aplica o que o gateway diz,
// exatamente como o aviso faria: pago vai para a fila; pago com o pedido já cancelado é devolvido.
// Roda no worker, a cada minuto.
func (s *Servico) ConferirSemAviso(ctx context.Context) (int, error) {
	cobrancas, err := s.leitura.CobrancasParaConferir(ctx, domain.GatewayMercadoPago, lotePorRodada)
	if err != nil {
		return 0, err
	}
	for _, c := range cobrancas {
		if err := s.tratarOrder(ctx, c.OrderID); err != nil {
			slog.WarnContext(ctx, "cobrança não conferida no gateway; tenta na próxima rodada", "pedido", c.PedidoID, "order", c.OrderID, "erro", err)
		}
	}
	return len(cobrancas), nil
}

// ExpirarVencidos cancela os pedidos cujo prazo para pagar passou (RN-082): a cobrança pendente
// vence, o cupom volta e o cliente é avisado. Antes, a cobrança de cada um é conferida no gateway
// (RN-081): paga, o pedido vai para a fila em vez de ser cancelado. Sem conseguir conferir (gateway
// fora do ar), o pedido fica para a próxima rodada: cancelar um pedido que talvez esteja pago
// cobraria o cliente sem entregar nada. Roda no worker.
func (s *Servico) ExpirarVencidos(ctx context.Context) (int, error) {
	cobrancas, err := s.leitura.CobrancasDePedidosVencidos(ctx, domain.GatewayMercadoPago, lotePorRodada)
	if err != nil {
		return 0, err
	}
	naoConferidos := map[uuid.UUID]bool{}
	for _, c := range cobrancas {
		if err := s.tratarOrder(ctx, c.OrderID); err != nil {
			naoConferidos[c.PedidoID] = true
			slog.WarnContext(ctx, "pedido vencido não cancelado: a cobrança não foi conferida no gateway", "pedido", c.PedidoID, "erro", err)
		}
	}
	var total int
	err = s.transacao(ctx, func(r Repositorio) error {
		ids, err := r.PedidosVencidos(ctx, lotePorRodada)
		if err != nil {
			return err
		}
		for _, id := range ids {
			if naoConferidos[id] {
				continue
			}
			p, err := r.BuscarPedidoParaAlterar(ctx, id)
			if err != nil {
				return err
			}
			if err := s.cancelar(ctx, r, p, domain.PagamentoExpirado, domain.EventoDoPedido{
				StatusAnterior: p.Status, StatusNovo: domain.PedidoCancelado, Origem: domain.OrigemHistoricoSistema,
				Observacao: "O prazo para pagar venceu",
			}, nil); err != nil {
				return err
			}
			e, err := email.PagamentoExpirado(p.Cliente.Nome, p.Cliente.Email, s.dadosDoEmail(p, 0, p.FormaPagamento))
			if err != nil {
				return err
			}
			if err := r.EnfileirarEmail(ctx, comReferencia(e, p.ID)); err != nil {
				return err
			}
			total++
		}
		return nil
	})
	return total, err
}

// cancelar leva o pedido a CANCELADO, encerra a cobrança pendente e devolve a vaga do cupom
// (RN-069, RN-088).
func (s *Servico) cancelar(ctx context.Context, r Repositorio, p domain.Pedido, pendente domain.SituacaoPagamento, evento domain.EventoDoPedido, quem *uuid.UUID) error {
	if !domain.PodeMudar(p.Status, domain.PedidoCancelado) {
		return domain.ErrCancelamentoNaoPermitido
	}
	if err := r.MudarStatus(ctx, p.ID, domain.PedidoCancelado); err != nil {
		return err
	}
	if err := r.RegistrarHistorico(ctx, p.ID, evento, quem); err != nil {
		return err
	}
	if err := r.EncerrarPagamentosPendentes(ctx, p.ID, pendente); err != nil {
		return err
	}
	return r.LiberarUsoDoPedidoCancelado(ctx, p.ID)
}

// ---------- Cancelamento pelo cliente ----------

// Cancelar cancela o pedido a pedido do cliente (RN-087): até a fila, com estorno total
// automático quando já pago. O pedido fica travado: o admin não começa a impressão no meio.
func (s *Servico) Cancelar(ctx context.Context, pedidoID uuid.UUID, atual *sessao.Atual, token, motivo string) (domain.Pedido, error) {
	err := s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if !s.pedidos.Alcanca(p, atual, token) {
			return domain.ErrPedidoNaoEncontrado
		}
		if !domain.ClientePodeCancelar(p.Status) {
			return domain.ErrCancelamentoNaoPermitido
		}
		observacao := "Cancelado pelo cliente"
		if m := strings.TrimSpace(motivo); m != "" {
			observacao += ": " + limitar(m, 300)
		}
		return s.cancelarComDevolucao(ctx, r, p, observacao, "", domain.OrigemHistoricoCliente, domain.EstornoPeloCliente, &p.UsuarioID)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	return s.leitura.BuscarPedido(ctx, pedidoID)
}

// CancelarPeloAdmin cancela o pedido pago ou na fila pela loja (RN-077), com o estorno total
// automático e o cupom de volta, como o cancelamento do cliente (RN-087, RN-088). O motivo vai
// para o histórico e para o e-mail.
func (s *Servico) CancelarPeloAdmin(ctx context.Context, pedidoID uuid.UUID, motivo string, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	err := s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if !p.AdminPodeMudarPara(domain.PedidoCancelado) {
			return domain.ErrTransicaoInvalida
		}
		motivo = limitar(strings.TrimSpace(motivo), domain.MotivoMax)
		observacao := "Cancelado pela loja"
		if motivo != "" {
			observacao += ": " + motivo
		}
		usuario := autor.UsuarioID
		if err := s.cancelarComDevolucao(ctx, r, p, observacao, motivo, domain.OrigemHistoricoAdmin, domain.EstornoPeloAdmin, &usuario); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("pedido", p.ID, domain.AuditoriaStatus, map[string]domain.Alteracao{
			"status": {De: string(p.Status), Para: string(domain.PedidoCancelado)},
		}))
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	return s.leitura.BuscarPedido(ctx, pedidoID)
}

// cancelarComDevolucao devolve tudo o que foi pago (RN-088: antes da postagem, frete inclusive),
// cancela o pedido, devolve o cupom e avisa o cliente. Sem o dinheiro de volta, o pedido não é
// cancelado. motivoDaLoja vai no e-mail quando quem cancela é a loja.
func (s *Servico) cancelarComDevolucao(ctx context.Context, r Repositorio, p domain.Pedido, observacao, motivoDaLoja, origemHistorico, origemEstorno string, quem *uuid.UUID) error {
	var devolvido int64
	var forma = p.FormaPagamento
	if domain.CancelamentoComEstorno(p.Status) {
		pag, err := r.BuscarPagamentoParaEstornar(ctx, p.ID)
		if err != nil {
			return err
		}
		estornos, err := r.ListarEstornos(ctx, pag.ID)
		if err != nil {
			return err
		}
		// RN-088: cancelado antes da postagem, tudo volta, frete inclusive.
		devolvido = domain.ValorEstornavel(pag, estornos)
		if devolvido > 0 {
			if err := s.estornarNoGateway(ctx, r, pag, estornos, devolvido, true, observacao, origemEstorno, quem, chaveDerivada("cancelamento", p.ID)); err != nil {
				// Sem o dinheiro de volta, o pedido não é cancelado: a tela pede para tentar
				// de novo, e o suporte resolve se continuar.
				if !errors.Is(err, domain.ErrServicoIndisponivel) {
					err = fmt.Errorf("%w: %w", domain.ErrServicoIndisponivel, err)
				}
				return err
			}
		}
		forma = pag.Forma
	}
	if err := s.cancelar(ctx, r, p, domain.PagamentoCancelado, domain.EventoDoPedido{
		StatusAnterior: p.Status, StatusNovo: domain.PedidoCancelado, Origem: origemHistorico, Observacao: observacao,
	}, quem); err != nil {
		return err
	}
	dados := s.dadosDoEmail(p, devolvido, forma)
	dados.PelaLoja, dados.Motivo = origemHistorico == domain.OrigemHistoricoAdmin, motivoDaLoja
	e, err := email.PedidoCancelado(p.Cliente.Nome, p.Cliente.Email, dados)
	if err != nil {
		return err
	}
	return r.EnfileirarEmail(ctx, comReferencia(e, p.ID))
}

// estornarNoGateway pede o estorno, grava a devolução com a taxa que voltou e atualiza a
// situação do pagamento. Falha do gateway desfaz tudo: o cancelamento não acontece sem o
// dinheiro voltar.
func (s *Servico) estornarNoGateway(ctx context.Context, r Repositorio, pag domain.Pagamento, anteriores []domain.Estorno, valor int64, incluiFrete bool, motivo, origem string, quem *uuid.UUID, chave uuid.UUID) error {
	var pedido *int64
	if valor != domain.ValorEstornavel(pag, anteriores) {
		pedido = &valor
	}
	feito, err := s.gateway.Estornar(ctx, pag.GatewayOrderID, pag.GatewayPagamentoID, pedido, chave)
	if err != nil {
		return err
	}
	estorno := domain.Estorno{
		ID: domain.NovoID(), PagamentoID: pag.ID, ValorCentavos: valor, IncluiFrete: incluiFrete, Motivo: limitar(motivo, 500),
		Origem: origem, UsuarioID: quem, Situacao: feito.Situacao, GatewayID: feito.ID, Chave: chave,
	}
	estorno.TaxaDevolvidaCentavos = s.taxaDevolvidaAgora(ctx, r, pag)
	if err := r.CriarEstorno(ctx, estorno); err != nil {
		return err
	}
	pag.Situacao = domain.SituacaoDepoisDoEstorno(pag, append(anteriores, estorno))
	return r.AtualizarPagamento(ctx, pag)
}

// taxaDevolvidaAgora é quanto da taxa voltou neste estorno: o total devolvido que o gateway
// informa, menos o que os estornos já gravados devolveram. O pagamento está travado, e não há
// outro estorno no meio. Sem a leitura, fica nula, e o painel mostra a taxa sem a devolução.
func (s *Servico) taxaDevolvidaAgora(ctx context.Context, r Repositorio, pag domain.Pagamento) *int64 {
	v, err := s.gateway.Valores(ctx, pag.ID.String())
	if err != nil {
		slog.WarnContext(ctx, "taxa devolvida não lida", "pagamento", pag.ID, "erro", err)
		return nil
	}
	gravada, err := r.TaxaDevolvida(ctx, pag.ID)
	if err != nil {
		return nil
	}
	devolvida := max(v.TaxaDevolvidaCentavos-gravada, 0)
	return &devolvida
}

// ---------- Estorno pelo admin ----------

// PedidoDeEstorno é o que o admin pede (RN-083).
type PedidoDeEstorno struct {
	ValorCentavos int64
	IncluiFrete   bool
	Motivo        string
	// Comprovante só no estorno manual: o dinheiro já voltou por fora.
	Comprovante string
	Manual      bool
	Chave       uuid.UUID
}

// Estornar devolve parte ou todo o pagamento (RN-083). Não muda o status do pedido. O estorno
// recusado pelo gateway fica gravado como falho, para o admin resolver por fora.
func (s *Servico) Estornar(ctx context.Context, pedidoID uuid.UUID, pedido PedidoDeEstorno, autor domain.AutorDaEscrita) (domain.Estorno, error) {
	var resultado domain.Estorno
	err := s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if feito, err := r.BuscarEstornoPorChave(ctx, pedido.Chave); err == nil {
			resultado = feito
			return nil
		} else if !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return err
		}
		pag, err := r.BuscarPagamentoParaEstornar(ctx, p.ID)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.ErrSemPagamentoAprovado
		} else if err != nil {
			return err
		}
		anteriores, err := r.ListarEstornos(ctx, pag.ID)
		if err != nil {
			return err
		}
		if err := domain.ConferirEstorno(pedido.ValorCentavos, pedido.Motivo, domain.ValorEstornavel(pag, anteriores)); err != nil {
			return err
		}
		usuario := autor.UsuarioID
		if pedido.Manual {
			if n := len([]rune(strings.TrimSpace(pedido.Comprovante))); n < 3 || n > 500 {
				return &domain.ErroDeValidacao{Campos: map[string]string{"comprovante": "Diga como o dinheiro foi devolvido, de 3 a 500 caracteres"}}
			}
			resultado = domain.Estorno{
				ID: domain.NovoID(), PagamentoID: pag.ID, ValorCentavos: pedido.ValorCentavos, IncluiFrete: pedido.IncluiFrete,
				Motivo: strings.TrimSpace(pedido.Motivo), Origem: domain.EstornoPeloAdmin, UsuarioID: &usuario,
				Situacao: domain.EstornoManual, Comprovante: strings.TrimSpace(pedido.Comprovante), Chave: pedido.Chave,
			}
			if err := r.CriarEstorno(ctx, resultado); err != nil {
				return err
			}
			pag.Situacao = domain.SituacaoDepoisDoEstorno(pag, append(anteriores, resultado))
			if err := r.AtualizarPagamento(ctx, pag); err != nil {
				return err
			}
		} else {
			if err := s.estornarNoGateway(ctx, r, pag, anteriores, pedido.ValorCentavos, pedido.IncluiFrete,
				strings.TrimSpace(pedido.Motivo), domain.EstornoPeloAdmin, &usuario, pedido.Chave); err != nil {
				if errors.Is(err, domain.ErrServicoIndisponivel) {
					return err
				}
				// Recusa do gateway: grava como falho, sem mexer no pagamento.
				resultado = domain.Estorno{
					ID: domain.NovoID(), PagamentoID: pag.ID, ValorCentavos: pedido.ValorCentavos, IncluiFrete: pedido.IncluiFrete,
					Motivo: strings.TrimSpace(pedido.Motivo), Origem: domain.EstornoPeloAdmin, UsuarioID: &usuario,
					Situacao: domain.EstornoFalhou, Chave: pedido.Chave,
				}
				slog.WarnContext(ctx, "estorno recusado pelo gateway", "pedido", p.ID, "erro", err)
				if err := r.CriarEstorno(ctx, resultado); err != nil {
					return err
				}
			} else {
				feito, err := r.BuscarEstornoPorChave(ctx, pedido.Chave)
				if err != nil {
					return err
				}
				resultado = feito
			}
		}
		observacao := "Estorno de " + domain.Reais(resultado.ValorCentavos) + ": " + resultado.Motivo
		if resultado.Situacao == domain.EstornoFalhou {
			observacao = "Estorno de " + domain.Reais(resultado.ValorCentavos) + " recusado pelo gateway: " + resultado.Motivo
		}
		// Recusado ou não, o pedido de estorno é escrita do admin: entra no histórico e na trilha
		// (RN-140).
		if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: p.Status, Origem: domain.OrigemHistoricoAdmin, Observacao: observacao,
		}, &usuario); err != nil {
			return err
		}
		if err := r.RegistrarAuditoria(ctx, autor.Evento("pedido", p.ID, domain.AuditoriaEstornar, map[string]domain.Alteracao{
			"estorno_centavos": {De: nil, Para: resultado.ValorCentavos},
			"situacao":         {De: nil, Para: string(resultado.Situacao)},
		})); err != nil {
			return err
		}
		if resultado.Situacao == domain.EstornoFalhou {
			// Nada voltou ao cliente: o e-mail sai quando o admin registrar o estorno manual.
			return nil
		}
		e, err := email.EstornoFeito(p.Cliente.Nome, p.Cliente.Email, s.dadosDoEmail(p, resultado.ValorCentavos, pag.Forma))
		if err != nil {
			return err
		}
		return r.EnfileirarEmail(ctx, comReferencia(e, p.ID))
	})
	return resultado, err
}

// ResumoDoAdmin é o que o admin vê do pagamento do pedido (RN-083): as tentativas, os estornos,
// quanto ainda pode voltar e o valor pago por item, para o estorno parcial.
type ResumoDoAdmin struct {
	Pagamentos         []domain.Pagamento
	Estornos           []domain.Estorno
	EstornavelCentavos int64
	PagoPorItem        map[uuid.UUID]int64
	Itens              []domain.ItemDoPedido
}

// Resumo monta o resumo do pagamento para o admin.
func (s *Servico) Resumo(ctx context.Context, pedidoID uuid.UUID) (ResumoDoAdmin, error) {
	p, err := s.leitura.BuscarPedido(ctx, pedidoID)
	if err != nil {
		return ResumoDoAdmin{}, err
	}
	pagamentos, err := s.leitura.ListarPagamentos(ctx, p.ID)
	if err != nil {
		return ResumoDoAdmin{}, err
	}
	estornos, err := s.leitura.ListarEstornosDoPedido(ctx, p.ID)
	if err != nil {
		return ResumoDoAdmin{}, err
	}
	resumo := ResumoDoAdmin{Pagamentos: pagamentos, Estornos: estornos, PagoPorItem: domain.ValorPagoPorItem(p.Itens), Itens: p.Itens}
	for _, pag := range pagamentos {
		if pag.Situacao == domain.PagamentoAprovado || pag.Situacao == domain.PagamentoEstornadoParcial {
			var doPagamento []domain.Estorno
			for _, e := range estornos {
				if e.PagamentoID == pag.ID {
					doPagamento = append(doPagamento, e)
				}
			}
			resumo.EstornavelCentavos = domain.ValorEstornavel(pag, doPagamento)
		}
	}
	return resumo, nil
}

// ---------- Apoio ----------

func (s *Servico) dadosDoEmail(p domain.Pedido, valor int64, forma string) email.DadosDoPagamento {
	return email.DadosDoPagamento{Numero: p.NumeroExibido(), Link: s.pedidos.Link(p.ID), ValorCentavos: valor, Forma: forma}
}

func comReferencia(e domain.Email, pedidoID uuid.UUID) domain.Email {
	e.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: pedidoID}
	return e
}

func limitar(texto string, maximo int) string {
	if r := []rune(texto); len(r) > maximo {
		return string(r[:maximo])
	}
	return texto
}
