// Package pedidos cria e mostra o pedido (RN-070 a RN-079, RN-165). O servidor recalcula tudo a
// partir do catálogo e da cotação de frete, guarda cópia do que foi vendido e garante que o
// mesmo checkout nunca vira dois pedidos.
package pedidos

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/email"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/carrinho"
	"github.com/gustavushenrique/heartbeat3d/api/internal/sessao"
)

// Repositorio é o que o serviço precisa do banco. Quem implementa é
// repository/postgres.PedidosRepo.
type Repositorio interface {
	TravarChave(ctx context.Context, chave string) error
	BuscarPedidoPorChave(ctx context.Context, chave uuid.UUID) (uuid.UUID, string, error)
	BuscarPedidoPorCotacao(ctx context.Context, cotacaoID uuid.UUID) (uuid.UUID, error)
	BuscarCotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error)
	BuscarUsuarioPorEmail(ctx context.Context, email string) (domain.Usuario, error)
	BuscarUsuarioPorID(ctx context.Context, id uuid.UUID) (domain.Usuario, error)
	CriarUsuario(ctx context.Context, u domain.Usuario) error
	UsuarioDoCPF(ctx context.Context, cpf string) (uuid.UUID, error)
	DefinirCPFSeVazio(ctx context.Context, usuarioID uuid.UUID, cpf string) error
	ContarContatos(ctx context.Context, usuarioID uuid.UUID) (telefones, enderecos int, err error)
	CriarTelefone(ctx context.Context, usuarioID uuid.UUID, numero string) error
	CriarEndereco(ctx context.Context, usuarioID uuid.UUID, e domain.Entrega) error
	ProximoNumero(ctx context.Context) (int64, error)
	CriarPedido(ctx context.Context, p domain.Pedido) error
	RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error
	EnfileirarEmail(ctx context.Context, e domain.Email) error
	BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error)
	ListarPedidosDoUsuario(ctx context.Context, usuarioID uuid.UUID, pagina, porPagina int) ([]domain.Pedido, int, error)
	CorrigirTexto(ctx context.Context, pedidoID uuid.UUID, item domain.ItemDoPedido) error
	// O cupom, na mesma transação (RN-069).
	carrinho.RepositorioDeCupons
	ReservarUso(ctx context.Context, u domain.ReservaDoCupom) error
}

// Carrinho é o cálculo do módulo 6, o mesmo que a tela mostrou: preço, disponibilidade e
// detalhe de cada item (RN-070, RN-071). Quem implementa é service/carrinho.Servico. O cupom não
// entra aqui: ele é aplicado de novo dentro da transação do pedido, com a linha travada.
type Carrinho interface {
	Calcular(ctx context.Context, itens []domain.ItemPedido, opcoes carrinho.OpcoesDoCalculo) (domain.Carrinho, error)
}

// Dependencias do serviço.
type Dependencias struct {
	// Transacao roda a operação com o repositório preso a uma transação.
	Transacao func(ctx context.Context, operacao func(Repositorio) error) error
	Leitura   Repositorio
	Carrinho  Carrinho
	// SegredoDoAcompanhamento assina o link do e-mail (RN-078). Sai do segredo do JWT por
	// derivação, com rótulo próprio: as duas chaves nunca coincidem.
	SegredoDoAcompanhamento []byte
	AppURL                  string
	Agora                   func() time.Time
}

// Servico é o módulo de pedidos.
type Servico struct {
	transacao func(ctx context.Context, operacao func(Repositorio) error) error
	leitura   Repositorio
	carrinho  Carrinho
	chave     []byte
	appURL    string
	agora     func() time.Time
}

// New monta o serviço.
func New(d Dependencias) (*Servico, error) {
	if len(d.SegredoDoAcompanhamento) == 0 {
		return nil, errors.New("o segredo do acompanhamento é obrigatório")
	}
	agora := d.Agora
	if agora == nil {
		agora = time.Now
	}
	// Derivação de chave: HMAC do segredo com um rótulo. Quem tiver o link do pedido não
	// aprende nada sobre a chave dos tokens de acesso.
	derivada := hmac.New(sha256.New, d.SegredoDoAcompanhamento)
	derivada.Write([]byte("hb3d/acompanhamento-de-pedido"))
	return &Servico{
		transacao: d.Transacao, leitura: d.Leitura, carrinho: d.Carrinho,
		chave: derivada.Sum(nil), appURL: strings.TrimRight(d.AppURL, "/"), agora: agora,
	}, nil
}

// Criado é o pedido criado, com o token do link de acompanhamento (RN-078). O token não é
// gravado: ele é derivado do id, e por isso a repetição do mesmo checkout devolve o mesmo.
type Criado struct {
	Pedido domain.Pedido
	Token  string
}

// Criar cria o pedido (RN-070 a RN-079, RN-165). A sessão é opcional: sem ela, o pedido vai
// para a conta do e-mail do checkout, criada na hora se não existir (RN-073).
func (s *Servico) Criar(ctx context.Context, n domain.NovoPedido, atual *sessao.Atual) (Criado, error) {
	if err := domain.ConferirNovoPedido(n); err != nil {
		return Criado{}, err
	}
	var embrulho bool
	if n.Presente != nil {
		embrulho = n.Presente.Embrulho
	}
	// O cálculo lê o catálogo fora da transação: são leituras, e a transação fica curta.
	calculado, err := s.carrinho.Calcular(ctx, n.Itens, carrinho.OpcoesDoCalculo{Embrulho: embrulho})
	if err != nil {
		return Criado{}, err
	}
	itens, err := domain.ItensDoPedido(n.Itens, calculado.Itens)
	if err != nil {
		return Criado{}, err
	}

	var pedidoID uuid.UUID
	err = s.transacao(ctx, func(r Repositorio) error {
		// RN-079, primeira barreira: a mesma chave devolve o mesmo pedido. A trava faz o segundo
		// envio simultâneo esperar o primeiro terminar.
		if err := r.TravarChave(ctx, "chave:"+n.Chave.String()); err != nil {
			return err
		}
		existente, hash, err := r.BuscarPedidoPorChave(ctx, n.Chave)
		switch {
		case err == nil && hash != n.RequisicaoHash:
			return domain.ErrIdempotenciaConflito
		case err == nil:
			pedidoID = existente
			return nil
		case !errors.Is(err, domain.ErrRegistroNaoEncontrado):
			return err
		}

		// Segunda barreira: uma cotação vira no máximo um pedido, mesmo com outra chave.
		if err := r.TravarChave(ctx, "cotacao:"+n.CotacaoID.String()); err != nil {
			return err
		}
		if feito, err := r.BuscarPedidoPorCotacao(ctx, n.CotacaoID); err == nil {
			return &domain.ErroPedidoDuplicado{PedidoID: feito}
		} else if !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return err
		}

		pedido, reserva, err := s.montar(ctx, r, n, calculado, itens, atual)
		if err != nil {
			return err
		}
		if err := r.CriarPedido(ctx, pedido); err != nil {
			return err
		}
		// RN-069: a vaga do cupom fica reservada junto com o pedido; se algo falhar, as duas saem.
		if reserva != nil {
			if err := r.ReservarUso(ctx, *reserva); err != nil {
				return err
			}
		}
		inicio := domain.EventoDoPedido{StatusNovo: pedido.Status, Origem: domain.OrigemHistoricoCliente, Observacao: "Pedido criado"}
		if err := r.RegistrarHistorico(ctx, pedido.ID, inicio, nil); err != nil {
			return err
		}
		confirmacao, err := s.emailDeConfirmacao(pedido)
		if err != nil {
			return err
		}
		if err := r.EnfileirarEmail(ctx, confirmacao); err != nil {
			return err
		}
		pedidoID = pedido.ID
		return nil
	})
	if err != nil {
		return Criado{}, err
	}
	pedido, err := s.leitura.BuscarPedido(ctx, pedidoID)
	if err != nil {
		return Criado{}, err
	}
	return Criado{Pedido: pedido, Token: s.token(pedido.ID)}, nil
}

// montar confere a cotação, decide o frete, acha (ou cria) a conta e monta o pedido.
func (s *Servico) montar(ctx context.Context, r Repositorio, n domain.NovoPedido, calculado domain.Carrinho, itens []domain.ItemDoPedido, atual *sessao.Atual) (domain.Pedido, *domain.ReservaDoCupom, error) {
	agora := s.agora().UTC()
	cotacao, err := r.BuscarCotacao(ctx, n.CotacaoID)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	// RN-160: cotação vencida, ou de outros itens, pede outra cotação.
	if cotacao.Vencida(agora) || domain.HashDosItens(n.Itens) != cotacao.ItensHash {
		return domain.Pedido{}, nil, domain.ErrCotacaoExpirada
	}
	usuario, err := s.conta(ctx, r, n.Cliente, atual)
	if err != nil {
		return domain.Pedido{}, nil, err
	}

	// RN-066 a RN-069: o cupom é escolhido de novo, com as linhas travadas, pelo CPF e pela conta
	// do pedido. O código digitado que não vale recusa o pedido; o que perdeu para um automático
	// maior, não.
	cliente := carrinho.ClienteDaCompra{UsuarioID: &usuario.ID, CPF: n.Cliente.CPF}
	cupom, err := carrinho.AplicarCupom(ctx, r, n.Cupom, calculado.Itens,
		carrinho.FreteQueOCupomZera(cotacao, calculado.SubtotalCentavos), cliente, domain.HojeNaLoja(agora), true)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	if cupom.Recusa != nil && !errors.Is(cupom.Recusa.Erro, domain.ErrCupomSuperado) {
		return domain.Pedido{}, nil, cupom.Recusa.Erro
	}
	var desconto int64
	if cupom.Aplicado != nil {
		for i := range itens {
			itens[i].DescontoCentavos = cupom.Aplicado.Desconto.PorItem[i]
			desconto += itens[i].DescontoCentavos
		}
	}

	// RN-159: o frete grátis por valor conta o subtotal já com o desconto do cupom.
	frete, err := domain.FreteDoPedido(cotacao, n.FreteOpcaoID, calculado.SubtotalCentavos-desconto)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	if cupom.Aplicado != nil && cupom.Aplicado.Desconto.FreteGratis && domain.EntregaMaisBarata(cotacao, frete.ID) {
		// RN-060: o cupom de frete grátis zera a entrega mais barata.
		frete.ValorCentavos, frete.Gratis = 0, true
	}
	var entrega *domain.Entrega
	if frete.Servico == domain.ServicoEntrega {
		if err := domain.ConferirEntrega(n.Entrega, cotacao); err != nil {
			return domain.Pedido{}, nil, err
		}
		entrega = n.Entrega
	}
	emOutraConta, err := s.vincularCPF(ctx, r, usuario, n.Cliente.CPF)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	// O checkout era mock até aqui e não gravava contato nenhum. Conta sem telefone ou sem
	// endereço recebe os da compra como principais; quem já tem não ganha duplicata.
	telefones, enderecos, err := r.ContarContatos(ctx, usuario.ID)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	if telefones == 0 {
		if err := r.CriarTelefone(ctx, usuario.ID, n.Cliente.Telefone); err != nil {
			return domain.Pedido{}, nil, err
		}
	}
	if enderecos == 0 && entrega != nil {
		if err := r.CriarEndereco(ctx, usuario.ID, *entrega); err != nil {
			return domain.Pedido{}, nil, err
		}
	}

	// RN-086: o desconto do Pix vale sobre os itens já com o cupom; no cartão, os itens ficam
	// com zero.
	descontoPix := domain.AplicarDescontoPix(n.FormaPagamento, itens)

	numero, err := r.ProximoNumero(ctx)
	if err != nil {
		return domain.Pedido{}, nil, err
	}
	pedido := domain.Pedido{
		ID: domain.NovoID(), Numero: numero, UsuarioID: usuario.ID, Status: domain.PedidoAguardandoPagamento,
		Cliente: n.Cliente, CPFEmOutraConta: emOutraConta, Entrega: entrega, CotacaoID: n.CotacaoID, Frete: frete,
		SubtotalCentavos: calculado.SubtotalCentavos, DescontoCentavos: desconto, DescontoPagamentoCentavos: descontoPix,
		FreteCentavos: frete.ValorCentavos, EmbrulhoCentavos: calculado.EmbrulhoCentavos,
		FormaPagamento: n.FormaPagamento, DiasProducao: calculado.DiasProducao, Presente: n.Presente,
		Chave: n.Chave, RequisicaoHash: n.RequisicaoHash, Itens: itens, CriadoEm: agora,
		// RN-082: o prazo para pagar conta da criação; a reserva do cupom vence com ele.
		PagamentoExpiraEm: domain.PrazoParaPagar(n.FormaPagamento, agora),
	}
	if domain.TemTextoPersonalizado(n.Itens) {
		pedido.TextoConferidoEm = &agora
	}
	var reserva *domain.ReservaDoCupom
	if a := cupom.Aplicado; a != nil {
		pedido.CupomCodigo = a.Cupom.Codigo
		// O desconto do uso conta o frete que o cupom zerou, para o admin ver quanto ele custou.
		valor := desconto
		if a.Desconto.FreteGratis && frete.Gratis {
			valor += frete.ValorOriginalCentavos
		}
		reserva = &domain.ReservaDoCupom{
			CupomID: a.Cupom.ID, PedidoID: pedido.ID, UsuarioID: usuario.ID, CPF: n.Cliente.CPF,
			DescontoCentavos: valor, ReservadoAte: pedido.PagamentoExpiraEm,
		}
	}
	return pedido, reserva, nil
}

// conta é a conta do pedido (RN-073): a da sessão; sem sessão, a do e-mail; sem conta, uma
// nova, sem senha (RN-010). A resposta é a mesma nos três casos: o checkout não revela se o
// e-mail tem conta.
func (s *Servico) conta(ctx context.Context, r Repositorio, cliente domain.DadosDoCliente, atual *sessao.Atual) (domain.Usuario, error) {
	if atual != nil {
		return r.BuscarUsuarioPorID(ctx, atual.UsuarioID)
	}
	existente, err := r.BuscarUsuarioPorEmail(ctx, cliente.Email)
	if err == nil {
		return existente, nil
	}
	if !errors.Is(err, domain.ErrRegistroNaoEncontrado) {
		return domain.Usuario{}, err
	}
	nova := domain.Usuario{
		ID: domain.NovoID(), Nome: cliente.Nome, Email: cliente.Email,
		Papel: domain.PapelCliente, Status: domain.UsuarioAtivo, Origem: domain.OrigemCheckout,
	}
	if err := r.CriarUsuario(ctx, nova); err != nil {
		return domain.Usuario{}, err
	}
	return nova, nil
}

// vincularCPF aplica PN-032: o pedido sempre guarda o CPF informado; a conta só o recebe se
// ainda não tiver um e se ele não for de outra conta. CPF de outra conta vira a marca do pedido,
// e a tela não diz nada, para não revelar que o CPF tem conta (RN-020).
func (s *Servico) vincularCPF(ctx context.Context, r Repositorio, usuario domain.Usuario, cpf string) (emOutraConta bool, err error) {
	dono, err := r.UsuarioDoCPF(ctx, cpf)
	switch {
	case err == nil:
		return dono != usuario.ID, nil
	case !errors.Is(err, domain.ErrRegistroNaoEncontrado):
		return false, err
	}
	if usuario.CPF == "" {
		return false, r.DefinirCPFSeVazio(ctx, usuario.ID, cpf)
	}
	return false, nil
}

func (s *Servico) emailDeConfirmacao(p domain.Pedido) (domain.Email, error) {
	dados := email.DadosDoPedidoConfirmado{
		Numero: p.NumeroExibido(), TotalCentavos: p.TotalCentavos(),
		Link: s.Link(p.ID),
	}
	for _, i := range p.Itens {
		linha := fmt.Sprintf("%d× %s", i.Quantidade, i.Titulo)
		if i.Descricao != "" {
			linha += " · " + i.Descricao
		}
		dados.Itens = append(dados.Itens, linha)
		if i.TextoPersonalizado != "" {
			dados.Textos = append(dados.Textos, fmt.Sprintf("%q em %s", strings.ReplaceAll(i.TextoPersonalizado, "\n", " / "), i.Titulo))
		}
	}
	e, err := email.PedidoConfirmado(p.Cliente.Nome, p.Cliente.Email, dados)
	if err != nil {
		return domain.Email{}, err
	}
	e.Referencia = &domain.ReferenciaEmail{Tipo: "pedido", ID: p.ID}
	return e, nil
}

// token assina o id do pedido para o link do e-mail (RN-078).
func (s *Servico) token(id uuid.UUID) string {
	mac := hmac.New(sha256.New, s.chave)
	mac.Write(id[:])
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

// Alcanca diz se quem pede alcança o pedido. É a mesma regra das rotas do pedido, usada pelo
// pagamento e pelo cancelamento (RN-078, RN-087).
func (s *Servico) Alcanca(p domain.Pedido, atual *sessao.Atual, token string) bool {
	return s.acessivel(p, atual, token)
}

// Link é o endereço do pedido com o token, para os e-mails (RN-078).
func (s *Servico) Link(id uuid.UUID) string {
	return fmt.Sprintf("%s/pedido/%s?token=%s", s.appURL, id, s.token(id))
}

// acessivel diz se quem pede alcança o pedido: o dono logado ou quem tem o link (RN-016,
// RN-078). O admin vê pelas rotas dele (módulo 9).
func (s *Servico) acessivel(p domain.Pedido, atual *sessao.Atual, token string) bool {
	if atual != nil && atual.UsuarioID == p.UsuarioID {
		return true
	}
	return token != "" && hmac.Equal([]byte(token), []byte(s.token(p.ID)))
}

// Obter devolve o pedido a quem o alcança. Para os outros, inexistente e alheio são o mesmo
// ErrPedidoNaoEncontrado.
func (s *Servico) Obter(ctx context.Context, id uuid.UUID, atual *sessao.Atual, token string) (domain.Pedido, error) {
	p, err := s.leitura.BuscarPedido(ctx, id)
	if err != nil {
		return domain.Pedido{}, err
	}
	if !s.acessivel(p, atual, token) {
		return domain.Pedido{}, domain.ErrPedidoNaoEncontrado
	}
	return p, nil
}

// Listar devolve uma página dos pedidos da conta da sessão (RN-016).
func (s *Servico) Listar(ctx context.Context, atual sessao.Atual, pagina, porPagina int) ([]domain.Pedido, int, error) {
	return s.leitura.ListarPedidosDoUsuario(ctx, atual.UsuarioID, pagina, porPagina)
}

// CorrigirTexto troca o texto personalizado de um item enquanto a impressão não começou
// (RN-075). A linha do pedido fica travada: a mudança para IMPRIMINDO não passa no meio.
func (s *Servico) CorrigirTexto(ctx context.Context, pedidoID, itemID uuid.UUID, texto string, atual *sessao.Atual, token string) (domain.Pedido, error) {
	err := s.transacao(ctx, func(r Repositorio) error {
		p, err := r.BuscarPedidoParaAlterar(ctx, pedidoID)
		if err != nil {
			return err
		}
		if !s.acessivel(p, atual, token) {
			return domain.ErrPedidoNaoEncontrado
		}
		var item *domain.ItemDoPedido
		for i := range p.Itens {
			if p.Itens[i].ID == itemID {
				item = &p.Itens[i]
			}
		}
		if item == nil {
			return domain.ErrPedidoNaoEncontrado
		}
		novo, err := domain.CorrigirTexto(p.Status, *item, texto)
		if err != nil {
			return err
		}
		if novo == item.TextoPersonalizado {
			return nil
		}
		item.TextoPersonalizado = novo
		if item.Detalhe.Placa != nil {
			item.Detalhe.Placa.Linhas = strings.Split(novo, "\n")
		}
		if err := r.CorrigirTexto(ctx, p.ID, *item); err != nil {
			return err
		}
		var quem *uuid.UUID
		if atual != nil {
			quem = &atual.UsuarioID
		}
		return r.RegistrarHistorico(ctx, p.ID, domain.EventoDoPedido{
			StatusAnterior: p.Status, StatusNovo: p.Status, Origem: domain.OrigemHistoricoCliente,
			Observacao: "Texto corrigido em " + item.Titulo,
		}, quem)
	})
	if err != nil {
		return domain.Pedido{}, err
	}
	return s.leitura.BuscarPedido(ctx, pedidoID)
}
