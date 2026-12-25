package domain

import (
	"cmp"
	"errors"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Valores do cupom, iguais aos CHECKs da migração 000010.
const (
	CupomPercentual  = "PERCENTUAL"
	CupomValorFixo   = "VALOR_FIXO"
	CupomFreteGratis = "FRETE_GRATIS"

	CupomPorCodigo   = "CODIGO"
	CupomAutomatico  = "AUTOMATICA"
	EscopoPedido     = "PEDIDO"
	EscopoProdutos   = "PRODUTOS"
	EscopoCategorias = "CATEGORIAS"

	UsoReservado  = "RESERVADO"
	UsoConfirmado = "CONFIRMADO"
	UsoLiberado   = "LIBERADO"
)

// Por que um cupom não vale (docs/api/conventions.md §3.2). O texto é técnico, para log.
var (
	// RN-060: inexistente e desativado respondem igual, para não ajudar quem tenta adivinhar.
	ErrCupomInvalido        = errors.New("coupon invalid")
	ErrCupomExpirado        = errors.New("coupon out of validity")
	ErrCupomEsgotado        = errors.New("coupon total limit reached")
	ErrCupomLimiteDoCliente = errors.New("coupon customer limit reached")
	ErrCupomPrimeiraCompra  = errors.New("coupon only for first purchase")
	// RN-064: falta saber quem compra (visitante sem CPF); o checkout confere com o CPF.
	ErrCupomPedeCPF           = errors.New("coupon needs the customer to be known")
	ErrCupomSemItensElegiveis = errors.New("coupon has no eligible item")
	// RN-066: o código digitado vale, mas um automático dá mais desconto e foi aplicado.
	ErrCupomSuperado = errors.New("coupon beaten by a bigger automatic one")
	// Admin.
	ErrCupomNaoEncontrado = errors.New("coupon not found")
	ErrCodigoDeCupomEmUso = errors.New("coupon code already in use")
	ErrCupomComUso        = errors.New("coupon already used")
)

// ErroCupomValorMinimo é o cupom abaixo do mínimo (RN-062): diz quanto falta.
type ErroCupomValorMinimo struct {
	FaltaCentavos int64
}

func (e *ErroCupomValorMinimo) Error() string { return "coupon minimum not reached" }

// Cupom é o cadastro (RN-060 a RN-068). Zero nos limites e no teto quer dizer "sem".
type Cupom struct {
	ID            uuid.UUID
	Codigo        string
	Descricao     string
	TextoDestaque string
	Tipo          string
	// PercentualCentesimos é o percentual em centésimos de ponto: 15,00% é 1500. Nunca float.
	PercentualCentesimos   int64
	ValorCentavos          int64
	DescontoMaximoCentavos int64
	Aplicacao              string
	Escopo                 string
	ValorMinimoCentavos    int64
	LimiteUsosTotal        int
	LimiteUsosCliente      int
	SoPrimeiraCompra       bool
	AceitaKit              bool
	DestacarNoProduto      bool
	// ValidoDe e ValidoAte são dias inteiros em America/Sao_Paulo, à meia-noite em UTC.
	ValidoDe  time.Time
	ValidoAte *time.Time
	Ativo     bool
	// Escopo restrito: produtos pelo id, categorias pelo caminho ("decoracao" inclui as
	// subcategorias dela; "decoracao/porta" é só a subcategoria, RN-061).
	ProdutoIDs []uuid.UUID
	Categorias []string
}

// Vigente diz se o dia de hoje (em São Paulo, como data) está na validade.
func (c Cupom) Vigente(hoje time.Time) bool {
	return !hoje.Before(c.ValidoDe) && (c.ValidoAte == nil || !hoje.After(*c.ValidoAte))
}

// Alcanca diz se o cupom vale para o item (RN-061, RN-068). A placa montada não é produto do
// catálogo e só entra no cupom do pedido todo.
func (c Cupom) Alcanca(i ItemCalculado) bool {
	if !i.Disponivel() || (i.Tipo == ItemKit && !c.AceitaKit) {
		return false
	}
	switch c.Escopo {
	case EscopoPedido:
		return true
	case EscopoProdutos:
		return i.Tipo == ItemProduto && slices.Contains(c.ProdutoIDs, i.ProdutoID)
	case EscopoCategorias:
		if i.Tipo != ItemProduto {
			return false
		}
		for _, categoria := range i.Categorias {
			if slices.Contains(c.Categorias, categoria) {
				return true
			}
		}
	}
	return false
}

// AlcancaProduto é o Alcanca para a página do produto, sem carrinho: decide o destaque (RN-065).
func (c Cupom) AlcancaProduto(produtoID uuid.UUID, categorias []string) bool {
	return c.Alcanca(ItemCalculado{Tipo: ItemProduto, ProdutoID: produtoID, Categorias: categorias, Quantidade: 1})
}

// ClienteDoCupom é o que se sabe de quem compra. Sem conta nem CPF, a primeira compra e o
// limite por cliente não podem ser conferidos (RN-064).
type ClienteDoCupom struct {
	Conhecido      bool
	PrimeiraCompra bool
}

// UsosDoCupom são os usos reservados e confirmados (RN-069): no total e os de quem compra.
type UsosDoCupom struct {
	Total     int
	DoCliente int
}

// DescontoDoCupom é o que um cupom tira: por item, na ordem do carrinho, e no frete.
type DescontoDoCupom struct {
	PorItem     []int64
	Frete       int64
	FreteGratis bool
}

// TotalCentavos é o desconto inteiro, que decide o maior (RN-066).
func (d DescontoDoCupom) TotalCentavos() int64 {
	total := d.Frete
	for _, v := range d.PorItem {
		total += v
	}
	return total
}

// AvaliarCupom confere o cupom e calcula o desconto (RN-060 a RN-068). freteMaisBarato é a
// entrega mais barata ainda cobrada, quando já há cotação; o cupom de frete grátis a zera (RN-060).
func AvaliarCupom(c Cupom, itens []ItemCalculado, freteMaisBarato *int64, cliente ClienteDoCupom, uso UsosDoCupom, hoje time.Time) (DescontoDoCupom, error) {
	if !c.Ativo {
		return DescontoDoCupom{}, ErrCupomInvalido
	}
	if !c.Vigente(hoje) {
		return DescontoDoCupom{}, ErrCupomExpirado
	}
	elegiveis := make([]int, 0, len(itens))
	var subtotal int64
	for i, item := range itens {
		if c.Alcanca(item) {
			elegiveis = append(elegiveis, i)
			subtotal += item.TotalCentavos()
		}
	}
	if len(elegiveis) == 0 {
		return DescontoDoCupom{}, ErrCupomSemItensElegiveis
	}
	if c.ValorMinimoCentavos > 0 && subtotal < c.ValorMinimoCentavos {
		return DescontoDoCupom{}, &ErroCupomValorMinimo{FaltaCentavos: c.ValorMinimoCentavos - subtotal}
	}
	if c.LimiteUsosTotal > 0 && uso.Total >= c.LimiteUsosTotal {
		return DescontoDoCupom{}, ErrCupomEsgotado
	}
	if c.SoPrimeiraCompra || c.LimiteUsosCliente > 0 {
		if !cliente.Conhecido {
			return DescontoDoCupom{}, ErrCupomPedeCPF
		}
		if c.SoPrimeiraCompra && !cliente.PrimeiraCompra {
			return DescontoDoCupom{}, ErrCupomPrimeiraCompra
		}
		if c.LimiteUsosCliente > 0 && uso.DoCliente >= c.LimiteUsosCliente {
			return DescontoDoCupom{}, ErrCupomLimiteDoCliente
		}
	}

	d := DescontoDoCupom{PorItem: make([]int64, len(itens))}
	switch c.Tipo {
	case CupomPercentual:
		var soma int64
		for _, i := range elegiveis {
			// Por item, para baixo (RN-067).
			d.PorItem[i] = itens[i].TotalCentavos() * c.PercentualCentesimos / 10000
			soma += d.PorItem[i]
		}
		if c.DescontoMaximoCentavos > 0 && soma > c.DescontoMaximoCentavos {
			distribuir(d.PorItem, itens, elegiveis, c.DescontoMaximoCentavos)
		}
	case CupomValorFixo:
		distribuir(d.PorItem, itens, elegiveis, min(c.ValorCentavos, subtotal))
	case CupomFreteGratis:
		d.FreteGratis = true
		if freteMaisBarato != nil {
			d.Frete = *freteMaisBarato
		}
	}
	return d, nil
}

// distribuir reparte o valor entre os itens elegíveis na proporção do preço de cada um, para
// baixo, e põe o resto dos centavos no item mais caro. Nenhum item fica negativo (RN-067).
func distribuir(porItem []int64, itens []ItemCalculado, elegiveis []int, valor int64) {
	var subtotal int64
	for _, i := range elegiveis {
		subtotal += itens[i].TotalCentavos()
	}
	if subtotal == 0 {
		return
	}
	var repartido int64
	maisCaro := elegiveis[0]
	for _, i := range elegiveis {
		porItem[i] = valor * itens[i].TotalCentavos() / subtotal
		repartido += porItem[i]
		if itens[i].TotalCentavos() > itens[maisCaro].TotalCentavos() {
			maisCaro = i
		}
	}
	porItem[maisCaro] += valor - repartido
}

// CandidatoACupom é um cupom que pode ser aplicado: o digitado ou um automático.
type CandidatoACupom struct {
	Cupom    Cupom
	Uso      UsosDoCupom
	Digitado bool
}

// CupomAplicado é o vencedor, com o desconto.
type CupomAplicado struct {
	Cupom    Cupom
	Desconto DescontoDoCupom
}

// RecusaDoCupom é o motivo de o código digitado não ter sido aplicado.
type RecusaDoCupom struct {
	Codigo string
	Erro   error
}

// EscolherCupom aplica RN-066: um cupom por pedido, o de maior desconto entre o digitado e os
// automáticos que valem; no empate, o digitado, que é o que a pessoa escolheu. O código digitado
// que não vale, ou que perdeu, volta com o motivo.
func EscolherCupom(candidatos []CandidatoACupom, itens []ItemCalculado, freteMaisBarato *int64, cliente ClienteDoCupom, hoje time.Time) (*CupomAplicado, *RecusaDoCupom) {
	var melhor *CupomAplicado
	var recusa *RecusaDoCupom
	melhorDigitado := false
	for _, c := range candidatos {
		desconto, err := AvaliarCupom(c.Cupom, itens, freteMaisBarato, cliente, c.Uso, hoje)
		if err != nil {
			if c.Digitado {
				recusa = &RecusaDoCupom{Codigo: c.Cupom.Codigo, Erro: err}
			}
			continue
		}
		ganha := melhor == nil || cmp.Compare(desconto.TotalCentavos(), melhor.Desconto.TotalCentavos()) > 0 ||
			(desconto.TotalCentavos() == melhor.Desconto.TotalCentavos() && c.Digitado)
		if ganha {
			if melhor != nil && melhorDigitado {
				recusa = &RecusaDoCupom{Codigo: melhor.Cupom.Codigo, Erro: ErrCupomSuperado}
			}
			melhor, melhorDigitado = &CupomAplicado{Cupom: c.Cupom, Desconto: desconto}, c.Digitado
		} else if c.Digitado {
			recusa = &RecusaDoCupom{Codigo: c.Cupom.Codigo, Erro: ErrCupomSuperado}
		}
	}
	return melhor, recusa
}

// ReservaDoCupom é o uso gravado com o pedido (RN-069): a vaga fica guardada até o pagamento.
type ReservaDoCupom struct {
	CupomID          uuid.UUID
	PedidoID         uuid.UUID
	UsuarioID        uuid.UUID
	CPF              string
	DescontoCentavos int64
	// ReservadoAte é o prazo de pagamento do pedido (RN-082): a vaga não fica presa além dele.
	ReservadoAte time.Time
}

// ---------- Admin ----------

// FiltroDeCupons são os filtros da lista do admin. Vazio é "sem filtro".
type FiltroDeCupons struct {
	Ativo     *bool
	Aplicacao string
	Busca     string
}

// CupomDoAdmin é o cupom com a contagem de usos (RN-069).
type CupomDoAdmin struct {
	Cupom
	UsosReservados  int
	UsosConfirmados int
}

// UsoDoCupomNoAdmin é uma linha dos usos de um cupom.
type UsoDoCupomNoAdmin struct {
	Situacao         string
	DescontoCentavos int64
	CriadoEm         time.Time
	PedidoID         uuid.UUID
	PedidoNumero     int64
	Cliente          string
	PedidoStatus     string
}

// fusoDaLoja é o de Uberlândia (docs/base/conventions.md): a validade do cupom é em dias
// inteiros de lá, e não de UTC, para "até 25/12" valer o dia 25 inteiro no Brasil.
var fusoDaLoja = func() *time.Location {
	fuso, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		panic("fuso America/Sao_Paulo indisponível: " + err.Error())
	}
	return fuso
}()

// HojeNaLoja é a data de hoje em São Paulo, à meia-noite em UTC, como o banco devolve um date.
func HojeNaLoja(agora time.Time) time.Time {
	a, m, d := agora.In(fusoDaLoja).Date()
	return time.Date(a, m, d, 0, 0, 0, 0, time.UTC)
}

// HoraNaLoja é o momento no fuso de São Paulo, para mostrar data e hora a quem compra.
func HoraNaLoja(momento time.Time) time.Time { return momento.In(fusoDaLoja) }

// AplicarCupomNoCarrinho grava no carrinho o desconto do cupom vencedor (RN-066, RN-067): por
// item, e no frete quando é de frete grátis. O subtotal continua sendo o dos itens sem desconto.
func (c *Carrinho) AplicarCupomNoCarrinho(aplicado *CupomAplicado, recusa *RecusaDoCupom) {
	c.CupomAplicado, c.CupomRecusado = aplicado, recusa
	if aplicado == nil {
		return
	}
	c.DescontoCentavos = 0
	for i := range c.Itens {
		c.Itens[i].DescontoCentavos = aplicado.Desconto.PorItem[i]
		c.DescontoCentavos += aplicado.Desconto.PorItem[i]
	}
}

// formatoDoCodigo é o código do cupom (RN-060): letras, números e hífen, sem hífen nas pontas.
var formatoDoCodigo = regexp.MustCompile(`^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$`)

// Limites do cadastro do cupom. Desconto fixo ou mínimo acima disso é digitação errada.
const (
	maxValorDoCupomCentavos = 10_000_000
	maxUsosDoCupom          = 1_000_000
)

// ConferirCupom aplica ao cadastro as regras de RN-060 a RN-068 e devolve todos os campos
// errados de uma vez. As listas do escopo já chegam conferidas contra o banco.
func ConferirCupom(c Cupom) error {
	campos := map[string]string{}
	exigirTexto(campos, "codigo", c.Codigo, 3, 40)
	if _, ruim := campos["codigo"]; !ruim && !formatoDoCodigo.MatchString(c.Codigo) {
		campos["codigo"] = "Use letras, números e hífen, sem espaço"
	}
	exigirTexto(campos, "descricao", c.Descricao, 1, 200)

	switch c.Tipo {
	case CupomPercentual:
		exigirFaixa(campos, "percentual", c.PercentualCentesimos, 1, 10000, "De 0,01% a 100%")
		if c.DescontoMaximoCentavos != 0 {
			exigirFaixa(campos, "desconto_maximo_centavos", c.DescontoMaximoCentavos, 1, maxValorDoCupomCentavos, "Valor fora do limite")
		}
	case CupomValorFixo:
		exigirFaixa(campos, "valor_centavos", c.ValorCentavos, 1, maxValorDoCupomCentavos, "Informe o valor do desconto")
	case CupomFreteGratis:
	default:
		campos["tipo"] = "Escolha o tipo do desconto"
	}

	switch c.Aplicacao {
	case CupomPorCodigo:
	case CupomAutomatico:
		// RN-065: automático só para a primeira compra.
		if !c.SoPrimeiraCompra {
			campos["aplicacao"] = "Cupom automático só existe para a primeira compra"
		}
	default:
		campos["aplicacao"] = "Escolha como o cupom é aplicado"
	}

	switch c.Escopo {
	case EscopoPedido:
	case EscopoProdutos:
		if len(c.ProdutoIDs) == 0 {
			campos["produto_ids"] = "Escolha pelo menos um produto"
		}
	case EscopoCategorias:
		if len(c.Categorias) == 0 {
			campos["categorias"] = "Escolha pelo menos uma categoria"
		}
	default:
		campos["escopo"] = "Escolha para o que o cupom vale"
	}

	if c.ValorMinimoCentavos != 0 {
		exigirFaixa(campos, "valor_minimo_centavos", c.ValorMinimoCentavos, 1, maxValorDoCupomCentavos, "Valor fora do limite")
	}
	if c.LimiteUsosTotal != 0 {
		exigirFaixa(campos, "limite_usos_total", int64(c.LimiteUsosTotal), 1, maxUsosDoCupom, "Informe um número a partir de 1")
	}
	if c.LimiteUsosCliente != 0 {
		exigirFaixa(campos, "limite_usos_cliente", int64(c.LimiteUsosCliente), 1, maxUsosDoCupom, "Informe um número a partir de 1")
	}
	if c.ValidoDe.IsZero() {
		campos["valido_de"] = "Informe o início da validade"
	}
	if c.ValidoAte != nil && c.ValidoAte.Before(c.ValidoDe) {
		campos["valido_ate"] = "O fim vem depois do início"
	}
	if c.DestacarNoProduto {
		// RN-065: o destaque mostra o código, então só existe no cupom por código.
		if c.Aplicacao != CupomPorCodigo {
			campos["destacar_no_produto"] = "Só o cupom por código aparece na página do produto"
		}
		exigirTexto(campos, "texto_destaque", c.TextoDestaque, 1, 80)
	} else if utf8.RuneCountInString(c.TextoDestaque) > 80 {
		campos["texto_destaque"] = "No máximo 80 caracteres"
	}
	return resultado(campos)
}

// MapaDoCupom são os campos do cupom com os nomes públicos, para a trilha de auditoria (RN-141).
func MapaDoCupom(c Cupom) map[string]any {
	ate := ""
	if c.ValidoAte != nil {
		ate = c.ValidoAte.Format(time.DateOnly)
	}
	return map[string]any{
		"codigo": c.Codigo, "descricao": c.Descricao, "texto_destaque": c.TextoDestaque, "tipo": c.Tipo,
		"percentual_centesimos": c.PercentualCentesimos, "valor_centavos": c.ValorCentavos,
		"desconto_maximo_centavos": c.DescontoMaximoCentavos, "aplicacao": c.Aplicacao, "escopo": c.Escopo,
		"valor_minimo_centavos": c.ValorMinimoCentavos, "limite_usos_total": c.LimiteUsosTotal,
		"limite_usos_cliente": c.LimiteUsosCliente, "so_primeira_compra": c.SoPrimeiraCompra, "aceita_kit": c.AceitaKit,
		"destacar_no_produto": c.DestacarNoProduto, "valido_de": c.ValidoDe.Format(time.DateOnly), "valido_ate": ate,
		"ativo": c.Ativo, "produto_ids": len(c.ProdutoIDs), "categorias": c.Categorias,
	}
}

// MudaOQueOUsoTrava diz se a edição mexe no que o cupom usado não pode mudar (RN-069): código,
// tipo e valor.
func MudaOQueOUsoTrava(antes, depois Cupom) bool {
	return !strings.EqualFold(antes.Codigo, depois.Codigo) || antes.Tipo != depois.Tipo ||
		antes.PercentualCentesimos != depois.PercentualCentesimos || antes.ValorCentavos != depois.ValorCentavos
}
