// Package envio é o envio do pedido (módulo 9.2): o remetente da configuração da loja (RN-176), as
// embalagens (RN-177), a etiqueta comprada no Melhor Envio (RN-162, RN-178) e o rastreio que o
// worker consulta (RN-163).
package envio

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
	"github.com/gustavushenrique/heartbeat3d/api/internal/frete"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é repository/postgres.EnvioRepo.
type Repositorio interface {
	RemetenteDaLoja(ctx context.Context) (domain.RemetenteDaLoja, error)
	SalvarRemetente(ctx context.Context, r domain.RemetenteDaLoja) error
	ListarEmbalagens(ctx context.Context) ([]domain.EmbalagemDeEnvio, error)
	BuscarEmbalagem(ctx context.Context, id uuid.UUID) (domain.EmbalagemDeEnvio, error)
	CriarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio) error
	AtualizarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio) error
	ExcluirEmbalagem(ctx context.Context, id uuid.UUID) error
	BuscarEtiqueta(ctx context.Context, pedidoID uuid.UUID) (domain.Etiqueta, error)
	InserirEtiqueta(ctx context.Context, e domain.Etiqueta) error
	TrocarEnvioNoCarrinho(ctx context.Context, e domain.Etiqueta) error
	MarcarEtiquetaPaga(ctx context.Context, pedidoID uuid.UUID) error
	MarcarEtiquetaGerada(ctx context.Context, pedidoID uuid.UUID, codigo string, custo *int64) error
	RegistrarEventoDeRastreio(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoRastreio) (bool, error)
	PesoDosItens(ctx context.Context, pedidoID uuid.UUID) (int32, error)
	BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	MudarStatus(ctx context.Context, pedidoID uuid.UUID, status domain.StatusPedido) error
	RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error
	RegistrarAuditoria(ctx context.Context, e domain.EventoAuditoria) error
	EnfileirarEmail(ctx context.Context, e domain.Email) error
}

// Consultas é o que o worker lê para saber quais envios consultar.
type Consultas interface {
	EnviosParaConsultar(ctx context.Context, soPagas bool) ([]domain.EnvioParaConsultar, error)
}

// Links monta o endereço do pedido com o token, para os e-mails (RN-078). Quem implementa é
// service/pedidos.Servico.
type Links interface {
	Link(id uuid.UUID) string
}

// Dependencias do serviço.
type Dependencias struct {
	Transacao   func(ctx context.Context, operacao func(Repositorio) error) error
	Leitura     Repositorio
	Consultas   Consultas
	Etiquetador frete.Etiquetador
	Links       Links
	// EsperaDaGeracao é o intervalo entre as consultas depois de pedir a etiqueta, que o Melhor
	// Envio gera em segundos, fora da chamada. Zero nos testes.
	EsperaDaGeracao time.Duration
}

// Servico é o envio.
type Servico struct {
	d Dependencias
}

// Quantas vezes a etiqueta pedida é consultada antes de desistir e deixar para o próximo clique ou
// para o worker.
const consultasDaGeracao = 5

// IDDaConfiguracao é o id da configuração da loja na auditoria: ela é uma linha só, sem uuid.
var IDDaConfiguracao = uuid.Nil

// New monta o serviço.
func New(d Dependencias) *Servico {
	return &Servico{d: d}
}

// ---------- Configuração da loja (RN-176) ----------

// Remetente devolve o remetente da configuração.
func (s *Servico) Remetente(ctx context.Context) (domain.RemetenteDaLoja, error) {
	return s.d.Leitura.RemetenteDaLoja(ctx)
}

// SalvarRemetente confere e grava o remetente inteiro, com a auditoria do que mudou.
func (s *Servico) SalvarRemetente(ctx context.Context, novo domain.RemetenteDaLoja, autor domain.AutorDaEscrita) (domain.RemetenteDaLoja, error) {
	novo, err := domain.ConferirRemetente(novo)
	if err != nil {
		return domain.RemetenteDaLoja{}, err
	}
	err = s.d.Transacao(ctx, func(r Repositorio) error {
		antes, err := r.RemetenteDaLoja(ctx)
		if err != nil {
			return err
		}
		if err := r.SalvarRemetente(ctx, novo); err != nil {
			return err
		}
		mudou := domain.Diferencas(mapaDoRemetente(antes), mapaDoRemetente(novo))
		if len(mudou) == 0 {
			return nil
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("configuracao_loja", IDDaConfiguracao, domain.AuditoriaAlterar, mudou))
	})
	if err != nil {
		return domain.RemetenteDaLoja{}, err
	}
	return novo, nil
}

func mapaDoRemetente(r domain.RemetenteDaLoja) map[string]any {
	return map[string]any{
		"nome": r.Nome, "cpf": r.CPF, "telefone": r.Telefone, "email": r.Email, "cep": r.CEP, "logradouro": r.Logradouro,
		"numero": r.Numero, "complemento": r.Complemento, "bairro": r.Bairro, "cidade": r.Cidade, "uf": r.UF,
	}
}

// ---------- Embalagens (RN-177) ----------

// Embalagens devolve as caixas da loja, da menor para a maior.
func (s *Servico) Embalagens(ctx context.Context) ([]domain.EmbalagemDeEnvio, error) {
	return s.d.Leitura.ListarEmbalagens(ctx)
}

// CriarEmbalagem confere e grava a caixa nova.
func (s *Servico) CriarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio, autor domain.AutorDaEscrita) (domain.EmbalagemDeEnvio, error) {
	e, err := domain.ConferirEmbalagemDeEnvio(e)
	if err != nil {
		return domain.EmbalagemDeEnvio{}, err
	}
	if e.ID, err = uuid.NewV7(); err != nil {
		return domain.EmbalagemDeEnvio{}, fmt.Errorf("gerar o id da embalagem: %w", err)
	}
	err = s.d.Transacao(ctx, func(r Repositorio) error {
		if err := r.CriarEmbalagem(ctx, e); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("embalagem", e.ID, domain.AuditoriaCriar, domain.Diferencas(nil, mapaDaEmbalagem(e))))
	})
	if err != nil {
		return domain.EmbalagemDeEnvio{}, err
	}
	return s.d.Leitura.BuscarEmbalagem(ctx, e.ID)
}

// AtualizarEmbalagem grava a caixa inteira. A etiqueta já comprada guarda cópia, e não muda.
func (s *Servico) AtualizarEmbalagem(ctx context.Context, e domain.EmbalagemDeEnvio, autor domain.AutorDaEscrita) (domain.EmbalagemDeEnvio, error) {
	e, err := domain.ConferirEmbalagemDeEnvio(e)
	if err != nil {
		return domain.EmbalagemDeEnvio{}, err
	}
	err = s.d.Transacao(ctx, func(r Repositorio) error {
		antes, err := r.BuscarEmbalagem(ctx, e.ID)
		if err != nil {
			return err
		}
		if err := r.AtualizarEmbalagem(ctx, e); err != nil {
			return err
		}
		mudou := domain.Diferencas(mapaDaEmbalagem(antes), mapaDaEmbalagem(e))
		if len(mudou) == 0 {
			return nil
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("embalagem", e.ID, domain.AuditoriaAlterar, mudou))
	})
	if err != nil {
		return domain.EmbalagemDeEnvio{}, err
	}
	return s.d.Leitura.BuscarEmbalagem(ctx, e.ID)
}

// ExcluirEmbalagem tira a caixa da lista de escolha.
func (s *Servico) ExcluirEmbalagem(ctx context.Context, id uuid.UUID, autor domain.AutorDaEscrita) error {
	return s.d.Transacao(ctx, func(r Repositorio) error {
		if err := r.ExcluirEmbalagem(ctx, id); err != nil {
			return err
		}
		return r.RegistrarAuditoria(ctx, autor.Evento("embalagem", id, domain.AuditoriaExcluir, nil))
	})
}

func mapaDaEmbalagem(e domain.EmbalagemDeEnvio) map[string]any {
	return map[string]any{"nome": e.Nome, "largura_mm": e.LarguraMm, "altura_mm": e.AlturaMm, "profundidade_mm": e.ProfundidadeMm, "peso_g": e.PesoG}
}

// ---------- Etiqueta (RN-162, RN-177, RN-178) ----------

// DadosDaEtiqueta é o que o detalhe do pedido mostra do envio: a etiqueta, se já existe, e a soma
// dos pesos dos itens, como referência para pesar (RN-177).
type DadosDaEtiqueta struct {
	Etiqueta      *domain.Etiqueta
	PesoDosItensG int32
}

// Etiqueta devolve a etiqueta do pedido e o peso de referência dos itens.
func (s *Servico) Etiqueta(ctx context.Context, pedidoID uuid.UUID) (DadosDaEtiqueta, error) {
	if _, err := s.d.Leitura.BuscarPedido(ctx, pedidoID); err != nil {
		return DadosDaEtiqueta{}, err
	}
	peso, err := s.d.Leitura.PesoDosItens(ctx, pedidoID)
	if err != nil {
		return DadosDaEtiqueta{}, err
	}
	dados := DadosDaEtiqueta{PesoDosItensG: peso}
	e, err := s.d.Leitura.BuscarEtiqueta(ctx, pedidoID)
	switch {
	case err == nil:
		dados.Etiqueta = &e
	case !errors.Is(err, domain.ErrRegistroNaoEncontrado):
		return DadosDaEtiqueta{}, err
	}
	return dados, nil
}

// PedidoDeEtiqueta é o que o admin escolhe ao gerar: a caixa e o peso do conteúdo (RN-177).
type PedidoDeEtiqueta struct {
	EmbalagemID   uuid.UUID
	PesoConteudoG int32
}

// GerarEtiqueta compra e gera a etiqueta do pedido impresso e o leva a AGUARDANDO_POSTAGEM
// (RN-162). Cada passo no Melhor Envio é gravado na sua própria transação, com o pedido travado:
// se um falhar, gerar de novo continua do passo em que parou, e dois cliques não compram duas
// etiquetas.
func (s *Servico) GerarEtiqueta(ctx context.Context, pedidoID uuid.UUID, pedido PedidoDeEtiqueta, autor domain.AutorDaEscrita) (domain.Pedido, error) {
	// Passo 1: o envio no carrinho, com a caixa e o peso escolhidos.
	err := s.d.Transacao(ctx, func(r Repositorio) error {
		return s.colocarNoCarrinho(ctx, r, pedidoID, pedido, autor)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	// Passo 2: a compra com o saldo (RN-178).
	err = s.d.Transacao(ctx, func(r Repositorio) error {
		e, err := r.BuscarEtiqueta(ctx, pedidoID)
		if err != nil || e.Situacao != domain.EtiquetaNoCarrinho {
			return err
		}
		if err := s.d.Etiquetador.Comprar(ctx, e.EnvioID); err != nil {
			return err
		}
		return r.MarcarEtiquetaPaga(ctx, pedidoID)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	// Passo 3: a geração, que o Melhor Envio faz em segundos, fora da chamada.
	e, err := s.d.Leitura.BuscarEtiqueta(ctx, pedidoID)
	if err != nil {
		return domain.Pedido{}, err
	}
	if e.Situacao == domain.EtiquetaPaga {
		situacao, err := s.d.Etiquetador.Consultar(ctx, e.EnvioID)
		if err != nil {
			return domain.Pedido{}, err
		}
		if situacao.CodigoRastreio == "" {
			if err := s.d.Etiquetador.Gerar(ctx, e.EnvioID); err != nil {
				return domain.Pedido{}, err
			}
			if situacao, err = s.esperarCodigo(ctx, e.EnvioID); err != nil {
				return domain.Pedido{}, err
			}
		}
		if situacao.CodigoRastreio == "" {
			// A etiqueta está paga e pedida: o próximo clique ou o worker terminam.
			return domain.Pedido{}, domain.ErrEtiquetaEmGeracao
		}
		usuario := autor.UsuarioID
		if err := s.concluirEtiqueta(ctx, pedidoID, situacao, &usuario, autor.Evento); err != nil {
			return domain.Pedido{}, err
		}
	}
	return s.d.Leitura.BuscarPedido(ctx, pedidoID)
}

// colocarNoCarrinho faz o primeiro passo. Etiqueta já paga segue adiante; envio no carrinho com
// outra caixa ou outro peso é trocado (RN-177).
func (s *Servico) colocarNoCarrinho(ctx context.Context, r Repositorio, pedidoID uuid.UUID, pedido PedidoDeEtiqueta, autor domain.AutorDaEscrita) error {
	p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
	if err != nil {
		return err
	}
	if p.Status != domain.PedidoImprimindo || p.Frete.Servico == domain.ServicoRetirada {
		return domain.ErrTransicaoInvalida
	}
	// RN-179: a caixa só fecha com todos os itens impressos.
	if !p.TudoImpresso() {
		return domain.ErrPecasPorImprimir
	}
	atual, err := r.BuscarEtiqueta(ctx, pedidoID)
	existe := err == nil
	if err != nil && !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return err
	}
	if existe && atual.Situacao != domain.EtiquetaNoCarrinho {
		return nil
	}
	caixa, err := r.BuscarEmbalagem(ctx, pedido.EmbalagemID)
	if err != nil {
		if errors.Is(err, domain.ErrEmbalagemNaoEncontrada) {
			return &domain.ErroDeValidacao{Campos: map[string]string{"embalagem_id": "Escolha uma das embalagens cadastradas"}}
		}
		return err
	}
	total, err := domain.PesoDaEtiqueta(pedido.PesoConteudoG, caixa)
	if err != nil {
		return err
	}
	if existe && atual.EmbalagemNome == caixa.Nome && atual.PesoConteudoG == pedido.PesoConteudoG &&
		atual.LarguraMm == caixa.LarguraMm && atual.AlturaMm == caixa.AlturaMm && atual.ProfundidadeMm == caixa.ProfundidadeMm {
		return nil
	}
	remetente, err := r.RemetenteDaLoja(ctx)
	if err != nil {
		return err
	}
	if !remetente.Completo() {
		return domain.ErrRemetenteIncompleto
	}
	envio, err := montarEnvio(p, remetente, caixa, total)
	if err != nil {
		return err
	}
	if existe {
		// Mudou a caixa ou o peso antes da compra: o envio antigo sai do carrinho para não ser
		// comprado por engano no painel do Melhor Envio.
		if err := s.d.Etiquetador.TirarDoCarrinho(ctx, atual.EnvioID); err != nil {
			return err
		}
	}
	noCarrinho, err := s.d.Etiquetador.ColocarNoCarrinho(ctx, envio)
	if err != nil {
		return err
	}
	e := domain.Etiqueta{
		PedidoID: pedidoID, EnvioID: noCarrinho.ID, Protocolo: noCarrinho.Protocolo, CustoCentavos: noCarrinho.CustoCentavos,
		EmbalagemNome: caixa.Nome, LarguraMm: caixa.LarguraMm, AlturaMm: caixa.AlturaMm, ProfundidadeMm: caixa.ProfundidadeMm,
		PesoConteudoG: pedido.PesoConteudoG, PesoTotalG: total, CriadoPor: autor.UsuarioID,
	}
	if existe {
		return r.TrocarEnvioNoCarrinho(ctx, e)
	}
	if e.ID, err = uuid.NewV7(); err != nil {
		return fmt.Errorf("gerar o id da etiqueta: %w", err)
	}
	return r.InserirEtiqueta(ctx, e)
}

// montarEnvio junta o que a etiqueta leva: o serviço que o cliente escolheu, o remetente, o
// destinatário do checkout, a declaração de conteúdo e a caixa.
func montarEnvio(p domain.Pedido, remetente domain.RemetenteDaLoja, caixa domain.EmbalagemDeEnvio, pesoTotal int32) (frete.EnvioParaEtiqueta, error) {
	servico, ok := frete.ServicoDaOpcao(p.Frete.ID)
	if !ok || p.Entrega == nil {
		return frete.EnvioParaEtiqueta{}, fmt.Errorf("pedido %s sem serviço de entrega do melhor envio: %q", p.NumeroExibido(), p.Frete.ID)
	}
	ent := p.Entrega
	envio := frete.EnvioParaEtiqueta{
		ServicoID: servico, Remetente: remetente,
		Destinatario: frete.Destinatario{
			Nome: ent.Destinatario, CPF: p.Cliente.CPF, Telefone: p.Cliente.Telefone, Email: p.Cliente.Email, CEP: ent.CEP,
			Logradouro: ent.Logradouro, Numero: ent.Numero, Complemento: ent.Complemento, Bairro: ent.Bairro, Cidade: ent.Cidade, UF: ent.UF,
		},
		LarguraMm: caixa.LarguraMm, AlturaMm: caixa.AlturaMm, ProfundidadeMm: caixa.ProfundidadeMm, PesoG: pesoTotal,
		Etiqueta: p.NumeroExibido(),
	}
	// O seguro é o que o cliente pagou pelos itens, sem o frete: é o que a loja perde se o pacote
	// sumir. A declaração leva o valor pago por unidade.
	for _, i := range p.Itens {
		pago := i.TotalCentavos() - i.DescontoPagamentoCentavos
		envio.ValorDeclaradoCentavos += pago
		envio.Itens = append(envio.Itens, frete.ItemDeclarado{Nome: i.Titulo, Quantidade: i.Quantidade, ValorUnitarioCentavos: pago / int64(max(i.Quantidade, 1))})
	}
	return envio, nil
}

// esperarCodigo consulta o envio até o código de rastreio aparecer ou as tentativas acabarem.
func (s *Servico) esperarCodigo(ctx context.Context, envioID string) (domain.SituacaoDoEnvio, error) {
	var situacao domain.SituacaoDoEnvio
	for range consultasDaGeracao {
		select {
		case <-ctx.Done():
			return domain.SituacaoDoEnvio{}, ctx.Err()
		case <-time.After(s.d.EsperaDaGeracao):
		}
		var err error
		if situacao, err = s.d.Etiquetador.Consultar(ctx, envioID); err != nil {
			return domain.SituacaoDoEnvio{}, err
		}
		if situacao.CodigoRastreio != "" {
			break
		}
	}
	return situacao, nil
}

// concluirEtiqueta grava o código e o custo, leva o pedido a AGUARDANDO_POSTAGEM e registra o
// primeiro evento do rastreio (RN-162, RN-094). Vale para o admin e para o worker que termina a
// geração que demorou.
func (s *Servico) concluirEtiqueta(ctx context.Context, pedidoID uuid.UUID, situacao domain.SituacaoDoEnvio, usuario *uuid.UUID,
	evento func(string, uuid.UUID, domain.AcaoAuditoria, map[string]domain.Alteracao) domain.EventoAuditoria) error {
	return s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		e, err := r.BuscarEtiqueta(ctx, pedidoID)
		if err != nil || e.Situacao != domain.EtiquetaPaga {
			return err
		}
		if err := r.MarcarEtiquetaGerada(ctx, pedidoID, situacao.CodigoRastreio, situacao.CustoCentavos); err != nil {
			return err
		}
		if p.Status != domain.PedidoImprimindo {
			return nil
		}
		if err := r.MudarStatus(ctx, pedidoID, domain.PedidoAguardandoPostagem); err != nil {
			return err
		}
		origem := domain.OrigemHistoricoAdmin
		if usuario == nil {
			origem = domain.OrigemHistoricoSistema
		}
		if err := r.RegistrarHistorico(ctx, pedidoID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: domain.PedidoAguardandoPostagem, Origem: origem,
			Observacao: "Etiqueta gerada, rastreio " + situacao.CodigoRastreio,
		}, usuario); err != nil {
			return err
		}
		if situacao.GeradaEm != nil {
			if _, err := r.RegistrarEventoDeRastreio(ctx, pedidoID, domain.EventoDoRastreio{Evento: domain.RastreioGerada, OcorridoEm: *situacao.GeradaEm}); err != nil {
				return err
			}
		}
		return r.RegistrarAuditoria(ctx, evento("pedido", pedidoID, domain.AuditoriaStatus, map[string]domain.Alteracao{
			"status": {De: string(p.Status), Para: string(domain.PedidoAguardandoPostagem)},
		}))
	})
}

// LinkDaEtiqueta devolve o PDF da etiqueta gerada.
func (s *Servico) LinkDaEtiqueta(ctx context.Context, pedidoID uuid.UUID) (string, error) {
	e, err := s.d.Leitura.BuscarEtiqueta(ctx, pedidoID)
	if err != nil {
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return "", domain.ErrPedidoNaoEncontrado
		}
		return "", err
	}
	if e.Situacao != domain.EtiquetaGerada {
		return "", domain.ErrEtiquetaEmGeracao
	}
	return s.d.Etiquetador.LinkDeImpressao(ctx, e.EnvioID)
}

// ---------- Rastreio (RN-163) ----------

// ConsultarEnvios é a rotina do rastreio no worker, de 3 em 3 horas (RN-163): consulta os pacotes à
// espera da postagem ou da entrega e termina as etiquetas pagas sem código. Um envio que falha não
// para os outros. Devolve quantos pedidos mudaram.
func (s *Servico) ConsultarEnvios(ctx context.Context) (int, error) {
	return s.consultar(ctx, false)
}

// TerminarEtiquetas é a rotina curta do worker para as etiquetas pagas que o Melhor Envio ainda não
// gerou (RN-162). A geração é uma fila deles: no sandbox, levou de segundos a vários minutos.
func (s *Servico) TerminarEtiquetas(ctx context.Context) (int, error) {
	return s.consultar(ctx, true)
}

func (s *Servico) consultar(ctx context.Context, soPagas bool) (int, error) {
	envios, err := s.d.Consultas.EnviosParaConsultar(ctx, soPagas)
	if err != nil {
		return 0, err
	}
	mudaram := 0
	for _, e := range envios {
		mudou, err := s.consultarEnvio(ctx, e.PedidoID, e.EnvioID)
		if err != nil {
			slog.WarnContext(ctx, "consulta do envio falhou; fica para a próxima rodada", "pedido", e.PedidoID, "erro", err)
			continue
		}
		if mudou {
			mudaram++
		}
	}
	return mudaram, nil
}

func (s *Servico) consultarEnvio(ctx context.Context, pedidoID uuid.UUID, envioID string) (bool, error) {
	situacao, err := s.d.Etiquetador.Consultar(ctx, envioID)
	if err != nil {
		return false, err
	}
	e, err := s.d.Leitura.BuscarEtiqueta(ctx, pedidoID)
	if err != nil {
		return false, err
	}
	// A etiqueta que demorou a ser gerada já leva o pedido a AGUARDANDO_POSTAGEM: conta como mudança.
	mudou := false
	if e.Situacao == domain.EtiquetaPaga {
		if situacao.CodigoRastreio == "" {
			return false, nil
		}
		if err := s.concluirEtiqueta(ctx, pedidoID, situacao, nil, eventoDoSistema); err != nil {
			return false, err
		}
		mudou = true
	}
	err = s.d.Transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		for _, ev := range situacao.Eventos() {
			novo, err := r.RegistrarEventoDeRastreio(ctx, pedidoID, ev)
			if err != nil {
				return err
			}
			mudou = mudou || novo
		}
		para := domain.StatusPeloRastreio(p.Status, situacao)
		if para == p.Status {
			return nil
		}
		mudou = true
		if err := r.MudarStatus(ctx, pedidoID, para); err != nil {
			return err
		}
		observacao := "Entregue, segundo o rastreio"
		if para == domain.PedidoEnviado {
			observacao = "Postado, segundo o rastreio"
		}
		if err := r.RegistrarHistorico(ctx, pedidoID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: para, Origem: domain.OrigemHistoricoSistema, Observacao: observacao,
		}, nil); err != nil {
			return err
		}
		if err := r.RegistrarAuditoria(ctx, eventoDoSistema("pedido", pedidoID, domain.AuditoriaStatus, map[string]domain.Alteracao{
			"status": {De: string(p.Status), Para: string(para)},
		})); err != nil {
			return err
		}
		if para != domain.PedidoEnviado {
			return nil
		}
		// RN-094: o código vai por e-mail quando a caixa é postada, e não quando a etiqueta sai.
		codigo := e.CodigoRastreio
		if codigo == "" {
			codigo = situacao.CodigoRastreio
		}
		m, err := email.PedidoEnviado(p.Cliente.Nome, p.Cliente.Email, p.NumeroExibido(), s.d.Links.Link(p.ID), codigo, domain.LinkDeRastreio(codigo))
		if err != nil {
			return err
		}
		m.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: p.ID}
		return r.EnfileirarEmail(ctx, m)
	})
	return mudou, err
}

// eventoDoSistema é a auditoria do que o worker muda, sem usuário.
func eventoDoSistema(entidade string, id uuid.UUID, acao domain.AcaoAuditoria, alteracoes map[string]domain.Alteracao) domain.EventoAuditoria {
	return domain.EventoAuditoria{Entidade: entidade, EntidadeID: id, Acao: acao, Alteracoes: alteracoes, Origem: domain.AuditoriaSistema}
}
