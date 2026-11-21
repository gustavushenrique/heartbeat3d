package domain

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Valores dos enums do catálogo, iguais aos CHECKs da migração 000005.
const (
	StatusRascunho = "RASCUNHO"
	StatusAtivo    = "ATIVO"
	StatusInativo  = "INATIVO"

	DisponibilidadeDisponivel = "DISPONIVEL"
	DisponibilidadeEmBreve    = "EM_BREVE"

	TipoPlaca     = "PLACA"
	TipoChaveiro  = "CHAVEIRO"
	TipoAcessorio = "ACESSORIO"

	OpcaoTamanho = "TAMANHO"
	OpcaoNivel   = "NIVEL"
)

// SlugCategoriaPorta é a subcategoria das placas de porta. RN-038 tira dela as paletas que
// não são permitidas em porta (Build Passing), e é por esse slug que o servidor sabe.
const SlugCategoriaPorta = "porta"

// Cor é um rolo de filamento (RN-040). Materiais lista em quais ela existe.
type Cor struct {
	Slug       string
	Nome       string
	Hex        string
	Disponivel bool
	Materiais  []string
}

// Paleta é uma combinação nomeada de quatro cores, pelos slugs delas.
type Paleta struct {
	Slug             string
	Nome             string
	CorBase          string
	CorTexto         string
	CorDestaque      string
	CorRealce        string
	PermitidaEmPorta bool
}

// DisponivelEm devolve os materiais, na ordem recebida, em que a paleta pode ser oferecida:
// as quatro cores precisam estar disponíveis e existir naquele material (RN-038, RN-040).
// A disponibilidade é calculada a cada leitura, e nunca gravada, porque muda sempre que uma
// cor muda.
func (p Paleta) DisponivelEm(materiais []string, cores map[string]Cor) []string {
	saida := make([]string, 0, len(materiais))
	for _, material := range materiais {
		todas := true
		for _, slug := range []string{p.CorBase, p.CorTexto, p.CorDestaque, p.CorRealce} {
			cor, existe := cores[slug]
			if !existe || !cor.Disponivel || !slices.Contains(cor.Materiais, material) {
				todas = false
				break
			}
		}
		if todas {
			saida = append(saida, material)
		}
	}
	return saida
}

// MaterialDoProduto é um material oferecido num produto, com o acréscimo sobre a opção.
type MaterialDoProduto struct {
	Slug              string
	Nome              string
	Rotulo            string
	Dica              string
	AcrescimoCentavos int64
	Padrao            bool
}

// OpcaoDoProduto é um tamanho ou um nível, com preço próprio (RN-035).
type OpcaoDoProduto struct {
	ID            uuid.UUID
	Tipo          string
	Nivel         string
	Nome          string
	Descricao     string
	MedidaTexto   string
	PrecoCentavos int64
	LarguraMm     int32
	AlturaMm      int32
	MaxCaracteres int32
	Recomendada   bool
}

// PrecoAPartirDe é o "a partir de" da vitrine (RN-054): a opção ativa mais barata somada ao
// menor acréscimo entre os materiais do produto. Sem o acréscimo, um produto vendido só em
// PETG mostraria um preço que ninguém consegue pagar. Sem opção ou sem material, não há
// preço para mostrar, e o resultado é zero.
func PrecoAPartirDe(opcoes []OpcaoDoProduto, materiais []MaterialDoProduto) int64 {
	if len(opcoes) == 0 || len(materiais) == 0 {
		return 0
	}
	menorOpcao := opcoes[0].PrecoCentavos
	for _, o := range opcoes[1:] {
		menorOpcao = min(menorOpcao, o.PrecoCentavos)
	}
	return menorOpcao + MenorAcrescimo(materiais)
}

// MenorAcrescimo é o acréscimo do material mais barato do produto.
func MenorAcrescimo(materiais []MaterialDoProduto) int64 {
	if len(materiais) == 0 {
		return 0
	}
	menor := materiais[0].AcrescimoCentavos
	for _, m := range materiais[1:] {
		menor = min(menor, m.AcrescimoCentavos)
	}
	return menor
}

// PaletasOferecidas filtra as paletas do produto pelo que pode ser oferecido (RN-038): em
// placa de porta saem as não permitidas em porta, e em cada material só ficam as paletas
// com todas as cores disponíveis nele. Paleta sem nenhum material sai da lista.
func PaletasOferecidas(doProduto []string, ehPorta bool, materiais []string, paletas map[string]Paleta, cores map[string]Cor) []PaletaOferecida {
	saida := make([]PaletaOferecida, 0, len(doProduto))
	for _, slug := range doProduto {
		paleta, existe := paletas[slug]
		if !existe || (ehPorta && !paleta.PermitidaEmPorta) {
			continue
		}
		if emQuais := paleta.DisponivelEm(materiais, cores); len(emQuais) > 0 {
			saida = append(saida, PaletaOferecida{Slug: slug, Materiais: emQuais})
		}
	}
	return saida
}

// PaletaOferecida é uma paleta do produto e os materiais em que ela pode ser escolhida.
type PaletaOferecida struct {
	Slug      string
	Materiais []string
}

// ItemDoKit é uma peça do kit, com o estado do produto e da opção no momento da leitura.
type ItemDoKit struct {
	ProdutoID              uuid.UUID
	ProdutoSlug            string
	ProdutoTitulo          string
	ProdutoTipo            string
	Ilustracao             string
	LinhasPrevia           []string
	AcabamentoSlug         string
	AcabamentoNome         string
	OpcaoID                uuid.UUID
	OpcaoNome              string
	OpcaoTipo              string
	OpcaoPrecoCentavos     int64
	Quantidade             int32
	MenorAcrescimoCentavos int64
	MaterialPadrao         string
	// Placa de porta não aceita todas as paletas (RN-038).
	ProdutoEhPorta bool

	ProdutoExiste          bool
	ProdutoStatus          string
	ProdutoVisivel         bool
	ProdutoDisponibilidade string
	OpcaoAtiva             bool
}

// Vendavel diz se a peça pode ser vendida dentro de um kit (RN-051): produto ativo, visível e
// disponível, e a opção escolhida ainda ativa.
func (i ItemDoKit) Vendavel() bool {
	return i.ProdutoExiste && i.ProdutoStatus == StatusAtivo && i.ProdutoVisivel &&
		i.ProdutoDisponibilidade == DisponibilidadeDisponivel && i.OpcaoAtiva
}

// KitVendavel aplica RN-050 e RN-051: de 2 a 6 itens, todos vendáveis. Kit que não passa
// sai da vitrine e responde 404 no link direto, porque não pode ir ao carrinho.
func KitVendavel(itens []ItemDoKit) bool {
	if len(itens) < 2 || len(itens) > 6 {
		return false
	}
	for _, i := range itens {
		if !i.Vendavel() {
			return false
		}
	}
	return true
}

// PrecoAvulsoDoKit é quanto as peças custariam compradas uma a uma, cada uma no material
// mais barato, como no "a partir de" (RN-050, RN-054). É derivado a cada leitura e nunca
// gravado: muda quando o preço de uma peça muda.
func PrecoAvulsoDoKit(itens []ItemDoKit) int64 {
	var total int64
	for _, i := range itens {
		total += (i.OpcaoPrecoCentavos + i.MenorAcrescimoCentavos) * int64(i.Quantidade)
	}
	return total
}

// EconomiaDoKit é a diferença mostrada na vitrine (RN-050). Nunca é negativa: um kit mais
// caro que a soma avulsa é erro de cadastro, conferido no admin (módulo 5), e a vitrine não
// anuncia economia que não existe.
func EconomiaDoKit(precoKit, precoAvulso int64) int64 {
	return max(precoAvulso-precoKit, 0)
}

// PaletasDoKit filtra as paletas do kit pelas que podem ser oferecidas em todas as peças, no
// material padrão de cada uma (RN-038). Peça de porta tira as paletas não permitidas em
// porta do kit inteiro, porque o kit tem uma paleta só.
func PaletasDoKit(doKit []string, itens []ItemDoKit, paletas map[string]Paleta, cores map[string]Cor) []string {
	saida := make([]string, 0, len(doKit))
	for _, slug := range doKit {
		paleta, existe := paletas[slug]
		if !existe {
			continue
		}
		serve := true
		for _, i := range itens {
			if i.ProdutoEhPorta && !paleta.PermitidaEmPorta {
				serve = false
				break
			}
			if len(paleta.DisponivelEm([]string{i.MaterialPadrao}, cores)) == 0 {
				serve = false
				break
			}
		}
		if serve {
			saida = append(saida, slug)
		}
	}
	return saida
}

// PadroesDoMontador são as escolhas iniciais do "Monte sua placa", pelos slugs.
type PadroesDoMontador struct {
	Formato     string
	Acabamento  string
	Material    string
	CorBase     string
	CorTexto    string
	CorDestaque string
	Frase       string
}

// OpcoesDoMontador é o que está disponível agora, pelos slugs, na ordem de exibição.
type OpcoesDoMontador struct {
	Formatos    []string
	Acabamentos []string
	Materiais   []string
	Frases      []string
	Cores       []Cor
}

// AjustarPadroes troca o padrão configurado que deixou de estar disponível pelo primeiro
// disponível, para o montador nunca abrir com uma escolha que o próprio servidor recusaria
// (RN-040, RN-042, RN-043). As cores são escolhidas dentro do material padrão, e o texto
// nunca fica igual à base.
func AjustarPadroes(configurado PadroesDoMontador, opcoes OpcoesDoMontador) PadroesDoMontador {
	escolher := func(lista []string, preferido string) string {
		if slices.Contains(lista, preferido) || len(lista) == 0 {
			return preferido
		}
		return lista[0]
	}
	p := PadroesDoMontador{
		Formato:    escolher(opcoes.Formatos, configurado.Formato),
		Acabamento: escolher(opcoes.Acabamentos, configurado.Acabamento),
		Material:   escolher(opcoes.Materiais, configurado.Material),
		Frase:      escolher(opcoes.Frases, configurado.Frase),
	}

	noMaterial := make([]string, 0, len(opcoes.Cores))
	for _, c := range opcoes.Cores {
		if c.Disponivel && slices.Contains(c.Materiais, p.Material) {
			noMaterial = append(noMaterial, c.Slug)
		}
	}
	p.CorBase = escolher(noMaterial, configurado.CorBase)
	p.CorDestaque = escolher(noMaterial, configurado.CorDestaque)
	p.CorTexto = configurado.CorTexto
	if !slices.Contains(noMaterial, p.CorTexto) || p.CorTexto == p.CorBase {
		for _, c := range noMaterial {
			if c != p.CorBase {
				p.CorTexto = c
				break
			}
		}
	}
	return p
}

// Limites do termo de busca da vitrine.
const (
	BuscaMinCaracteres = 2
	BuscaMaxCaracteres = 60
)

// NormalizarBusca deixa o termo como o banco compara: sem espaço sobrando e com os curingas
// do LIKE (% e _) e a barra escapados, para o que a pessoa digita ser procurado ao pé da
// letra. Acento e maiúscula são tirados no banco, pela mesma função do índice.
func NormalizarBusca(termo string) string {
	termo = strings.Join(strings.FieldsFunc(termo, unicode.IsSpace), " ")
	substituto := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return substituto.Replace(termo)
}

// TamanhoDaBusca conta os caracteres do termo já sem os espaços sobrando.
func TamanhoDaBusca(termo string) int {
	return utf8.RuneCountInString(strings.Join(strings.FieldsFunc(termo, unicode.IsSpace), " "))
}

// ---------- Modelos de leitura da vitrine ----------

// Categoria é uma raiz ou uma subcategoria. A contagem considera só produtos ATIVO e
// visíveis; na raiz ela soma os das subcategorias.
type Categoria struct {
	Slug               string
	Nome               string
	NomeCurto          string
	Titulo             string
	Comando            string
	Descricao          string
	PaiSlug            string
	QuantidadeProdutos int
	Subcategorias      []Categoria
}

// Profissao é a classificação transversal do produto (RN-053).
type Profissao struct {
	Slug               string
	Nome               string
	Descricao          string
	QuantidadeProdutos int
}

// FiltroDaVitrine são os filtros opcionais da listagem. Vazio quer dizer "sem filtro".
type FiltroDaVitrine struct {
	Categoria    string
	Subcategoria string
	Profissao    string
	// Busca já normalizada por NormalizarBusca.
	Busca string
}

// AcabamentoResumo é o acabamento fixo do produto (RN-036), como a vitrine mostra.
type AcabamentoResumo struct {
	Slug string
	Nome string
}

// ProdutoResumo é o card da vitrine.
type ProdutoResumo struct {
	ID                     uuid.UUID
	Slug                   string
	Titulo                 string
	Tipo                   string
	TipoRotulo             string
	Categoria              string
	Subcategoria           string
	Ilustracao             string
	LinhasPrevia           []string
	Acabamento             *AcabamentoResumo
	PaletaPadrao           string
	Paletas                []string
	PrecoAPartirDeCentavos int64
	QuantidadeOpcoes       int
	Disponibilidade        string
	PrevisaoTexto          string
	Selo                   string
	Profissoes             []string
}

// EhPorta diz se o produto é placa de porta, que não aceita todas as paletas (RN-038).
func (p ProdutoResumo) EhPorta() bool { return p.Subcategoria == SlugCategoriaPorta }

// Personalizacao é o campo de texto do cliente no produto (RN-044).
type Personalizacao struct {
	Ativa         bool
	Obrigatoria   bool
	Rotulo        string
	Exemplo       string
	Modelo        string
	Padrao        string
	MaxCaracteres int32
}

// Especificacao é uma linha da ficha técnica.
type Especificacao struct {
	Rotulo string
	Valor  string
}

// Produto é o detalhe da página do produto.
type Produto struct {
	ProdutoResumo
	Descricao         string
	DiasProducao      int32
	Opcoes            []OpcaoDoProduto
	Materiais         []MaterialDoProduto
	PaletasOferecidas []PaletaOferecida
	Especificacoes    []Especificacao
	Personalizacao    Personalizacao
	// CuponsDestaque são os cupons anunciados na página do produto (RN-065).
	CuponsDestaque []CupomEmDestaque
}

// CupomEmDestaque é o código e a frase do destaque ("10% off com PLACA10").
type CupomEmDestaque struct {
	Codigo string
	Texto  string
}

// PaletaDaVitrine é a paleta com os materiais em que ela pode ser oferecida agora.
type PaletaDaVitrine struct {
	Paleta
	DisponivelEm []string
}

// Formato é um formato disponível no montador.
type Formato struct {
	Slug               string
	Nome               string
	LarguraMm          int32
	AlturaMm           int32
	Arredondado        bool
	MaxLinhas          int32
	MaxCaracteresLinha int32
	AcrescimoCentavos  int64
}

// Acabamento é um acabamento disponível no montador.
type Acabamento struct {
	Slug              string
	Nome              string
	Dica              string
	AcrescimoCentavos int64
}

// FrasePronta é uma frase oferecida no montador.
type FrasePronta struct {
	Slug   string
	Grupo  string
	Linhas []string
}

// Montador é o que o "Monte sua placa" precisa para abrir (RN-044, RN-046).
type Montador struct {
	PrecoBaseCentavos         int64
	DiasProducao              int32
	FrasePropriaMaxLinhas     int32
	FrasePropriaMaxCaracteres int32
	Formatos                  []Formato
	Acabamentos               []Acabamento
	Materiais                 []MaterialDoProduto
	Frases                    []FrasePronta
	Padroes                   PadroesDoMontador
}

// Kit é um kit à venda, com a soma avulsa e a economia já calculadas (RN-050).
type Kit struct {
	ID                  uuid.UUID
	Slug                string
	Titulo              string
	Chamada             string
	Descricao           string
	PrecoCentavos       int64
	PrecoAvulsoCentavos int64
	EconomiaCentavos    int64
	DiasProducao        int32
	PaletaPadrao        string
	Paletas             []string
	Visivel             bool
	Itens               []ItemDoKit
}
