package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Tipos de item do carrinho e do pedido (docs/api/endpoints.md, "Item no corpo").
const (
	ItemProduto      = "PRODUTO"
	ItemKit          = "KIT"
	ItemPlacaMontada = "PLACA_MONTADA"
)

// Limites do carrinho. A quantidade é a mesma do front (MAX_QTY); o teto de linhas existe para
// uma requisição não pedir ao servidor o cálculo de um carrinho sem fim.
const (
	MaxItensNoCarrinho   = 50
	MaxQuantidadePorItem = 99
)

// EmbrulhoCentavos é o valor do embrulho de presente (RN-074).
// TODO(decisão): valor provisório até a PN-050, o mesmo que o front mostrava.
const EmbrulhoCentavos int64 = 500

// Por que um item não pode ser vendido agora. São os mesmos motivos com que o pedido o recusa
// (RN-071); no carrinho, viram a marca do item, e não um erro da requisição.
var (
	ErrItemIndisponivel = errors.New("cart item unavailable")
	ErrPlacaInvalida    = errors.New("built plate is invalid")
	ErrTextoInvalido    = errors.New("custom text is invalid")
)

// PlacaEscolhida é o que o cliente montou no "Monte sua placa", pelos slugs. Frase é o slug de
// uma frase pronta; sem ela, Linhas é a frase própria.
type PlacaEscolhida struct {
	Formato     string
	Material    string
	Acabamento  string
	CorBase     string
	CorTexto    string
	CorDestaque string
	Frase       string
	Linhas      []string
}

// ItemPedido é um item como o cliente manda, sem preço nenhum (RN-070).
type ItemPedido struct {
	Tipo               string
	OpcaoID            uuid.UUID
	KitID              uuid.UUID
	Material           string
	Paleta             string
	TextoPersonalizado string
	Placa              *PlacaEscolhida
	Quantidade         int32
}

// ProblemaDoItem é o motivo de o item estar fora do subtotal. Campo é o caminho dentro do item
// ("paleta", "placa.cor_texto"), para a tela marcar o lugar certo.
type ProblemaDoItem struct {
	Erro     error
	Mensagem string
	Campo    string
}

func problema(erro error, campo, mensagem string) *ProblemaDoItem {
	return &ProblemaDoItem{Erro: erro, Campo: campo, Mensagem: mensagem}
}

// Aviso não impede a venda: só informa (docs/api/conventions.md §3.4).
type Aviso struct {
	Codigo   string
	Campos   []string
	Mensagem string
}

// Códigos de aviso do carrinho.
const (
	AvisoContrasteBaixo = "CONTRASTE_BAIXO"
	AvisoBordaNaBase    = "BORDA_IGUAL_BASE"
)

// ItemCalculado é o item com o preço do servidor. Sem Problema, ele entra no subtotal.
type ItemCalculado struct {
	Indice                int
	Tipo                  string
	Titulo                string
	Descricao             string
	Quantidade            int32
	PrecoUnitarioCentavos int64
	DiasProducao          int32
	Problema              *ProblemaDoItem
	// Pacotes é o que vai para a cotação de frete (RN-160), já multiplicado pela quantidade.
	Pacotes []Pacote
	// Detalhe é o que o pedido copia do item no momento da compra (RN-075).
	Detalhe DetalheDoItem
	// ProdutoID e Categorias decidem o escopo do cupom (RN-061). Categorias são caminhos: a raiz
	// ("decoracao") e, quando há, a subcategoria dentro dela ("decoracao/porta"), porque o slug da
	// subcategoria se repete entre raízes. Vazios no kit e na placa montada.
	ProdutoID  uuid.UUID
	Categorias []string
	// DescontoCentavos é a parte do cupom neste item (RN-067).
	DescontoCentavos int64
}

// DetalheDoItem é a cópia do que foi vendido, além do título e do preço: o que a peça é, para
// o pedido continuar igual quando o catálogo mudar (RN-075).
type DetalheDoItem struct {
	OpcaoNome    string
	MaterialNome string
	Acabamento   string
	// LinhasPrevia são as linhas do modelo, sem o texto do cliente.
	LinhasPrevia []string
	// RegraDoTexto é a regra do texto personalizado na hora da compra, para a correção depois
	// seguir a mesma regra (RN-044, RN-075). Nula quando o item não tem texto.
	RegraDoTexto *RegraDoTexto
	// Placa são as escolhas da placa montada, com as linhas já limpas.
	Placa *PlacaEscolhida
	// Pecas é a composição do kit.
	Pecas []PecaDoKit
}

// RegraDoTexto é o limite do texto do cliente num item (RN-044). No produto do catálogo vale
// o texto inteiro; na frase própria da placa, linha por linha.
type RegraDoTexto struct {
	Obrigatorio   bool
	MaxCaracteres int32
	Padrao        string
	Modelo        string
	// MaxLinhas só vale na frase própria.
	MaxLinhas int32
}

// PecaDoKit é uma peça do kit como foi vendida.
type PecaDoKit struct {
	Titulo     string
	OpcaoNome  string
	Quantidade int32
}

// Disponivel diz se o item pode ser vendido como está.
func (i ItemCalculado) Disponivel() bool { return i.Problema == nil }

// TotalCentavos é o preço da linha.
func (i ItemCalculado) TotalCentavos() int64 { return i.PrecoUnitarioCentavos * int64(i.Quantidade) }

// Carrinho é o cálculo do servidor (RN-070). O cupom entra no módulo 7; até lá o desconto é
// sempre zero.
type Carrinho struct {
	Itens            []ItemCalculado
	SubtotalCentavos int64
	DescontoCentavos int64
	EmbrulhoCentavos int64
	DiasProducao     int32
	Avisos           []Aviso
	// O cupom de RN-066: o aplicado, e o motivo de o digitado não ter sido.
	CupomAplicado *CupomAplicado
	CupomRecusado *RecusaDoCupom
	// PrimeiraCompraNoCheckout: há cupom de primeira compra, mas falta saber quem compra (RN-064).
	PrimeiraCompraNoCheckout bool
}

// TotalEstimadoCentavos é o total sem o frete, que depende do CEP e tem rota própria.
func (c Carrinho) TotalEstimadoCentavos() int64 {
	return c.SubtotalCentavos - c.DescontoCentavos + c.EmbrulhoCentavos
}

// FecharCarrinho soma só os itens disponíveis: o que o pedido recusaria não é cobrado, e a tela
// mostra o item marcado. O prazo de produção é o do item mais demorado.
func FecharCarrinho(itens []ItemCalculado, embrulho bool, avisos []Aviso) Carrinho {
	c := Carrinho{Itens: itens, Avisos: avisos}
	for _, i := range itens {
		if !i.Disponivel() {
			continue
		}
		c.SubtotalCentavos += i.TotalCentavos()
		c.DiasProducao = max(c.DiasProducao, i.DiasProducao)
	}
	if embrulho {
		c.EmbrulhoCentavos = EmbrulhoCentavos
	}
	return c
}

// ---------- Produto do catálogo ----------

// PrecoDoProduto calcula o item de produto do catálogo (RN-035, RN-071, RN-038, RN-044): a
// opção ativa mais o acréscimo do material. O produto chega como a vitrine o lê, e por isso o
// rascunho e o inativo nem chegam aqui: viram ErrProdutoNaoEncontrado antes.
func PrecoDoProduto(p Produto, item ItemPedido) ItemCalculado {
	calc := ItemCalculado{Tipo: ItemProduto, Titulo: p.Titulo, Quantidade: item.Quantidade, DiasProducao: p.DiasProducao, ProdutoID: p.ID}
	calc.Categorias = []string{p.Categoria}
	if p.Subcategoria != "" {
		calc.Categorias = append(calc.Categorias, p.Categoria+"/"+p.Subcategoria)
	}

	if p.Disponibilidade != DisponibilidadeDisponivel {
		calc.Problema = problema(ErrItemIndisponivel, "", p.Titulo+" ainda não está à venda")
		return calc
	}
	i := slices.IndexFunc(p.Opcoes, func(o OpcaoDoProduto) bool { return o.ID == item.OpcaoID })
	if i < 0 {
		calc.Problema = problema(ErrItemIndisponivel, "produto_opcao_id", "Esta opção de "+p.Titulo+" não está mais à venda")
		return calc
	}
	opcao := p.Opcoes[i]
	calc.Descricao = opcao.Nome
	calc.Detalhe.OpcaoNome = opcao.Nome
	calc.Detalhe.LinhasPrevia = p.LinhasPrevia
	if p.Acabamento != nil {
		calc.Detalhe.Acabamento = p.Acabamento.Nome
	}

	j := slices.IndexFunc(p.Materiais, func(m MaterialDoProduto) bool { return m.Slug == item.Material })
	if j < 0 {
		calc.Problema = problema(ErrItemIndisponivel, "material", "Este material não está disponível em "+p.Titulo)
		return calc
	}
	material := p.Materiais[j]
	calc.Descricao += " · " + material.Nome
	calc.Detalhe.MaterialNome = material.Nome
	calc.PrecoUnitarioCentavos = opcao.PrecoCentavos + material.AcrescimoCentavos

	// RN-038: a paleta precisa estar entre as oferecidas no material escolhido. Até a PN-026,
	// todo produto tem escolha de cor.
	k := slices.IndexFunc(p.PaletasOferecidas, func(o PaletaOferecida) bool { return o.Slug == item.Paleta })
	if k < 0 || !slices.Contains(p.PaletasOferecidas[k].Materiais, item.Material) {
		calc.Problema = problema(ErrItemIndisponivel, "paleta", "Esta paleta não está disponível em "+material.Nome+" neste produto")
		return calc
	}

	limite := p.Personalizacao.MaxCaracteres
	if opcao.MaxCaracteres > 0 {
		limite = opcao.MaxCaracteres
	}
	if p.Personalizacao.Ativa {
		calc.Detalhe.RegraDoTexto = &RegraDoTexto{
			Obrigatorio: p.Personalizacao.Obrigatoria, MaxCaracteres: limite,
			Padrao: p.Personalizacao.Padrao, Modelo: p.Personalizacao.Modelo,
		}
	}
	if msg := ConferirTextoPersonalizado(item.TextoPersonalizado, p.Personalizacao, limite); msg != "" {
		calc.Problema = problema(ErrTextoInvalido, "texto_personalizado", msg)
	}
	return calc
}

// imprimivel são os caracteres que a impressora consegue fazer (RN-044): letras com acento,
// números, espaço e pontuação comum. Emoji não entra. É a mesma lista do montador no front.
var imprimivel = regexp.MustCompile(`^[\p{L}\p{N} .,:;!?@#$%&*()\[\]{}<>/\\_+=~'"|^` + "`" + `-]*$`)

// ConferirTextoPersonalizado aplica RN-044 ao texto do produto do catálogo e devolve a mensagem
// para a pessoa, ou vazio quando o texto serve. O limite é do texto inteiro, e não por linha
// (decisão do módulo 5). Produto sem personalização não aceita texto: imprimir algo que a peça
// não prevê seria vender o que não existe.
func ConferirTextoPersonalizado(texto string, p Personalizacao, limite int32) string {
	texto = strings.TrimSpace(texto)
	switch {
	case !p.Ativa && texto != "":
		return "Este produto não aceita texto personalizado"
	case texto == "":
		if p.Ativa && p.Obrigatoria {
			return "Digite o texto da placa"
		}
		return ""
	case limite > 0 && utf8.RuneCountInString(texto) > int(limite):
		return fmt.Sprintf("Máximo de %d caracteres", limite)
	case !imprimivel.MatchString(texto):
		return "Use só letras, números e pontuação comum (sem emoji)"
	}
	if p.Padrao != "" {
		// O padrão vem das escolhas fixas do cadastro, todas válidas no RE2. Um padrão que não
		// compila recusa o texto: na dúvida, não se imprime o que o dono restringiu.
		padrao, err := regexp.Compile(p.Padrao)
		if err != nil || !padrao.MatchString(texto) {
			return "Tem caractere que este produto não aceita"
		}
	}
	return ""
}

// ---------- Kit ----------

// PrecoDoKit calcula o kit (RN-050, RN-051): o preço é o do kit, e a paleta vale para todas as
// peças, entre as que servem em todas elas. Kit que deixou de vender nem chega aqui.
func PrecoDoKit(k Kit, item ItemPedido) ItemCalculado {
	calc := ItemCalculado{
		Tipo: ItemKit, Titulo: k.Titulo, Quantidade: item.Quantidade,
		PrecoUnitarioCentavos: k.PrecoCentavos, DiasProducao: k.DiasProducao,
		Descricao: fmt.Sprintf("Kit com %d peças", len(k.Itens)),
	}
	for _, peca := range k.Itens {
		calc.Detalhe.Pecas = append(calc.Detalhe.Pecas, PecaDoKit{Titulo: peca.ProdutoTitulo, OpcaoNome: peca.OpcaoNome, Quantidade: peca.Quantidade})
	}
	if !slices.Contains(k.Paletas, item.Paleta) {
		calc.Problema = problema(ErrItemIndisponivel, "paleta", "Esta paleta não está disponível neste kit")
	}
	return calc
}

// ---------- Placa montada ----------

// PrecoDaPlaca confere e calcula a placa do montador (RN-042 a RN-046). O montador e as cores
// chegam como a vitrine lê: só formatos, acabamentos e frases disponíveis. Devolve também os
// avisos, que não impedem a venda.
func PrecoDaPlaca(m Montador, cores []Cor, item ItemPedido) (ItemCalculado, []Aviso) {
	calc := ItemCalculado{Tipo: ItemPlacaMontada, Titulo: TituloDaPlacaMontada, Quantidade: item.Quantidade, DiasProducao: m.DiasProducao}
	p := item.Placa
	if p == nil {
		calc.Problema = problema(ErrPlacaInvalida, "placa", "Faltam as escolhas da placa")
		return calc, nil
	}

	fi := slices.IndexFunc(m.Formatos, func(f Formato) bool { return f.Slug == p.Formato })
	if fi < 0 {
		calc.Problema = problema(ErrPlacaInvalida, "placa.formato", "Este formato não está disponível")
		return calc, nil
	}
	formato := m.Formatos[fi]
	ai := slices.IndexFunc(m.Acabamentos, func(a Acabamento) bool { return a.Slug == p.Acabamento })
	if ai < 0 {
		calc.Problema = problema(ErrPlacaInvalida, "placa.acabamento", "Este acabamento não está disponível")
		return calc, nil
	}
	acabamento := m.Acabamentos[ai]
	mi := slices.IndexFunc(m.Materiais, func(x MaterialDoProduto) bool { return x.Slug == p.Material })
	if mi < 0 {
		calc.Problema = problema(ErrPlacaInvalida, "placa.material", "Este material não está disponível")
		return calc, nil
	}
	material := m.Materiais[mi]

	// RN-046: preço base mais os três acréscimos.
	calc.PrecoUnitarioCentavos = m.PrecoBaseCentavos + formato.AcrescimoCentavos + acabamento.AcrescimoCentavos + material.AcrescimoCentavos
	calc.Descricao = strings.Join([]string{formato.Nome, acabamento.Nome, material.Nome}, " · ")
	calc.Detalhe.Acabamento = acabamento.Nome
	calc.Detalhe.MaterialNome = material.Nome
	copia := *p
	copia.Linhas = LimparLinhas(p.Linhas)
	calc.Detalhe.Placa = &copia

	// RN-043: as três cores existem e estão disponíveis no material.
	porSlug := make(map[string]Cor, len(cores))
	for _, c := range cores {
		porSlug[c.Slug] = c
	}
	for _, escolha := range []struct{ campo, slug string }{
		{"placa.cor_base", p.CorBase}, {"placa.cor_texto", p.CorTexto}, {"placa.cor_destaque", p.CorDestaque},
	} {
		cor, existe := porSlug[escolha.slug]
		if !existe || !cor.Disponivel || !slices.Contains(cor.Materiais, p.Material) {
			calc.Problema = problema(ErrPlacaInvalida, escolha.campo, "Esta cor não está disponível em "+material.Nome)
			return calc, nil
		}
	}
	// RN-042: texto igual à base some na peça.
	if p.CorTexto == p.CorBase {
		calc.Problema = problema(ErrPlacaInvalida, "placa.cor_texto", "O texto some: escolha uma cor diferente da base")
		return calc, nil
	}

	// RN-044 e RN-045: a frase pronta precisa caber no formato; a própria, nos limites.
	if p.Frase != "" {
		fr := slices.IndexFunc(m.Frases, func(f FrasePronta) bool { return f.Slug == p.Frase })
		if fr < 0 {
			calc.Problema = problema(ErrPlacaInvalida, "placa.frase", "Esta frase não está disponível")
			return calc, nil
		}
		if !FraseCabe(m.Frases[fr].Linhas, formato.MaxLinhas, formato.MaxCaracteresLinha) {
			calc.Problema = problema(ErrPlacaInvalida, "placa.frase", "Esta frase não cabe no formato "+formato.Nome)
			return calc, nil
		}
	} else {
		regra := RegraDoTexto{Obrigatorio: true, MaxLinhas: min(m.FrasePropriaMaxLinhas, formato.MaxLinhas), MaxCaracteres: min(m.FrasePropriaMaxCaracteres, formato.MaxCaracteresLinha)}
		calc.Detalhe.RegraDoTexto = &regra
		if msg := ConferirFrasePropria(p.Linhas, regra.MaxLinhas, regra.MaxCaracteres); msg != "" {
			calc.Problema = problema(ErrTextoInvalido, "placa.linhas", msg)
			return calc, nil
		}
	}

	return calc, avisosDaPlaca(porSlug, p)
}

// TituloDaPlacaMontada é o título da placa do montador no carrinho e no pedido.
const TituloDaPlacaMontada = "Placa montada"

// FraseCabe diz se as linhas cabem no formato (RN-045).
func FraseCabe(linhas []string, maxLinhas, maxCaracteres int32) bool {
	if len(linhas) > int(maxLinhas) {
		return false
	}
	for _, l := range linhas {
		if utf8.RuneCountInString(l) > int(maxCaracteres) {
			return false
		}
	}
	return true
}

// LimparLinhas tira os espaços sobrando de cada linha e as linhas vazias do fim, como o
// montador faz na tela.
func LimparLinhas(linhas []string) []string {
	limpas := make([]string, 0, len(linhas))
	for _, l := range linhas {
		limpas = append(limpas, strings.Join(strings.Fields(l), " "))
	}
	for len(limpas) > 0 && limpas[len(limpas)-1] == "" {
		limpas = limpas[:len(limpas)-1]
	}
	return limpas
}

// ConferirFrasePropria aplica RN-044 à frase própria, já com o limite do formato, e devolve a
// mensagem para a pessoa, ou vazio quando a frase serve.
func ConferirFrasePropria(linhas []string, maxLinhas, maxCaracteres int32) string {
	limpas := LimparLinhas(linhas)
	switch {
	case len(limpas) == 0 || limpas[0] == "":
		return "Escreva a sua frase (pelo menos a 1ª linha)"
	case len(limpas) > int(maxLinhas):
		return fmt.Sprintf("No máximo %d linha(s) neste formato", maxLinhas)
	}
	for _, l := range limpas {
		if utf8.RuneCountInString(l) > int(maxCaracteres) {
			return fmt.Sprintf("No máximo %d caracteres por linha neste formato", maxCaracteres)
		}
		if !imprimivel.MatchString(l) {
			return "Use só letras, números e pontuação comum (sem emoji)"
		}
	}
	return ""
}

// contrasteMinimo é o contraste entre texto e base abaixo do qual a placa perde leitura de
// longe (RN-042), o mesmo número do montador.
const contrasteMinimo = 4.5

// avisosDaPlaca são os avisos de RN-042, que não bloqueiam: contraste baixo entre texto e base
// e borda da mesma cor da base.
func avisosDaPlaca(cores map[string]Cor, p *PlacaEscolhida) []Aviso {
	var avisos []Aviso
	if c, ok := Contraste(cores[p.CorTexto].Hex, cores[p.CorBase].Hex); ok && c < contrasteMinimo {
		avisos = append(avisos, Aviso{
			Codigo: AvisoContrasteBaixo, Campos: []string{"placa.cor_texto"},
			Mensagem: fmt.Sprintf("Pouco contraste entre texto e base (%.1f:1). Pode perder leitura de longe", c),
		})
	}
	if p.CorDestaque == p.CorBase {
		avisos = append(avisos, Aviso{
			Codigo: AvisoBordaNaBase, Campos: []string{"placa.cor_destaque"},
			Mensagem: "A borda e a 1ª linha somem na base: ficam da mesma cor",
		})
	}
	return avisos
}

// Contraste é a razão de contraste do WCAG entre duas cores #RRGGBB. ok é falso quando algum
// hex não pode ser lido.
func Contraste(hexA, hexB string) (razao float64, ok bool) {
	la, okA := luminancia(hexA)
	lb, okB := luminancia(hexB)
	if !okA || !okB {
		return 0, false
	}
	return (max(la, lb) + 0.05) / (min(la, lb) + 0.05), true
}

func luminancia(hex string) (float64, bool) {
	hex = strings.TrimPrefix(hex, "#")
	if len(hex) != 6 {
		return 0, false
	}
	valor, err := strconv.ParseUint(hex, 16, 32)
	if err != nil {
		return 0, false
	}
	canal := func(v uint64) float64 {
		c := float64(v) / 255
		if c <= 0.03928 {
			return c / 12.92
		}
		return math.Pow((c+0.055)/1.055, 2.4)
	}
	return 0.2126*canal(valor>>16&0xff) + 0.7152*canal(valor>>8&0xff) + 0.0722*canal(valor&0xff), true
}

// ---------- Assinatura dos itens ----------

// HashDosItens é a assinatura dos itens cotados (RN-160): o pedido confere que manda os mesmos
// itens da cotação. A ordem dos itens não muda a assinatura, porque não muda o frete; o texto
// é comparado sem os espaços das pontas, como o servidor o grava.
func HashDosItens(itens []ItemPedido) string {
	linhas := make([]string, 0, len(itens))
	for _, i := range itens {
		partes := []string{i.Tipo, i.OpcaoID.String(), i.KitID.String(), i.Material, i.Paleta, strings.TrimSpace(i.TextoPersonalizado), strconv.Itoa(int(i.Quantidade))}
		if p := i.Placa; p != nil {
			partes = append(partes, p.Formato, p.Material, p.Acabamento, p.CorBase, p.CorTexto, p.CorDestaque, p.Frase)
			partes = append(partes, LimparLinhas(p.Linhas)...)
		}
		// strconv.Quote separa as partes sem ambiguidade, mesmo com o separador dentro do texto.
		for k, parte := range partes {
			partes[k] = strconv.Quote(parte)
		}
		linhas = append(linhas, strings.Join(partes, ","))
	}
	slices.Sort(linhas)
	soma := sha256.Sum256([]byte(strings.Join(linhas, "\n")))
	return hex.EncodeToString(soma[:])
}
