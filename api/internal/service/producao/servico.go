// Package producao é a produção (módulo 9.3): os lotes de impressão derivados dos itens (RN-090), o
// andamento por item que leva o pedido a IMPRIMINDO (RN-179), a capacidade e o prazo base da fila
// (RN-091) e a fila pública sem dado pessoal (RN-092).
package producao

import (
	"context"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.ProducaoRepo.
type Repositorio interface {
	ItensParaProduzir(ctx context.Context, status []domain.StatusPedido, soNaoImpressos bool) ([]domain.ItemParaProduzir, error)
	BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	MarcarItemImpresso(ctx context.Context, pedidoID, itemID, usuarioID uuid.UUID, em time.Time) (bool, error)
	DesmarcarItemImpresso(ctx context.Context, pedidoID, itemID uuid.UUID) (bool, error)
	TemEtiqueta(ctx context.Context, pedidoID uuid.UUID) (bool, error)
	MudarStatus(ctx context.Context, pedidoID uuid.UUID, status domain.StatusPedido) error
	RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
	ConfiguracaoDeProducao(ctx context.Context) (domain.ConfiguracaoDeProducao, error)
	SalvarConfiguracaoDeProducao(ctx context.Context, c domain.ConfiguracaoDeProducao) error
	RemetenteDaLoja(ctx context.Context) (domain.RemetenteDaLoja, error)
}

// Dependencias do serviço.
type Dependencias struct {
	Transacao func(ctx context.Context, operacao func(Repositorio) error) error
	Leitura   Repositorio
	Agora     func() time.Time
}

// ValidadeDaFila é quanto a fila pública fica guardada (RN-092): a home inteira a lê, e um minuto
// de atraso no "Na fila agora" não muda nada para quem compra.
const ValidadeDaFila = 60 * time.Second

// Servico é a produção.
type Servico struct {
	d Dependencias

	mu          sync.Mutex
	fila        FilaPublica
	filaVenceEm time.Time
}

// New monta o serviço.
func New(d Dependencias) *Servico {
	if d.Agora == nil {
		d.Agora = time.Now
	}
	return &Servico{d: d}
}

// statusDosLotes são os pedidos cujos itens ainda podem estar por imprimir: na fila ou com a
// impressão começada (RN-090).
var statusDosLotes = []domain.StatusPedido{domain.PedidoNaFila, domain.PedidoImprimindo}

// statusDaFila são os pedidos cujas peças contam na fila do prazo atual (RN-091). O PAGO entra
// porque ele passa a NA_FILA na mesma confirmação, e um pedido nele ainda espera a vez.
var statusDaFila = []domain.StatusPedido{domain.PedidoPago, domain.PedidoNaFila, domain.PedidoImprimindo}

// Lotes devolve os lotes de impressão com os itens ainda não impressos, do pagamento mais antigo
// para o mais novo (RN-090).
func (s *Servico) Lotes(ctx context.Context) ([]domain.Lote, error) {
	itens, err := s.d.Leitura.ItensParaProduzir(ctx, statusDosLotes, true)
	if err != nil {
		return nil, err
	}
	return domain.AgruparEmLotes(itens), nil
}

// MarcarImpresso marca o item como impresso (RN-179). A primeira peça impressa leva o pedido de
// NA_FILA a IMPRIMINDO, com histórico. Marcar o que já está marcado não muda nada.
func (s *Servico) MarcarImpresso(ctx context.Context, pedidoID, itemID uuid.UUID, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if _, ok := itemDoPedido(p, itemID); !ok {
			return domain.ErrItemNaoEncontrado
		}
		if !p.AceitaMarcarImpressao() {
			return domain.ErrImpressaoFechada
		}
		marcou, err := r.MarcarItemImpresso(ctx, p.ID, itemID, autor.UsuarioID, s.d.Agora())
		if err != nil || !marcou {
			return err
		}
		if err := r.RegistrarAuditoria(ctx, autor.Evento("pedido_item", itemID, domain.AuditoriaAlterar, map[string]domain.Alteracao{
			"impresso": {De: false, Para: true},
		})); err != nil {
			return err
		}
		if p.Status != domain.PedidoNaFila {
			return nil
		}
		return s.comecarImpressao(ctx, r, p, autor)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	s.esquecerFila()
	return s.d.Leitura.BuscarPedido(ctx, pedidoID)
}

// comecarImpressao leva o pedido a IMPRIMINDO pela primeira peça impressa (RN-179). A partir daqui
// ele não é mais cancelado nem tem o texto corrigido (RN-077, RN-075).
func (s *Servico) comecarImpressao(ctx context.Context, r Repositorio, p domain.Pedido, autor domain.AutorDaEscrita) error {
	if err := r.MudarStatus(ctx, p.ID, domain.PedidoImprimindo); err != nil {
		return err
	}
	usuario := autor.UsuarioID
	if err := r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
		StatusAnterior: p.Status, StatusNovo: domain.PedidoImprimindo, Origem: domain.OrigemHistoricoAdmin,
		Observacao: "A primeira peça saiu da impressora",
	}, &usuario); err != nil {
		return err
	}
	return r.RegistrarAuditoria(ctx, autor.Evento("pedido", p.ID, domain.AuditoriaStatus, map[string]domain.Alteracao{
		"status": {De: string(p.Status), Para: string(domain.PedidoImprimindo)},
	}))
}

// DesmarcarImpresso volta o item para "por imprimir" (RN-179): só com o pedido em IMPRIMINDO e sem
// etiqueta começada. O pedido não volta para NA_FILA, porque a impressão já começou.
func (s *Servico) DesmarcarImpresso(ctx context.Context, pedidoID, itemID uuid.UUID, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if _, ok := itemDoPedido(p, itemID); !ok {
			return domain.ErrItemNaoEncontrado
		}
		if p.Status != domain.PedidoImprimindo {
			return domain.ErrImpressaoFechada
		}
		temEtiqueta, err := r.TemEtiqueta(ctx, p.ID)
		if err != nil {
			return err
		}
		if temEtiqueta {
			return domain.ErrImpressaoFechada
		}
		desmarcou, err := r.DesmarcarItemImpresso(ctx, p.ID, itemID)
		if err != nil || !desmarcou {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("pedido_item", itemID, domain.AuditoriaAlterar, map[string]domain.Alteracao{
			"impresso": {De: true, Para: false},
		}))
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	s.esquecerFila()
	return s.d.Leitura.BuscarPedido(ctx, pedidoID)
}

func itemDoPedido(p domain.Pedido, itemID uuid.UUID) (domain.ItemDoPedido, bool) {
	for _, i := range p.Itens {
		if i.ID == itemID {
			return i, true
		}
	}
	return domain.ItemDoPedido{}, false
}

// Configuracao devolve a capacidade e o prazo base (RN-091).
func (s *Servico) Configuracao(ctx context.Context) (domain.ConfiguracaoDeProducao, error) {
	return s.d.Leitura.ConfiguracaoDeProducao(ctx)
}

// SalvarConfiguracao confere e grava a capacidade e o prazo base, com a auditoria do que mudou.
func (s *Servico) SalvarConfiguracao(ctx context.Context, nova domain.ConfiguracaoDeProducao, autor domain.AutorDaEscrita) (domain.ConfiguracaoDeProducao, error) {
	if err := domain.ConferirConfiguracaoDeProducao(nova); err != nil {
		return domain.ConfiguracaoDeProducao{}, err
	}
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		antes, err := r.ConfiguracaoDeProducao(ctx)
		if err != nil {
			return err
		}
		if err := r.SalvarConfiguracaoDeProducao(ctx, nova); err != nil {
			return err
		}
		mudou := domain.Diferencas(
			map[string]any{"pecas_por_dia": antes.PecasPorDia, "prazo_base_dias": antes.PrazoBaseDias},
			map[string]any{"pecas_por_dia": nova.PecasPorDia, "prazo_base_dias": nova.PrazoBaseDias},
		)
		if len(mudou) == 0 {
			return nil
		}
		// A configuração é uma linha só, sem id próprio: a auditoria usa o id nulo, como o remetente.
		return r.RegistrarAuditoria(ctx, autor.Evento("configuracao_loja", uuid.Nil, domain.AuditoriaAlterar, mudou))
	})
	if err != nil {
		return domain.ConfiguracaoDeProducao{}, err
	}
	s.esquecerFila()
	return nova, nil
}

// PecaNaFila é um item na impressora, como a fila pública mostra: sem nome, e-mail ou endereço
// (RN-092).
type PecaNaFila struct {
	Peca   string
	Cores  string
	Cidade string
}

// FilaPublica é o "Na fila agora" (RN-092) com o prazo atual (RN-091).
type FilaPublica struct {
	Imprimindo    []PecaNaFila
	PecasNaFila   int
	PrazoAtual    int
	PrazoBaseDias int
	AtualizadaEm  time.Time
}

// Fila devolve a fila pública, guardada por um minuto (RN-092).
func (s *Servico) Fila(ctx context.Context) (FilaPublica, error) {
	agora := s.d.Agora()
	s.mu.Lock()
	if agora.Before(s.filaVenceEm) {
		fila := s.fila
		s.mu.Unlock()
		return fila, nil
	}
	s.mu.Unlock()

	fila, err := s.montarFila(ctx, agora)
	if err != nil {
		return FilaPublica{}, err
	}
	s.mu.Lock()
	s.fila, s.filaVenceEm = fila, agora.Add(ValidadeDaFila)
	s.mu.Unlock()
	return fila, nil
}

// esquecerFila descarta a fila guardada depois de uma mudança feita nesta instância, para o admin ver
// o efeito na hora. As outras instâncias esperam o minuto de validade.
func (s *Servico) esquecerFila() {
	s.mu.Lock()
	s.filaVenceEm = time.Time{}
	s.mu.Unlock()
}

func (s *Servico) montarFila(ctx context.Context, agora time.Time) (FilaPublica, error) {
	config, err := s.d.Leitura.ConfiguracaoDeProducao(ctx)
	if err != nil {
		return FilaPublica{}, err
	}
	naFila, err := s.d.Leitura.ItensParaProduzir(ctx, statusDaFila, true)
	if err != nil {
		return FilaPublica{}, err
	}
	imprimindo, err := s.d.Leitura.ItensParaProduzir(ctx, []domain.StatusPedido{domain.PedidoImprimindo}, false)
	if err != nil {
		return FilaPublica{}, err
	}
	// Quem retira não tem endereço de entrega: a peça fica na cidade da loja.
	remetente, err := s.d.Leitura.RemetenteDaLoja(ctx)
	if err != nil {
		return FilaPublica{}, err
	}
	pecas := domain.ContarPecas(naFila)
	fila := FilaPublica{
		Imprimindo: make([]PecaNaFila, 0, len(imprimindo)), PecasNaFila: pecas,
		PrazoAtual: config.PrazoAtual(pecas), PrazoBaseDias: int(config.PrazoBaseDias), AtualizadaEm: agora,
	}
	for _, i := range imprimindo {
		fila.Imprimindo = append(fila.Imprimindo, PecaNaFila{
			Peca: i.Peca(), Cores: i.Cores().Rotulo(), Cidade: cidadeDaPeca(i, remetente),
		})
	}
	return fila, nil
}

func cidadeDaPeca(i domain.ItemParaProduzir, loja domain.RemetenteDaLoja) string {
	cidade, uf := i.Cidade, i.UF
	if cidade == "" {
		cidade, uf = loja.Cidade, loja.UF
	}
	if cidade == "" || uf == "" {
		return cidade
	}
	return cidade + "/" + uf
}
