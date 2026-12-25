// Package carrinho calcula o carrinho e cota o frete no servidor (RN-070, RN-159 a RN-161). O
// carrinho continua no navegador; o que vale é o que este serviço calcula sobre o catálogo do
// banco, e o valor que o cliente mandar é ignorado.
package carrinho

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/gustavushenrique/heartbeat3d/api/internal/cep"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/frete"
)

// Catalogo é a leitura da vitrine. O carrinho usa a mesma regra do que a loja mostra (status,
// disponibilidade, paletas oferecidas), e não uma cópia dela. Quem implementa é
// service/catalogo.Servico.
type Catalogo interface {
	Produto(ctx context.Context, slug string) (domain.Produto, error)
	KitsAVenda(ctx context.Context) ([]domain.Kit, error)
	Montador(ctx context.Context) (domain.Montador, error)
	Cores(ctx context.Context) ([]domain.Cor, error)
}

// Repositorio é o que o serviço precisa do banco além da vitrine. Quem implementa é
// repository/postgres.CarrinhoRepo.
type Repositorio interface {
	ProdutosDasOpcoes(ctx context.Context, opcaoIDs []uuid.UUID) (map[uuid.UUID]string, error)
	EmbalagensDasOpcoes(ctx context.Context, opcaoIDs []uuid.UUID) (map[uuid.UUID]domain.Embalagem, error)
	EmbalagensDosFormatos(ctx context.Context, slugs []string) (map[string]domain.Embalagem, error)
	SalvarCotacao(ctx context.Context, c domain.Cotacao) error
	BuscarCotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error)
	// CPFDoUsuario é o CPF da conta da sessão, para o cupom de primeira compra (RN-064).
	CPFDoUsuario(ctx context.Context, id uuid.UUID) (string, error)
	// RemetenteDaLoja dá o CEP de origem da cotação (RN-176).
	RemetenteDaLoja(ctx context.Context) (domain.RemetenteDaLoja, error)
}

// Servico é o módulo de carrinho e frete. A cotação é a única escrita, de uma linha só: não
// precisa de transação.
type Servico struct {
	catalogo Catalogo
	repo     Repositorio
	cotador  frete.Cotador
	ceps     cep.Consulta
	cupons   RepositorioDeCupons
	agora    func() time.Time
}

// New monta o serviço com o relógio do sistema. A consulta de CEP é a mesma de GET /ceps, com o
// cache dela.
func New(catalogo Catalogo, repo Repositorio, cotador frete.Cotador, ceps cep.Consulta, cupons RepositorioDeCupons) *Servico {
	return &Servico{catalogo: catalogo, repo: repo, cotador: cotador, ceps: ceps, cupons: cupons, agora: time.Now}
}

// OpcoesDoCalculo é o que, além dos itens, muda o cálculo do carrinho.
type OpcoesDoCalculo struct {
	Embrulho bool
	// Cupom é o código digitado, vazio quando não há (RN-065).
	Cupom string
	// Cliente é quem compra, até onde se sabe (RN-064).
	Cliente ClienteDaCompra
	// CotacaoID, no checkout, dá valor ao cupom de frete grátis (RN-060). Nil fora dele.
	CotacaoID uuid.UUID
}

// ComRelogio troca o relógio, para o teste conferir a validade da cotação sem esperar.
func (s *Servico) ComRelogio(agora func() time.Time) *Servico {
	s.agora = agora
	return s
}

// Calcular devolve o carrinho calculado pelo servidor (RN-070). Item que o pedido recusaria
// volta marcado e fora do subtotal, em vez de derrubar o cálculo inteiro.
func (s *Servico) Calcular(ctx context.Context, itens []domain.ItemPedido, opcoes OpcoesDoCalculo) (domain.Carrinho, error) {
	calculados, avisos, err := s.calcularItens(ctx, itens)
	if err != nil {
		return domain.Carrinho{}, err
	}
	carrinho := domain.FecharCarrinho(calculados, opcoes.Embrulho, avisos)

	// O CPF da conta vale quando o checkout ainda não digitou um (RN-064).
	cliente := opcoes.Cliente
	if cliente.CPF == "" && cliente.UsuarioID != nil {
		if cliente.CPF, err = s.repo.CPFDoUsuario(ctx, *cliente.UsuarioID); err != nil {
			return domain.Carrinho{}, err
		}
	}
	resultado, err := AplicarCupom(ctx, s.cupons, opcoes.Cupom, carrinho.Itens, s.freteMaisBarato(ctx, opcoes.CotacaoID, carrinho.SubtotalCentavos), cliente, domain.HojeNaLoja(s.agora()), false)
	if err != nil {
		return domain.Carrinho{}, err
	}
	carrinho.AplicarCupomNoCarrinho(resultado.Aplicado, resultado.Recusa)
	carrinho.PrimeiraCompraNoCheckout = resultado.PrimeiraCompraNoCheckout
	return carrinho, nil
}

// freteMaisBarato é o que o cupom de frete grátis tiraria no carrinho (RN-060): a entrega mais
// barata da cotação ainda válida, ou zero quando o frete já é grátis pelo valor (RN-159). Sem
// cotação, não se sabe, e o cupom de frete vale zero na comparação.
func (s *Servico) freteMaisBarato(ctx context.Context, cotacaoID uuid.UUID, subtotal int64) *int64 {
	if cotacaoID == uuid.Nil {
		return nil
	}
	cotacao, err := s.Cotacao(ctx, cotacaoID)
	if err != nil {
		return nil
	}
	return FreteQueOCupomZera(cotacao, subtotal)
}

// FreteQueOCupomZera é o valor da entrega mais barata, que o cupom de frete grátis zera (RN-060);
// zero quando o subtotal já dá frete grátis (RN-159). Nil sem entrega na cotação.
func FreteQueOCupomZera(cotacao domain.Cotacao, subtotal int64) *int64 {
	for _, o := range cotacao.Opcoes {
		if o.Servico == domain.ServicoEntrega {
			valor := o.ValorOriginalCentavos
			if subtotal >= domain.FreteGratisAPartirDeCentavos {
				valor = 0
			}
			return &valor
		}
	}
	return nil
}

// Cotar cota o frete dos itens disponíveis para o CEP e guarda a cotação por 30 minutos
// (RN-072, RN-159 a RN-161).
func (s *Servico) Cotar(ctx context.Context, cep string, itens []domain.ItemPedido) (domain.Cotacao, error) {
	if !domain.CEPValido(cep) {
		return domain.Cotacao{}, domain.ErrCEPInvalido
	}
	// A conferência do CEP e a cotação correm ao mesmo tempo: são dois serviços externos, e um
	// depois do outro somavam quase um segundo na primeira cotação de um CEP. Se o CEP não
	// existir, a cotação que já voltou é descartada sem ser gravada.
	destino := make(chan error, 1)
	go func() { destino <- s.conferirDestino(ctx, cep) }()
	// Toda saída espera a conferência terminar: nenhuma consulta sobrevive à requisição.
	var errDestino error
	esperado := false
	esperar := func() error {
		if !esperado {
			errDestino, esperado = <-destino, true
		}
		return errDestino
	}
	defer func() { _ = esperar() }()

	calculados, _, err := s.calcularItens(ctx, itens)
	if err != nil {
		return domain.Cotacao{}, err
	}
	carrinho := domain.FecharCarrinho(calculados, false, nil)
	// TODO(decisão): a cotação decide o frete grátis pelo subtotal sem o cupom; o pedido recalcula
	// com o desconto (RN-159), e a diferença só aparece no pedido, para o cupom raro que derruba
	// o subtotal abaixo de R$ 300,00.

	var pacotes []domain.Pacote
	var cotados []domain.ItemPedido
	for i, item := range calculados {
		if !item.Disponivel() {
			continue
		}
		for _, p := range item.Pacotes {
			// Embalagem sem cadastro é falha da loja, não do cliente: a publicação exige a
			// embalagem (RN-033) e o seed a preenche (PN-025). Vira serviço indisponível, e o log
			// diz o que falta.
			if !p.Embalagem.Completa() {
				return domain.Cotacao{}, fmt.Errorf("%w: embalagem sem cadastro em %s", domain.ErrServicoIndisponivel, p.Ref)
			}
		}
		pacotes = append(pacotes, item.Pacotes...)
		cotados = append(cotados, itens[i])
	}
	if len(cotados) == 0 {
		return domain.Cotacao{}, domain.ErrNadaParaCotar
	}

	// A cotação parte do CEP do remetente, o mesmo da etiqueta, para o frete cobrado e o pago
	// saírem do mesmo lugar (RN-176).
	remetente, err := s.repo.RemetenteDaLoja(ctx)
	if err != nil {
		return domain.Cotacao{}, err
	}
	entregas, err := s.cotador.Cotar(ctx, remetente.CEPDeOrigem(), cep, pacotes)
	if err := esperar(); err != nil {
		return domain.Cotacao{}, err
	}
	if err != nil {
		return domain.Cotacao{}, err
	}
	id, err := uuid.NewV7()
	if err != nil {
		return domain.Cotacao{}, fmt.Errorf("gerar o id da cotação: %w", err)
	}
	agora := s.agora().UTC()
	cotacao := domain.Cotacao{
		ID: id, CEP: cep, ItensHash: domain.HashDosItens(cotados), SubtotalCentavos: carrinho.SubtotalCentavos,
		Opcoes: domain.MontarOpcoes(entregas, carrinho.SubtotalCentavos), ExpiraEm: agora.Add(domain.ValidadeDaCotacao), CriadoEm: agora,
	}
	if err := s.repo.SalvarCotacao(ctx, cotacao); err != nil {
		return domain.Cotacao{}, err
	}
	return cotacao, nil
}

// conferirDestino recusa o CEP que não existe (RN-160): o Melhor Envio cota qualquer número de
// 8 dígitos, e o erro só apareceria na etiqueta, depois de o cliente pagar. Com o serviço de CEP
// fora do ar, a cotação segue sem conferir: a consulta é ajuda (RN-025), e não trava a venda.
func (s *Servico) conferirDestino(ctx context.Context, numero string) error {
	_, err := s.ceps.Buscar(ctx, numero)
	switch {
	case errors.Is(err, domain.ErrCEPNaoEncontrado):
		return domain.ErrCEPInvalido
	case err != nil:
		slog.WarnContext(ctx, "consulta de cep indisponível, cotação sem conferir o destino", "erro", err)
	}
	return nil
}

// Cotacao devolve uma cotação ainda válida. A vencida é ErrCotacaoExpirada, para o pedido
// pedir outra (RN-072).
func (s *Servico) Cotacao(ctx context.Context, id uuid.UUID) (domain.Cotacao, error) {
	cotacao, err := s.repo.BuscarCotacao(ctx, id)
	if err != nil {
		return domain.Cotacao{}, err
	}
	if cotacao.Vencida(s.agora()) {
		return domain.Cotacao{}, domain.ErrCotacaoExpirada
	}
	return cotacao, nil
}

// calcularItens lê do catálogo só o que os itens pedem, uma vez por produto, e calcula cada um.
func (s *Servico) calcularItens(ctx context.Context, itens []domain.ItemPedido) ([]domain.ItemCalculado, []domain.Aviso, error) {
	ref, err := s.lerReferencias(ctx, itens)
	if err != nil {
		return nil, nil, err
	}
	calculados := make([]domain.ItemCalculado, 0, len(itens))
	var avisos []domain.Aviso
	for i, item := range itens {
		calc, avisosDoItem, err := s.calcularItem(ref, item)
		if err != nil {
			return nil, nil, err
		}
		calc.Indice = i
		calculados = append(calculados, calc)
		for _, a := range avisosDoItem {
			for k, campo := range a.Campos {
				a.Campos[k] = "itens[" + strconv.Itoa(i) + "]." + campo
			}
			avisos = append(avisos, a)
		}
	}
	return calculados, avisos, nil
}

// referencias é o que os itens do carrinho precisam do catálogo, lido uma vez por chamada.
type referencias struct {
	produtoDaOpcao map[uuid.UUID]string
	produtos       map[string]*domain.Produto
	kits           []domain.Kit
	montador       *domain.Montador
	cores          []domain.Cor
	embalagens     map[uuid.UUID]domain.Embalagem
	dosFormatos    map[string]domain.Embalagem
}

func (s *Servico) lerReferencias(ctx context.Context, itens []domain.ItemPedido) (referencias, error) {
	ref := referencias{produtos: map[string]*domain.Produto{}}
	var opcoes []uuid.UUID
	var temKit, temPlaca bool
	for _, item := range itens {
		switch item.Tipo {
		case domain.ItemProduto:
			opcoes = append(opcoes, item.OpcaoID)
		case domain.ItemKit:
			temKit = true
		case domain.ItemPlacaMontada:
			temPlaca = true
		}
	}

	var err error
	if len(opcoes) > 0 {
		if ref.produtoDaOpcao, err = s.repo.ProdutosDasOpcoes(ctx, opcoes); err != nil {
			return ref, err
		}
		for _, slug := range ref.produtoDaOpcao {
			if _, lido := ref.produtos[slug]; lido {
				continue
			}
			produto, err := s.catalogo.Produto(ctx, slug)
			switch {
			case errors.Is(err, domain.ErrProdutoNaoEncontrado):
				// Rascunho, inativo ou excluído: o item fica marcado como indisponível (RN-071).
				ref.produtos[slug] = nil
			case err != nil:
				return ref, err
			default:
				ref.produtos[slug] = &produto
			}
		}
	}
	if temKit {
		if ref.kits, err = s.catalogo.KitsAVenda(ctx); err != nil {
			return ref, err
		}
		for _, k := range ref.kits {
			for _, i := range k.Itens {
				opcoes = append(opcoes, i.OpcaoID)
			}
		}
	}
	if temPlaca {
		montador, err := s.catalogo.Montador(ctx)
		if err != nil {
			return ref, err
		}
		ref.montador = &montador
		if ref.cores, err = s.catalogo.Cores(ctx); err != nil {
			return ref, err
		}
		formatos := make([]string, 0, len(montador.Formatos))
		for _, f := range montador.Formatos {
			formatos = append(formatos, f.Slug)
		}
		if ref.dosFormatos, err = s.repo.EmbalagensDosFormatos(ctx, formatos); err != nil {
			return ref, err
		}
	}
	if len(opcoes) > 0 {
		if ref.embalagens, err = s.repo.EmbalagensDasOpcoes(ctx, opcoes); err != nil {
			return ref, err
		}
	}
	return ref, nil
}

func (s *Servico) calcularItem(ref referencias, item domain.ItemPedido) (domain.ItemCalculado, []domain.Aviso, error) {
	switch item.Tipo {
	case domain.ItemProduto:
		produto := ref.produtos[ref.produtoDaOpcao[item.OpcaoID]]
		if produto == nil {
			return indisponivel(item, "Este produto não está mais à venda"), nil, nil
		}
		calc := domain.PrecoDoProduto(*produto, item)
		if !calc.Disponivel() {
			return calc, nil, nil
		}
		calc.Pacotes = []domain.Pacote{pacoteDe(item.OpcaoID.String(), ref.embalagens[item.OpcaoID], item.Quantidade, calc.PrecoUnitarioCentavos)}
		return calc, nil, nil

	case domain.ItemKit:
		i := slices.IndexFunc(ref.kits, func(k domain.Kit) bool { return k.ID == item.KitID })
		if i < 0 {
			return indisponivel(item, "Este kit não está mais à venda"), nil, nil
		}
		kit := ref.kits[i]
		calc := domain.PrecoDoKit(kit, item)
		if !calc.Disponivel() {
			return calc, nil, nil
		}
		// O valor declarado de cada peça é a parte dela no preço do kit, pelo preço avulso: a
		// soma das peças dá o preço do kit, que é o que a loja perde se o pacote sumir.
		for _, peca := range kit.Itens {
			valor := kit.PrecoCentavos / int64(len(kit.Itens))
			if kit.PrecoAvulsoCentavos > 0 {
				valor = kit.PrecoCentavos * (peca.OpcaoPrecoCentavos + peca.MenorAcrescimoCentavos) / kit.PrecoAvulsoCentavos
			}
			calc.Pacotes = append(calc.Pacotes, pacoteDe(peca.OpcaoID.String(), ref.embalagens[peca.OpcaoID], peca.Quantidade*item.Quantidade, valor))
		}
		return calc, nil, nil

	case domain.ItemPlacaMontada:
		calc, avisos := domain.PrecoDaPlaca(*ref.montador, ref.cores, item)
		if !calc.Disponivel() {
			return calc, nil, nil
		}
		calc.Pacotes = []domain.Pacote{pacoteDe("placa-"+item.Placa.Formato, ref.dosFormatos[item.Placa.Formato], item.Quantidade, calc.PrecoUnitarioCentavos)}
		return calc, avisos, nil
	}
	// O handler só deixa passar os três tipos; chegar aqui é erro de programação.
	return domain.ItemCalculado{}, nil, fmt.Errorf("tipo de item desconhecido: %q", item.Tipo)
}

func indisponivel(item domain.ItemPedido, mensagem string) domain.ItemCalculado {
	return domain.ItemCalculado{
		Tipo: item.Tipo, Quantidade: item.Quantidade,
		Problema: &domain.ProblemaDoItem{Erro: domain.ErrItemIndisponivel, Mensagem: mensagem},
	}
}

// pacoteDe monta o pacote de uma peça. A embalagem pode estar incompleta: o cálculo do
// carrinho não depende dela, e só a cotação a confere.
func pacoteDe(ref string, e domain.Embalagem, quantidade int32, valorCentavos int64) domain.Pacote {
	return domain.Pacote{Ref: ref, Embalagem: e, Quantidade: quantidade, ValorDeclaradoCentavos: valorCentavos}
}
