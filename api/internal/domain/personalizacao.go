package domain

import (
	"fmt"
	"net/netip"
	"reflect"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
)

// Cadastro de personalização no admin (módulo 4): cores, formatos, acabamentos, paletas e a
// configuração do montador (RN-040, RN-041, RN-048, RN-049).

// UsoNoCatalogo diz onde um item do cadastro está sendo usado. Item em uso não é excluído,
// só marcado indisponível (RN-041, RN-049).
// TODO(decisão): o uso em pedidos entra quando os pedidos estiverem no banco (módulo 7).
type UsoNoCatalogo struct {
	Paletas  []string
	Produtos int
	Kits     int
	Montador bool
	// Os produtos e kits pelo nome: o diálogo de exclusão diz de onde tirar o item, com link para
	// o editor de cada um, em vez de só a contagem.
	ProdutosEmUso []ItemEmUso
	KitsEmUso     []ItemEmUso
}

// ItemEmUso é um produto ou kit que usa um item do cadastro.
type ItemEmUso struct {
	ID     uuid.UUID
	Titulo string
}

// EmUso diz se o item aparece em algum lugar.
func (u UsoNoCatalogo) EmUso() bool {
	return len(u.Paletas) > 0 || u.Produtos > 0 || u.Kits > 0 || u.Montador
}

// CorDoAdmin é uma cor como o cadastro mostra, com o uso.
type CorDoAdmin struct {
	ID uuid.UUID
	Cor
	Uso UsoNoCatalogo
}

// FormatoDoAdmin é um formato como o cadastro mostra.
type FormatoDoAdmin struct {
	ID uuid.UUID
	Formato
	Disponivel bool
	Uso        UsoNoCatalogo
}

// AcabamentoDoAdmin é um acabamento como o cadastro mostra.
type AcabamentoDoAdmin struct {
	ID uuid.UUID
	Acabamento
	Disponivel bool
	Uso        UsoNoCatalogo
}

// PaletaDoAdmin é uma paleta como o cadastro mostra.
type PaletaDoAdmin struct {
	ID uuid.UUID
	Paleta
	Uso UsoNoCatalogo
}

// ItemPorSlug é o id de um item do cadastro achado pelo slug, e se ele está disponível.
type ItemPorSlug struct {
	ID         uuid.UUID
	Disponivel bool
}

// IDsDasCores são as quatro cores de uma paleta, já conferidas.
type IDsDasCores struct{ Base, Texto, Destaque, Realce uuid.UUID }

// IDsDosPadroes são os padrões do montador, já conferidos e resolvidos em ids.
type IDsDosPadroes struct{ Formato, Acabamento, Material, CorBase, CorTexto, CorDestaque, Frase uuid.UUID }

// FraseDoAdmin é uma frase pronta com o id, que a edição usa para atualizar sem recriar.
type FraseDoAdmin struct {
	ID uuid.UUID
	FrasePronta
}

// ---------- Slug (RN-048) ----------

var (
	foraDoSlug   = regexp.MustCompile(`[^a-z0-9]+`)
	formatoSlug  = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	tamanhoSlug  = 80
	formatoDoHex = regexp.MustCompile(`^#[0-9a-f]{6}$`)
)

// GerarSlug faz o slug a partir do nome: minúsculas, sem acento, palavras ligadas por hífen
// ("Azul-marinho" → "azul-marinho", "Efeito fibra de carbono" → "efeito-fibra-de-carbono").
// Ele nasce na criação e não muda depois (RN-048).
func GerarSlug(nome string) string {
	semAcento := strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, norm.NFD.String(strings.ToLower(nome)))
	slug := strings.Trim(foraDoSlug.ReplaceAllString(semAcento, "-"), "-")
	if len(slug) > tamanhoSlug {
		slug = strings.TrimRight(slug[:tamanhoSlug], "-")
	}
	return slug
}

// SlugValido confere o formato do slug, o mesmo do CHECK das tabelas (RN-034).
func SlugValido(slug string) bool { return formatoSlug.MatchString(slug) }

// ---------- Dados de escrita ----------

// DadosDaCor é o que o admin manda ao criar ou editar uma cor (RN-040).
type DadosDaCor struct {
	Nome       string
	Hex        string
	Materiais  []string
	Disponivel bool
}

// DadosDoFormato é o que o admin manda para um formato do montador.
type DadosDoFormato struct {
	Nome               string
	LarguraMm          int32
	AlturaMm           int32
	Arredondado        bool
	MaxLinhas          int32
	MaxCaracteresLinha int32
	AcrescimoCentavos  int64
	Disponivel         bool
}

// DadosDoAcabamento é o que o admin manda para um acabamento.
type DadosDoAcabamento struct {
	Nome              string
	Dica              string
	AcrescimoCentavos int64
	Disponivel        bool
}

// DadosDaPaleta é o que o admin manda para uma paleta (RN-049), com as cores pelos slugs.
type DadosDaPaleta struct {
	Nome             string
	CorBase          string
	CorTexto         string
	CorDestaque      string
	CorRealce        string
	PermitidaEmPorta bool
}

// Limites de valor do cadastro. Acréscimo acima disso é digitação errada (R$ 1.000,00 a mais
// numa placa), e o CHECK do banco não pegaria.
const (
	maxAcrescimoCentavos = 100_000
	maxCaracteresNome    = 40
)

func exigirTexto(campos map[string]string, campo, valor string, minimo, maximo int) {
	n := utf8.RuneCountInString(strings.TrimSpace(valor))
	switch {
	case n < minimo:
		campos[campo] = "Campo obrigatório"
	case n > maximo:
		campos[campo] = fmt.Sprintf("No máximo %d caracteres", maximo)
	}
}

func exigirFaixa(campos map[string]string, campo string, valor, minimo, maximo int64, mensagem string) {
	if valor < minimo || valor > maximo {
		campos[campo] = mensagem
	}
}

func resultado(campos map[string]string) error {
	if len(campos) == 0 {
		return nil
	}
	return &ErroDeValidacao{Campos: campos}
}

// ValidarCor confere nome, hex e materiais (RN-040). Os materiais existentes são conferidos
// pelo serviço, que conhece o cadastro.
func ValidarCor(d DadosDaCor) error {
	campos := map[string]string{}
	exigirTexto(campos, "nome", d.Nome, 1, maxCaracteresNome)
	if !formatoDoHex.MatchString(d.Hex) {
		campos["hex"] = "Use o formato #rrggbb"
	}
	if len(d.Materiais) == 0 {
		campos["materiais"] = "Marque pelo menos um material"
	}
	return resultado(campos)
}

// ValidarFormato confere nome, medidas, limites da frase (RN-044) e acréscimo.
func ValidarFormato(d DadosDoFormato) error {
	campos := map[string]string{}
	exigirTexto(campos, "nome", d.Nome, 1, maxCaracteresNome)
	exigirFaixa(campos, "largura_mm", int64(d.LarguraMm), 10, 300, "De 1 a 30 cm")
	exigirFaixa(campos, "altura_mm", int64(d.AlturaMm), 10, 300, "De 1 a 30 cm")
	exigirFaixa(campos, "max_linhas", int64(d.MaxLinhas), 1, 6, "De 1 a 6 linhas")
	exigirFaixa(campos, "max_caracteres_linha", int64(d.MaxCaracteresLinha), 4, 40, "De 4 a 40 caracteres")
	// Negativo vale: formato menor que a referência sai mais barato (RN-046).
	exigirFaixa(campos, "acrescimo_centavos", d.AcrescimoCentavos, -maxAcrescimoCentavos, maxAcrescimoCentavos, "Acréscimo fora do limite (até R$ 1.000,00)")
	return resultado(campos)
}

// ValidarAcabamento confere nome, dica e acréscimo.
func ValidarAcabamento(d DadosDoAcabamento) error {
	campos := map[string]string{}
	exigirTexto(campos, "nome", d.Nome, 1, 60)
	exigirTexto(campos, "dica", d.Dica, 1, 200)
	exigirFaixa(campos, "acrescimo_centavos", d.AcrescimoCentavos, 0, maxAcrescimoCentavos, "De R$ 0,00 a R$ 1.000,00")
	return resultado(campos)
}

// ValidarPaleta confere nome e as quatro cores (RN-049). O texto não pode ser da cor da base,
// porque some (RN-042). Que as cores existam é conferido pelo serviço.
func ValidarPaleta(d DadosDaPaleta) error {
	campos := map[string]string{}
	exigirTexto(campos, "nome", d.Nome, 1, maxCaracteresNome)
	for campo, valor := range map[string]string{"cor_base": d.CorBase, "cor_texto": d.CorTexto, "cor_destaque": d.CorDestaque, "cor_realce": d.CorRealce} {
		if valor == "" {
			campos[campo] = "Escolha uma cor"
		}
	}
	if d.CorTexto != "" && d.CorTexto == d.CorBase {
		campos["cor_texto"] = "O texto precisa ser de outra cor que a base"
	}
	return resultado(campos)
}

// ---------- Montador ----------

// MaterialDoMontadorEdicao é um material oferecido no montador, pelo slug.
type MaterialDoMontadorEdicao struct {
	Material          string
	Rotulo            string
	Dica              string
	AcrescimoCentavos int64
}

// FraseDaEdicao é uma frase pronta na edição: sem ID, ela é nova.
type FraseDaEdicao struct {
	ID     uuid.UUID
	Grupo  string
	Linhas []string
}

// DadosDoMontador é a configuração inteira do "Monte sua placa". Materiais e frases
// substituem as listas atuais, como os telefones do perfil.
type DadosDoMontador struct {
	PrecoBaseCentavos         int64
	DiasProducao              int32
	FrasePropriaMaxLinhas     int32
	FrasePropriaMaxCaracteres int32
	Padroes                   PadroesDoMontador
	Materiais                 []MaterialDoMontadorEdicao
	Frases                    []FraseDaEdicao
}

// ValidarMontador confere os números e as listas. Que os padrões existam e estejam
// disponíveis é conferido pelo serviço, contra o cadastro.
func ValidarMontador(d DadosDoMontador) error {
	campos := map[string]string{}
	exigirFaixa(campos, "preco_base_centavos", d.PrecoBaseCentavos, 1, 1_000_000, "De R$ 0,01 a R$ 10.000,00")
	exigirFaixa(campos, "dias_producao", int64(d.DiasProducao), 1, 60, "De 1 a 60 dias")
	exigirFaixa(campos, "frase_propria.max_linhas", int64(d.FrasePropriaMaxLinhas), 1, 6, "De 1 a 6 linhas")
	exigirFaixa(campos, "frase_propria.max_caracteres", int64(d.FrasePropriaMaxCaracteres), 4, 40, "De 4 a 40 caracteres")
	if d.Padroes.CorTexto != "" && d.Padroes.CorTexto == d.Padroes.CorBase {
		campos["padroes.cor_texto"] = "O texto precisa ser de outra cor que a base"
	}
	if len(d.Materiais) == 0 {
		campos["materiais"] = "Ofereça pelo menos um material"
	}
	vistos := map[string]bool{}
	for i, m := range d.Materiais {
		if vistos[m.Material] {
			campos[fmt.Sprintf("materiais[%d].material", i)] = "Material repetido"
		}
		vistos[m.Material] = true
		exigirTexto(campos, fmt.Sprintf("materiais[%d].rotulo", i), m.Rotulo, 1, 60)
		exigirTexto(campos, fmt.Sprintf("materiais[%d].dica", i), m.Dica, 1, 200)
		exigirFaixa(campos, fmt.Sprintf("materiais[%d].acrescimo_centavos", i), m.AcrescimoCentavos, 0, maxAcrescimoCentavos, "De R$ 0,00 a R$ 1.000,00")
	}
	if len(d.Frases) == 0 {
		campos["frases"] = "Ofereça pelo menos uma frase"
	}
	for i, f := range d.Frases {
		exigirTexto(campos, fmt.Sprintf("frases[%d].grupo", i), f.Grupo, 1, 30)
		if len(f.Linhas) == 0 || len(f.Linhas) > 6 {
			campos[fmt.Sprintf("frases[%d].linhas", i)] = "De 1 a 6 linhas"
		}
		for j, l := range f.Linhas {
			if utf8.RuneCountInString(l) > 40 {
				campos[fmt.Sprintf("frases[%d].linhas[%d]", i, j)] = "No máximo 40 caracteres"
			}
		}
	}
	return resultado(campos)
}

// ---------- Auditoria ----------

// AutorDaEscrita é quem fez a escrita no admin, para a trilha (RN-141).
type AutorDaEscrita struct {
	UsuarioID uuid.UUID
	RequestID string
	// IP já resolvido pelos proxies confiáveis.
	IP *netip.Addr
}

// Evento monta o evento de auditoria desta escrita.
func (a AutorDaEscrita) Evento(entidade string, id uuid.UUID, acao AcaoAuditoria, alteracoes map[string]Alteracao) EventoAuditoria {
	usuario := a.UsuarioID
	return EventoAuditoria{
		Entidade: entidade, EntidadeID: id, Acao: acao, Alteracoes: alteracoes,
		Origem: AuditoriaAdmin, UsuarioID: &usuario, RequestID: a.RequestID, IP: a.IP,
	}
}

// Diferencas devolve só os campos que mudaram, com o antes e o depois (RN-141). Os mapas vêm
// com os nomes públicos dos campos, como o admin os vê.
func Diferencas(antes, depois map[string]any) map[string]Alteracao {
	mudou := map[string]Alteracao{}
	for campo, novo := range depois {
		velho := antes[campo]
		if !reflect.DeepEqual(velho, novo) {
			mudou[campo] = Alteracao{De: velho, Para: novo}
		}
	}
	return mudou
}
