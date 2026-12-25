package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/gustavushenrique/heartbeat3d/api/db/sqlc"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// PedidosRepo grava e lê pedidos (docs/features/pedidos.md). A conta automática, o telefone e
// o endereço da compra, o e-mail de confirmação e o histórico entram pela mesma transação do
// pedido: ou existem todos, ou nenhum (RN-073, RN-156).
type PedidosRepo struct {
	*CuponsRepo
	q        *sqlc.Queries
	acesso   *AcessoRepo
	carrinho *CarrinhoRepo
}

// NewPedidosRepo recebe o pool ou uma transação.
func NewPedidosRepo(db sqlc.DBTX) *PedidosRepo {
	// O cupom entra pelo mesmo repositório: a trava, a contagem e a reserva ficam na transação do
	// pedido (RN-069).
	return &PedidosRepo{CuponsRepo: NewCuponsRepo(db), q: sqlc.New(db), acesso: NewAcessoRepo(db), carrinho: NewCarrinhoRepo(db)}
}

// TravarChave serializa, até o fim da transação, os envios com a mesma chave (RN-079).
func (r *PedidosRepo) TravarChave(ctx context.Context, chave string) error {
	if err := r.q.TravarChaveDoPedido(ctx, chave); err != nil {
		return fmt.Errorf("travar a chave do pedido: %w", traduzir(err))
	}
	return nil
}

// BuscarPedidoPorChave devolve o pedido já criado com a chave e o hash da requisição dele.
func (r *PedidosRepo) BuscarPedidoPorChave(ctx context.Context, chave uuid.UUID) (uuid.UUID, string, error) {
	l, err := r.q.BuscarPedidoPorChave(ctx, chave)
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("buscar pedido pela chave: %w", traduzir(err))
	}
	return l.ID, l.RequisicaoHash, nil
}

// BuscarPedidoPorCotacao devolve o pedido já criado com a cotação (RN-079).
func (r *PedidosRepo) BuscarPedidoPorCotacao(ctx context.Context, cotacaoID uuid.UUID) (uuid.UUID, error) {
	id, err := r.q.BuscarPedidoPorCotacao(ctx, cotacaoID)
	if err != nil {
		return uuid.Nil, fmt.Errorf("buscar pedido pela cotação: %w", traduzir(err))
	}
	return id, nil
}

// BuscarCotacao lê a cotação de frete dentro da transação do pedido.
func (r *PedidosRepo) BuscarCotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error) {
	return r.carrinho.BuscarCotacao(ctx, id)
}

// BuscarUsuarioPorEmail é a conta do e-mail do checkout (RN-073).
func (r *PedidosRepo) BuscarUsuarioPorEmail(ctx context.Context, email string) (domain.Usuario, error) {
	return r.acesso.BuscarUsuarioPorEmail(ctx, email)
}

// BuscarUsuarioPorID é a conta da sessão.
func (r *PedidosRepo) BuscarUsuarioPorID(ctx context.Context, id uuid.UUID) (domain.Usuario, error) {
	return r.acesso.BuscarUsuarioPorID(ctx, id)
}

// CriarUsuario cria a conta automática da compra sem cadastro (RN-073).
func (r *PedidosRepo) CriarUsuario(ctx context.Context, u domain.Usuario) error {
	return r.acesso.CriarUsuario(ctx, u)
}

// UsuarioDoCPF devolve a conta que tem o CPF, ou ErrRegistroNaoEncontrado.
func (r *PedidosRepo) UsuarioDoCPF(ctx context.Context, cpf string) (uuid.UUID, error) {
	id, err := r.q.BuscarUsuarioPorCPF(ctx, texto(cpf))
	if err != nil {
		return uuid.Nil, fmt.Errorf("buscar conta pelo cpf: %w", traduzir(err))
	}
	return id, nil
}

// DefinirCPFSeVazio dá à conta o CPF do pedido quando ela ainda não tem um (PN-032).
func (r *PedidosRepo) DefinirCPFSeVazio(ctx context.Context, usuarioID uuid.UUID, cpf string) error {
	if err := r.q.DefinirCPFSeVazio(ctx, sqlc.DefinirCPFSeVazioParams{ID: usuarioID, Cpf: texto(cpf)}); err != nil {
		return fmt.Errorf("definir o cpf da conta: %w", traduzir(err))
	}
	return nil
}

// ContarContatos diz quantos telefones e endereços a conta tem.
func (r *PedidosRepo) ContarContatos(ctx context.Context, usuarioID uuid.UUID) (telefones, enderecos int, err error) {
	l, err := r.q.ContarContatosDoUsuario(ctx, usuarioID)
	if err != nil {
		return 0, 0, fmt.Errorf("contar contatos da conta: %w", traduzir(err))
	}
	return int(l.Telefones), int(l.Enderecos), nil
}

// CriarTelefone grava o WhatsApp do checkout como telefone principal da conta.
func (r *PedidosRepo) CriarTelefone(ctx context.Context, usuarioID uuid.UUID, numero string) error {
	err := r.q.CriarTelefone(ctx, sqlc.CriarTelefoneParams{
		ID: domain.NovoID(), UsuarioID: usuarioID, Numero: numero, Rotulo: "WhatsApp", Whatsapp: true, Principal: true,
	})
	if err != nil {
		return fmt.Errorf("criar telefone da compra: %w", traduzir(err))
	}
	return nil
}

// CriarEndereco grava o endereço do checkout como endereço principal da conta.
func (r *PedidosRepo) CriarEndereco(ctx context.Context, usuarioID uuid.UUID, e domain.Entrega) error {
	err := r.q.CriarEndereco(ctx, sqlc.CriarEnderecoParams{
		ID: domain.NovoID(), UsuarioID: usuarioID, Rotulo: "Casa", Destinatario: e.Destinatario, Cep: e.CEP,
		Logradouro: e.Logradouro, Numero: e.Numero, Complemento: texto(e.Complemento), Bairro: e.Bairro,
		Cidade: e.Cidade, Uf: e.UF, Principal: true,
	})
	if err != nil {
		return fmt.Errorf("criar endereço da compra: %w", traduzir(err))
	}
	return nil
}

// ProximoNumero reserva o próximo número do pedido (RN-076).
func (r *PedidosRepo) ProximoNumero(ctx context.Context) (int64, error) {
	numero, err := r.q.ProximoNumeroDoPedido(ctx)
	if err != nil {
		return 0, fmt.Errorf("reservar o número do pedido: %w", traduzir(err))
	}
	return numero, nil
}

// EnfileirarEmail grava o e-mail na transação do pedido (RN-156).
func (r *PedidosRepo) EnfileirarEmail(ctx context.Context, email domain.Email) error {
	return r.acesso.EnfileirarEmail(ctx, email)
}

// CriarPedido grava o pedido e os itens.
func (r *PedidosRepo) CriarPedido(ctx context.Context, p domain.Pedido) error {
	params := sqlc.CriarPedidoParams{
		ID: p.ID, Numero: p.Numero, UsuarioID: p.UsuarioID, Status: string(p.Status),
		ClienteNome: p.Cliente.Nome, ClienteEmail: p.Cliente.Email, ClienteCpf: p.Cliente.CPF,
		ClienteTelefone: p.Cliente.Telefone, CpfEmOutraConta: p.CPFEmOutraConta,
		CotacaoID: p.CotacaoID, FreteOpcaoID: p.Frete.ID, FreteServico: p.Frete.Servico,
		FreteTransportadora: p.Frete.Transportadora, FreteNome: p.Frete.Nome,
		SubtotalCentavos: p.SubtotalCentavos, DescontoCentavos: p.DescontoCentavos,
		DescontoPagamentoCentavos: p.DescontoPagamentoCentavos, FreteCentavos: p.FreteCentavos,
		EmbrulhoCentavos: p.EmbrulhoCentavos, TotalCentavos: p.TotalCentavos(), FormaPagamento: p.FormaPagamento,
		DiasProducao: p.DiasProducao, TextoConferidoEm: momento(p.TextoConferidoEm),
		ChaveIdempotencia: p.Chave, RequisicaoHash: p.RequisicaoHash, CupomCodigo: texto(p.CupomCodigo),
		PagamentoExpiraEm: p.PagamentoExpiraEm,
	}
	if p.Frete.PrazoDias != nil {
		params.FretePrazoDias = pgtype.Int4{Int32: *p.Frete.PrazoDias, Valid: true}
	}
	if e := p.Entrega; e != nil {
		params.EntregaDestinatario, params.EntregaCep, params.EntregaLogradouro = texto(e.Destinatario), texto(e.CEP), texto(e.Logradouro)
		params.EntregaNumero, params.EntregaComplemento, params.EntregaBairro = texto(e.Numero), texto(e.Complemento), texto(e.Bairro)
		params.EntregaCidade, params.EntregaUf = texto(e.Cidade), texto(e.UF)
	}
	if pr := p.Presente; pr != nil {
		params.Presente, params.PresenteMensagem, params.PresenteEmbrulho = true, texto(pr.Mensagem), pr.Embrulho
	}
	if err := r.q.CriarPedido(ctx, params); err != nil {
		return fmt.Errorf("criar pedido: %w", traduzir(err))
	}
	for _, i := range p.Itens {
		detalhe, err := json.Marshal(detalheGravado(i.Detalhe))
		if err != nil {
			return fmt.Errorf("serializar o detalhe do item: %w", err)
		}
		err = r.q.CriarItemDoPedido(ctx, sqlc.CriarItemDoPedidoParams{
			ID: i.ID, PedidoID: p.ID, Ordem: int32(i.Ordem), Tipo: i.Tipo,
			ProdutoOpcaoID: idOpcional(i.ProdutoOpcaoID), KitID: idOpcional(i.KitID),
			Titulo: i.Titulo, Descricao: i.Descricao, Material: texto(i.Material), Paleta: texto(i.Paleta),
			TextoPersonalizado: texto(i.TextoPersonalizado), Detalhe: detalhe, Quantidade: i.Quantidade,
			PrecoUnitarioCentavos: i.PrecoUnitarioCentavos, DescontoCentavos: i.DescontoCentavos,
			TotalCentavos: i.TotalCentavos(), DiasProducao: i.DiasProducao,
			DescontoPagamentoCentavos: i.DescontoPagamentoCentavos,
		})
		if err != nil {
			return fmt.Errorf("criar item do pedido: %w", traduzir(err))
		}
	}
	return nil
}

// RegistrarHistorico grava uma linha da linha do tempo do pedido.
func (r *PedidosRepo) RegistrarHistorico(ctx context.Context, pedidoID uuid.UUID, e domain.EventoDoPedido, usuarioID *uuid.UUID) error {
	params := sqlc.RegistrarHistoricoDoPedidoParams{
		ID: domain.NovoID(), PedidoID: pedidoID, StatusAnterior: texto(string(e.StatusAnterior)),
		StatusNovo: string(e.StatusNovo), Origem: e.Origem, Observacao: texto(e.Observacao),
	}
	if usuarioID != nil {
		params.UsuarioID = uuid.NullUUID{UUID: *usuarioID, Valid: true}
	}
	if err := r.q.RegistrarHistoricoDoPedido(ctx, params); err != nil {
		return fmt.Errorf("registrar histórico do pedido: %w", traduzir(err))
	}
	return nil
}

// BuscarPedido devolve o pedido inteiro, com itens e histórico. Inexistente é
// ErrPedidoNaoEncontrado.
func (r *PedidosRepo) BuscarPedido(ctx context.Context, id uuid.UUID) (domain.Pedido, error) {
	l, err := r.q.BuscarPedido(ctx, id)
	return r.completar(ctx, l, err)
}

// BuscarPedidoParaAlterar é o BuscarPedido com a linha travada até o fim da transação.
func (r *PedidosRepo) BuscarPedidoParaAlterar(ctx context.Context, id uuid.UUID) (domain.Pedido, error) {
	l, err := r.q.BuscarPedidoParaAlterar(ctx, id)
	return r.completar(ctx, l, err)
}

func (r *PedidosRepo) completar(ctx context.Context, l sqlc.Pedido, err error) (domain.Pedido, error) {
	if err != nil {
		err = traduzir(err)
		if errors.Is(err, domain.ErrRegistroNaoEncontrado) {
			return domain.Pedido{}, fmt.Errorf("buscar pedido: %w", domain.ErrPedidoNaoEncontrado)
		}
		return domain.Pedido{}, fmt.Errorf("buscar pedido: %w", err)
	}
	p := pedidoDoBanco(l)
	itens, err := r.q.ListarItensDoPedido(ctx, p.ID)
	if err != nil {
		return domain.Pedido{}, fmt.Errorf("listar itens do pedido: %w", traduzir(err))
	}
	for _, i := range itens {
		item, err := itemDoBanco(i)
		if err != nil {
			return domain.Pedido{}, err
		}
		p.Itens = append(p.Itens, item)
	}
	historico, err := r.q.ListarHistoricoDoPedido(ctx, p.ID)
	if err != nil {
		return domain.Pedido{}, fmt.Errorf("listar histórico do pedido: %w", traduzir(err))
	}
	for _, h := range historico {
		p.Historico = append(p.Historico, domain.EventoDoPedido{
			StatusAnterior: domain.StatusPedido(h.StatusAnterior.String), StatusNovo: domain.StatusPedido(h.StatusNovo),
			Origem: h.Origem, Observacao: h.Observacao.String, CriadoEm: h.CriadoEm,
		})
	}
	if p.Rastreio, err = r.rastreio(ctx, p.ID); err != nil {
		return domain.Pedido{}, err
	}
	contestacoes, err := r.q.ContestacoesDoPedido(ctx, p.ID)
	if err != nil {
		return domain.Pedido{}, fmt.Errorf("listar contestações do pedido: %w", traduzir(err))
	}
	for _, c := range contestacoes {
		p.Contestacoes = append(p.Contestacoes, domain.Contestacao{ContestacaoID: c.ContestacaoID, AbertaEm: c.AbertaEm})
	}
	return p, nil
}

// ListarPedidosDoUsuario devolve uma página de "meus pedidos", do mais novo para o mais antigo,
// com os itens (sem o histórico) e o total de pedidos da conta.
func (r *PedidosRepo) ListarPedidosDoUsuario(ctx context.Context, usuarioID uuid.UUID, pagina, porPagina int) ([]domain.Pedido, int, error) {
	total, err := r.q.ContarPedidosDoUsuario(ctx, usuarioID)
	if err != nil {
		return nil, 0, fmt.Errorf("contar pedidos: %w", traduzir(err))
	}
	linhas, err := r.q.ListarPedidosDoUsuario(ctx, sqlc.ListarPedidosDoUsuarioParams{
		UsuarioID: usuarioID, Limite: int32(porPagina), Deslocamento: int32((pagina - 1) * porPagina),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("listar pedidos: %w", traduzir(err))
	}
	pedidos := make([]domain.Pedido, 0, len(linhas))
	ids := make([]uuid.UUID, 0, len(linhas))
	posicao := map[uuid.UUID]int{}
	for i, l := range linhas {
		pedidos = append(pedidos, pedidoDoBanco(l))
		ids = append(ids, l.ID)
		posicao[l.ID] = i
	}
	if len(ids) > 0 {
		itens, err := r.q.ListarItensDosPedidos(ctx, ids)
		if err != nil {
			return nil, 0, fmt.Errorf("listar itens dos pedidos: %w", traduzir(err))
		}
		for _, i := range itens {
			item, err := itemDoBanco(i)
			if err != nil {
				return nil, 0, err
			}
			p := &pedidos[posicao[i.PedidoID]]
			p.Itens = append(p.Itens, item)
		}
	}
	return pedidos, int(total), nil
}

// CorrigirTexto grava o texto corrigido do item (RN-075).
func (r *PedidosRepo) CorrigirTexto(ctx context.Context, pedidoID uuid.UUID, item domain.ItemDoPedido) error {
	detalhe, err := json.Marshal(detalheGravado(item.Detalhe))
	if err != nil {
		return fmt.Errorf("serializar o detalhe do item: %w", err)
	}
	err = r.q.CorrigirTextoDoItem(ctx, sqlc.CorrigirTextoDoItemParams{
		ID: item.ID, PedidoID: pedidoID, TextoPersonalizado: texto(item.TextoPersonalizado), Detalhe: detalhe,
	})
	if err != nil {
		return fmt.Errorf("corrigir o texto do item: %w", traduzir(err))
	}
	return nil
}

// UsuarioTemPedidoPago diz se a conta já tem pedido pago (RN-020).
func (r *PedidosRepo) UsuarioTemPedidoPago(ctx context.Context, usuarioID uuid.UUID) (bool, error) {
	pago, err := r.q.UsuarioTemPedidoPago(ctx, usuarioID)
	if err != nil {
		return false, fmt.Errorf("conferir pedido pago: %w", traduzir(err))
	}
	return pago, nil
}

func pedidoDoBanco(l sqlc.Pedido) domain.Pedido {
	p := domain.Pedido{
		ID: l.ID, Numero: l.Numero, UsuarioID: l.UsuarioID, Status: domain.StatusPedido(l.Status),
		Cliente:         domain.DadosDoCliente{Nome: l.ClienteNome, Email: l.ClienteEmail, CPF: l.ClienteCpf, Telefone: l.ClienteTelefone},
		CPFEmOutraConta: l.CpfEmOutraConta, CotacaoID: l.CotacaoID,
		Frete: domain.OpcaoDeFrete{
			ID: l.FreteOpcaoID, Servico: l.FreteServico, Transportadora: l.FreteTransportadora, Nome: l.FreteNome,
			ValorCentavos: l.FreteCentavos, Gratis: l.FreteServico == domain.ServicoEntrega && l.FreteCentavos == 0,
		},
		SubtotalCentavos: l.SubtotalCentavos, DescontoCentavos: l.DescontoCentavos,
		DescontoPagamentoCentavos: l.DescontoPagamentoCentavos, FreteCentavos: l.FreteCentavos,
		EmbrulhoCentavos: l.EmbrulhoCentavos, FormaPagamento: l.FormaPagamento, DiasProducao: l.DiasProducao,
		TextoConferidoEm: ponteiroDeMomento(l.TextoConferidoEm), Chave: l.ChaveIdempotencia,
		RequisicaoHash: l.RequisicaoHash, CriadoEm: l.CriadoEm, CupomCodigo: l.CupomCodigo.String,
		PagamentoExpiraEm: l.PagamentoExpiraEm, PagoEm: ponteiroDeMomento(l.PagoEm),
		EnvioPrevistoEm: diaOuNada(l.EnvioPrevistoEm), NovaPrevisaoEnvioEm: diaOuNada(l.NovaPrevisaoEnvioEm),
	}
	if l.FretePrazoDias.Valid {
		prazo := l.FretePrazoDias.Int32
		p.Frete.PrazoDias = &prazo
	}
	if l.EntregaCep.Valid {
		p.Entrega = &domain.Entrega{
			Destinatario: l.EntregaDestinatario.String, CEP: l.EntregaCep.String, Logradouro: l.EntregaLogradouro.String,
			Numero: l.EntregaNumero.String, Complemento: l.EntregaComplemento.String, Bairro: l.EntregaBairro.String,
			Cidade: l.EntregaCidade.String, UF: l.EntregaUf.String,
		}
	}
	if l.Presente {
		p.Presente = &domain.Presente{Mensagem: l.PresenteMensagem.String, Embrulho: l.PresenteEmbrulho}
	}
	return p
}

func itemDoBanco(l sqlc.PedidoItem) (domain.ItemDoPedido, error) {
	var gravado detalheDoItem
	if err := json.Unmarshal(l.Detalhe, &gravado); err != nil {
		return domain.ItemDoPedido{}, fmt.Errorf("ler o detalhe do item %s: %w", l.ID, err)
	}
	return domain.ItemDoPedido{
		ID: l.ID, Ordem: int(l.Ordem), Tipo: l.Tipo, ProdutoOpcaoID: l.ProdutoOpcaoID.UUID, KitID: l.KitID.UUID,
		Titulo: l.Titulo, Descricao: l.Descricao, Material: l.Material.String, Paleta: l.Paleta.String,
		TextoPersonalizado: l.TextoPersonalizado.String, Detalhe: gravado.paraDominio(), Quantidade: l.Quantidade,
		PrecoUnitarioCentavos: l.PrecoUnitarioCentavos, DescontoCentavos: l.DescontoCentavos,
		DescontoPagamentoCentavos: l.DescontoPagamentoCentavos,
		DiasProducao:              l.DiasProducao, TextoCorrigidoEm: ponteiroDeMomento(l.TextoCorrigidoEm),
		ImpressoEm: ponteiroDeMomento(l.ImpressoEm),
	}, nil
}

// diaOuNada lê uma coluna date anulável como o dia à meia-noite em UTC.
func diaOuNada(d pgtype.Date) *time.Time {
	if !d.Valid {
		return nil
	}
	dia := time.Date(d.Time.Year(), d.Time.Month(), d.Time.Day(), 0, 0, 0, 0, time.UTC)
	return &dia
}

func idOpcional(id uuid.UUID) uuid.NullUUID {
	return uuid.NullUUID{UUID: id, Valid: id != uuid.Nil}
}

// detalheDoItem é o detalhe como fica no jsonb do item. Os nomes são estáveis: o pedido antigo
// continua legível depois de o domínio mudar.
type detalheDoItem struct {
	OpcaoNome    string        `json:"opcao_nome,omitempty"`
	MaterialNome string        `json:"material_nome,omitempty"`
	Acabamento   string        `json:"acabamento,omitempty"`
	LinhasPrevia []string      `json:"linhas_previa,omitempty"`
	RegraDoTexto *regraGravada `json:"regra_do_texto,omitempty"`
	Placa        *placaGravada `json:"placa,omitempty"`
	Pecas        []pecaGravada `json:"pecas,omitempty"`
}

type regraGravada struct {
	Obrigatorio   bool   `json:"obrigatorio"`
	MaxCaracteres int32  `json:"max_caracteres"`
	Padrao        string `json:"padrao,omitempty"`
	Modelo        string `json:"modelo,omitempty"`
	MaxLinhas     int32  `json:"max_linhas,omitempty"`
}

type placaGravada struct {
	Formato     string   `json:"formato"`
	Material    string   `json:"material"`
	Acabamento  string   `json:"acabamento"`
	CorBase     string   `json:"cor_base"`
	CorTexto    string   `json:"cor_texto"`
	CorDestaque string   `json:"cor_destaque"`
	Frase       string   `json:"frase,omitempty"`
	Linhas      []string `json:"linhas,omitempty"`
}

type pecaGravada struct {
	Titulo     string `json:"titulo"`
	OpcaoNome  string `json:"opcao_nome"`
	Quantidade int32  `json:"quantidade"`
}

func detalheGravado(d domain.DetalheDoItem) detalheDoItem {
	g := detalheDoItem{OpcaoNome: d.OpcaoNome, MaterialNome: d.MaterialNome, Acabamento: d.Acabamento, LinhasPrevia: d.LinhasPrevia}
	if r := d.RegraDoTexto; r != nil {
		g.RegraDoTexto = &regraGravada{Obrigatorio: r.Obrigatorio, MaxCaracteres: r.MaxCaracteres, Padrao: r.Padrao, Modelo: r.Modelo, MaxLinhas: r.MaxLinhas}
	}
	if p := d.Placa; p != nil {
		g.Placa = &placaGravada{
			Formato: p.Formato, Material: p.Material, Acabamento: p.Acabamento, CorBase: p.CorBase,
			CorTexto: p.CorTexto, CorDestaque: p.CorDestaque, Frase: p.Frase, Linhas: p.Linhas,
		}
	}
	for _, peca := range d.Pecas {
		g.Pecas = append(g.Pecas, pecaGravada(peca))
	}
	return g
}

func (g detalheDoItem) paraDominio() domain.DetalheDoItem {
	d := domain.DetalheDoItem{OpcaoNome: g.OpcaoNome, MaterialNome: g.MaterialNome, Acabamento: g.Acabamento, LinhasPrevia: g.LinhasPrevia}
	if r := g.RegraDoTexto; r != nil {
		d.RegraDoTexto = &domain.RegraDoTexto{Obrigatorio: r.Obrigatorio, MaxCaracteres: r.MaxCaracteres, Padrao: r.Padrao, Modelo: r.Modelo, MaxLinhas: r.MaxLinhas}
	}
	if p := g.Placa; p != nil {
		d.Placa = &domain.PlacaEscolhida{
			Formato: p.Formato, Material: p.Material, Acabamento: p.Acabamento, CorBase: p.CorBase,
			CorTexto: p.CorTexto, CorDestaque: p.CorDestaque, Frase: p.Frase, Linhas: p.Linhas,
		}
	}
	for _, peca := range g.Pecas {
		d.Pecas = append(d.Pecas, domain.PecaDoKit(peca))
	}
	return d
}

// rastreio lê o código da etiqueta gerada e os eventos da entrega (RN-163). Sem etiqueta gerada, o
// pedido não tem rastreio.
func (r *PedidosRepo) rastreio(ctx context.Context, pedidoID uuid.UUID) (*domain.RastreioDoPedido, error) {
	e, err := r.q.BuscarEtiqueta(ctx, pedidoID)
	if err != nil {
		if errors.Is(traduzir(err), domain.ErrRegistroNaoEncontrado) {
			return nil, nil
		}
		return nil, fmt.Errorf("buscar etiqueta: %w", traduzir(err))
	}
	if !e.CodigoRastreio.Valid {
		return nil, nil
	}
	eventos, err := r.q.EventosDoRastreio(ctx, pedidoID)
	if err != nil {
		return nil, fmt.Errorf("listar eventos do rastreio: %w", traduzir(err))
	}
	rastreio := &domain.RastreioDoPedido{Codigo: e.CodigoRastreio.String}
	for _, ev := range eventos {
		rastreio.Eventos = append(rastreio.Eventos, domain.EventoDoRastreio{Evento: domain.EventoDeRastreio(ev.Evento), OcorridoEm: ev.OcorridoEm})
	}
	return rastreio, nil
}
