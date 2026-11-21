package domain

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Cadastro de produtos no admin (módulo 5): os três eixos de estado (RN-030 a RN-032), a
// conferência de publicação (RN-033), o slug que trava depois de publicado (RN-034), as opções
// (RN-035), o acabamento fixo (RN-036) e os materiais (RN-037).

// Níveis de opção de produto específico (RN-035), na ordem em que aparecem.
const (
	NivelEssencial = "ESSENCIAL"
	NivelPadrao    = "PADRAO"
	NivelPremium   = "PREMIUM"
)

// Origens do arquivo 3D, iguais ao CHECK de produto.origem_modelo_3d.
var origensDoModelo3D = []string{"PROPRIO", "CRIAR", "MAKERWORLD", "MAKERWORLD_REMIX"}

// OpcaoDoAdmin é uma opção como o cadastro edita, com os dados de produção e de frete. Medida,
// peso e tempo em zero querem dizer "não informado": o banco guarda nulo, e os CHECKs de lá
// recusam zero, então os dois nunca se confundem.
type OpcaoDoAdmin struct {
	// Zero na edição: opção nova.
	ID                      uuid.UUID
	Tipo                    string
	Nivel                   string
	Nome                    string
	Descricao               string
	MedidaTexto             string
	PrecoCentavos           int64
	LarguraMm               int32
	AlturaMm                int32
	ProfundidadeMm          int32
	PesoG                   int32
	EmbalagemLarguraMm      int32
	EmbalagemAlturaMm       int32
	EmbalagemProfundidadeMm int32
	PesoEmbaladoG           int32
	FilamentoG              int32
	ImpressaoMin            int32
	MaxCaracteres           int32
	Recomendada             bool
	Ativa                   bool
}

// MaterialDaEdicao é um material oferecido no produto, pelo slug (RN-037).
type MaterialDaEdicao struct {
	Material          string
	Rotulo            string
	Dica              string
	AcrescimoCentavos int64
	Padrao            bool
}

// Modelo3D é a origem do arquivo de impressão, só para o admin (decisão de 12/11).
type Modelo3D struct {
	Origem  string
	Licenca string
	URL     string
}

// DadosDoProduto é tudo o que o editor manda de uma vez. Status e data de publicação ficam de
// fora: mudam só por publicar e inativar, que têm pré-condição própria (RN-033).
type DadosDoProduto struct {
	Slug         string
	Titulo       string
	TipoRotulo   string
	Tipo         string
	Ilustracao   string
	Categoria    string
	Subcategoria string
	Descricao    string
	LinhasPrevia []string
	Acabamento   string
	PaletaPadrao string
	Selo         string
	// RN-031 e RN-032: os dois eixos que não são o status.
	Visivel         bool
	Disponibilidade string
	PrevisaoTexto   string
	// Zero: ainda não informado (só em rascunho).
	DiasProducao   int32
	Ordem          int32
	Personalizacao Personalizacao
	Modelo3D       Modelo3D
	Opcoes         []OpcaoDoAdmin
	Materiais      []MaterialDaEdicao
	Paletas        []string
	Profissoes     []string
	Especificacoes []Especificacao
}

// KitQueUsa é um kit em que o produto aparece, para o aviso antes de inativar ou excluir.
type KitQueUsa struct {
	ID     uuid.UUID
	Titulo string
	Status string
}

// ProdutoDoAdmin é o produto como o editor lê: os dados, o estado e onde ele é usado.
type ProdutoDoAdmin struct {
	ID uuid.UUID
	DadosDoProduto
	Status       string
	PublicadoEm  *time.Time
	AtualizadoEm time.Time
	Kits         []KitQueUsa
	// RN-039: só sai de vez o produto que nunca foi vendido.
	PodeExcluir bool
}

// SlugTravado diz se o slug já não muda: a partir da primeira publicação o link pode estar
// compartilhado (RN-034).
func (p ProdutoDoAdmin) SlugTravado() bool { return p.PublicadoEm != nil }

// PrecoAPartirDe é o "a partir de" do produto no admin, com a mesma conta da vitrine (RN-054),
// sobre as opções ativas com preço. Sem opção ou sem material, é zero.
func (p ProdutoDoAdmin) PrecoAPartirDe() int64 {
	opcoes := make([]OpcaoDoProduto, 0, len(p.Opcoes))
	for _, o := range p.Opcoes {
		if o.Ativa && o.PrecoCentavos > 0 {
			opcoes = append(opcoes, OpcaoDoProduto{PrecoCentavos: o.PrecoCentavos})
		}
	}
	materiais := make([]MaterialDoProduto, 0, len(p.Materiais))
	for _, m := range p.Materiais {
		materiais = append(materiais, MaterialDoProduto{AcrescimoCentavos: m.AcrescimoCentavos})
	}
	return PrecoAPartirDe(opcoes, materiais)
}

// IDsDoProduto são as referências do produto já conferidas contra o cadastro e resolvidas em ids.
type IDsDoProduto struct {
	Categoria    uuid.UUID
	Acabamento   uuid.NullUUID
	PaletaPadrao uuid.NullUUID
	// Na ordem da edição.
	Paletas    []uuid.UUID
	Profissoes []uuid.UUID
	Materiais  map[string]uuid.UUID
}

// FiltroDoAdmin são os filtros da lista do admin. Vazio quer dizer "sem filtro".
type FiltroDoAdmin struct {
	Status          string
	Tipo            string
	Categoria       string
	Disponibilidade string
	// Nil: visíveis e ocultos.
	Visivel *bool
	// Já normalizada por NormalizarBusca. Procura no título e no slug.
	Busca string
	// Slug da profissão: só os produtos ligados a ela.
	Profissao string
}

// ---------- Limites ----------

const (
	maxPrecoCentavos   = 10_000_000 // R$ 100.000,00: acima disso é digitação errada.
	maxOpcoes          = 20
	maxMateriais       = 10
	maxPaletas         = 20
	maxEspecificacoes  = 20
	maxLinhasPrevia    = 8
	maxCaracteresLinha = 40
	maxMedidaMm        = 2_000
	maxPesoG           = 50_000
	maxFilamentoG      = 10_000
	maxImpressaoMin    = 10_000
)

var (
	padraoDeURL    = regexp.MustCompile(`^https://\S+$`)
	tiposDeProduto = []string{TipoPlaca, TipoChaveiro, TipoAcessorio}
	niveis         = []string{NivelEssencial, NivelPadrao, NivelPremium}
)

func exigirOpcional(campos map[string]string, campo, valor string, maximo int) {
	if utf8.RuneCountInString(valor) > maximo {
		campos[campo] = fmt.Sprintf("No máximo %d caracteres", maximo)
	}
}

// exigirMedida confere um número que pode faltar (zero) mas, informado, fica na faixa.
func exigirMedida(campos map[string]string, campo string, valor, maximo int32, unidade string) {
	if valor < 0 || valor > maximo {
		campos[campo] = fmt.Sprintf("De 1 a %d %s", maximo, unidade)
	}
}

// NormalizarProduto tira os espaços sobrando dos textos e desliga o que não vale: personalização
// desligada não é obrigatória, e quem não é acessório não tem ilustração (CHECKs da 000005).
func NormalizarProduto(d DadosDoProduto) DadosDoProduto {
	t := strings.TrimSpace
	d.Slug = strings.ToLower(t(d.Slug))
	d.Titulo, d.TipoRotulo, d.Descricao, d.Selo, d.PrevisaoTexto = t(d.Titulo), t(d.TipoRotulo), t(d.Descricao), t(d.Selo), t(d.PrevisaoTexto)
	d.Ilustracao, d.Acabamento, d.PaletaPadrao = t(d.Ilustracao), t(d.Acabamento), t(d.PaletaPadrao)
	d.Categoria, d.Subcategoria = t(d.Categoria), t(d.Subcategoria)
	linhas := make([]string, 0, len(d.LinhasPrevia))
	for _, l := range d.LinhasPrevia {
		linhas = append(linhas, t(l))
	}
	d.LinhasPrevia = linhas
	if d.Tipo != TipoAcessorio {
		d.Ilustracao = ""
	}
	if d.Disponibilidade == DisponibilidadeDisponivel {
		d.PrevisaoTexto = ""
	}

	p := &d.Personalizacao
	p.Rotulo, p.Exemplo, p.Modelo, p.Padrao = t(p.Rotulo), t(p.Exemplo), t(p.Modelo), t(p.Padrao)
	if !p.Ativa {
		p.Obrigatoria = false
	}
	d.Modelo3D = Modelo3D{Origem: t(d.Modelo3D.Origem), Licenca: t(d.Modelo3D.Licenca), URL: t(d.Modelo3D.URL)}

	for i := range d.Opcoes {
		o := &d.Opcoes[i]
		o.Nome, o.Descricao, o.MedidaTexto = t(o.Nome), t(o.Descricao), t(o.MedidaTexto)
		if o.Tipo == OpcaoTamanho {
			o.Nivel = ""
		}
	}
	for i := range d.Materiais {
		m := &d.Materiais[i]
		m.Material, m.Rotulo, m.Dica = t(m.Material), t(m.Rotulo), t(m.Dica)
	}
	for i := range d.Especificacoes {
		e := &d.Especificacoes[i]
		e.Rotulo, e.Valor = t(e.Rotulo), t(e.Valor)
	}
	return d
}

// ValidarProduto confere a forma de tudo o que o editor manda: tamanhos, faixas, enums e a
// coerência entre os campos. Vale em qualquer status, inclusive no rascunho. Que categoria,
// acabamento, paletas, profissões e materiais existam é conferido pelo serviço, contra o
// cadastro. O que falta para publicar é outra conta (PendenciasParaPublicar).
func ValidarProduto(d DadosDoProduto) error {
	campos := map[string]string{}
	exigirTexto(campos, "titulo", d.Titulo, 1, 120)
	exigirTexto(campos, "tipo_rotulo", d.TipoRotulo, 1, 60)
	if !SlugValido(d.Slug) || len(d.Slug) > tamanhoSlug {
		campos["slug"] = "Use só letras minúsculas sem acento, números e hífen"
	}
	if !slices.Contains(tiposDeProduto, d.Tipo) {
		campos["tipo"] = "Escolha placa, chaveiro ou acessório"
	}
	if d.Categoria == "" {
		campos["categoria"] = "Escolha a categoria"
	}
	exigirOpcional(campos, "descricao", d.Descricao, 2000)
	exigirOpcional(campos, "selo", d.Selo, 30)
	if d.Ilustracao != "" && !SlugValido(d.Ilustracao) {
		campos["ilustracao"] = "Ilustração desconhecida"
	}
	if len(d.LinhasPrevia) > maxLinhasPrevia {
		campos["linhas_previa"] = fmt.Sprintf("No máximo %d linhas", maxLinhasPrevia)
	}
	for i, l := range d.LinhasPrevia {
		exigirTexto(campos, fmt.Sprintf("linhas_previa[%d]", i), l, 1, maxCaracteresLinha)
	}

	// RN-032: em breve aparece com a previsão.
	switch d.Disponibilidade {
	case DisponibilidadeDisponivel:
	case DisponibilidadeEmBreve:
		exigirTexto(campos, "previsao_texto", d.PrevisaoTexto, 1, 40)
	default:
		campos["disponibilidade"] = "Escolha disponível ou em breve"
	}
	if d.DiasProducao != 0 {
		exigirFaixa(campos, "dias_producao", int64(d.DiasProducao), 1, 60, "De 1 a 60 dias")
	}
	exigirFaixa(campos, "ordem", int64(d.Ordem), 0, 10_000, "De 0 a 10.000")

	validarPersonalizacao(campos, d.Personalizacao)
	validarModelo3D(campos, d.Modelo3D)
	validarOpcoes(campos, d.Opcoes)
	validarMateriais(campos, d.Materiais)

	if len(d.Paletas) > maxPaletas {
		campos["paletas"] = fmt.Sprintf("No máximo %d paletas", maxPaletas)
	}
	if repetido(d.Paletas) {
		campos["paletas"] = "Paleta repetida"
	}
	switch {
	case len(d.Paletas) == 0 && d.PaletaPadrao != "":
		campos["paleta_padrao"] = "Marque a paleta padrão entre as oferecidas"
	case len(d.Paletas) > 0 && !slices.Contains(d.Paletas, d.PaletaPadrao):
		campos["paleta_padrao"] = "Escolha a padrão entre as paletas oferecidas"
	}
	if repetido(d.Profissoes) {
		campos["profissoes"] = "Profissão repetida"
	}
	if len(d.Especificacoes) > maxEspecificacoes {
		campos["especificacoes"] = fmt.Sprintf("No máximo %d linhas", maxEspecificacoes)
	}
	for i, e := range d.Especificacoes {
		exigirTexto(campos, fmt.Sprintf("especificacoes[%d].rotulo", i), e.Rotulo, 1, 40)
		exigirTexto(campos, fmt.Sprintf("especificacoes[%d].valor", i), e.Valor, 1, 300)
	}
	return resultado(campos)
}

func validarPersonalizacao(campos map[string]string, p Personalizacao) {
	exigirOpcional(campos, "personalizacao.exemplo", p.Exemplo, 60)
	exigirOpcional(campos, "personalizacao.modelo", p.Modelo, 80)
	if p.Modelo != "" && !strings.Contains(p.Modelo, "{texto}") {
		campos["personalizacao.modelo"] = "O molde precisa ter {texto} onde entra o que o cliente digitar"
	}
	if p.Padrao != "" {
		if _, err := regexp.Compile(p.Padrao); err != nil || utf8.RuneCountInString(p.Padrao) > 120 {
			campos["personalizacao.padrao"] = "Regra de caracteres inválida"
		}
	}
	if !p.Ativa {
		return
	}
	// CHECK da 000005: personalização ligada tem rótulo e limite.
	exigirTexto(campos, "personalizacao.rotulo", p.Rotulo, 1, 60)
	exigirFaixa(campos, "personalizacao.max_caracteres", int64(p.MaxCaracteres), 1, 60, "De 1 a 60 caracteres")
}

func validarModelo3D(campos map[string]string, m Modelo3D) {
	if m.Origem != "" && !slices.Contains(origensDoModelo3D, m.Origem) {
		campos["modelo_3d.origem"] = "Origem desconhecida"
	}
	exigirOpcional(campos, "modelo_3d.licenca", m.Licenca, 200)
	if m.URL != "" && (!padraoDeURL.MatchString(m.URL) || len(m.URL) > 500) {
		campos["modelo_3d.url"] = "Use um link que comece com https://"
	}
}

// validarOpcoes aplica RN-035: as opções ativas são todas do mesmo tipo; no nível, uma de cada
// (Essencial, Padrão, Premium), no máximo três; e só uma é a recomendada.
func validarOpcoes(campos map[string]string, opcoes []OpcaoDoAdmin) {
	if len(opcoes) > maxOpcoes {
		campos["opcoes"] = fmt.Sprintf("No máximo %d opções", maxOpcoes)
		return
	}
	tipoAtivo := ""
	niveisVistos := map[string]bool{}
	recomendadas := 0
	for i, o := range opcoes {
		c := func(campo string) string { return fmt.Sprintf("opcoes[%d].%s", i, campo) }
		exigirTexto(campos, c("nome"), o.Nome, 1, 60)
		exigirOpcional(campos, c("descricao"), o.Descricao, 300)
		exigirOpcional(campos, c("medida_texto"), o.MedidaTexto, 60)
		exigirFaixa(campos, c("preco_centavos"), o.PrecoCentavos, 0, maxPrecoCentavos, "De R$ 0,00 a R$ 100.000,00")
		for campo, valor := range map[string]int32{
			"largura_mm": o.LarguraMm, "altura_mm": o.AlturaMm, "profundidade_mm": o.ProfundidadeMm,
			"embalagem_largura_mm": o.EmbalagemLarguraMm, "embalagem_altura_mm": o.EmbalagemAlturaMm, "embalagem_profundidade_mm": o.EmbalagemProfundidadeMm,
		} {
			exigirMedida(campos, c(campo), valor, maxMedidaMm, "mm")
		}
		exigirMedida(campos, c("peso_g"), o.PesoG, maxPesoG, "g")
		exigirMedida(campos, c("peso_embalado_g"), o.PesoEmbaladoG, maxPesoG, "g")
		exigirMedida(campos, c("filamento_g"), o.FilamentoG, maxFilamentoG, "g")
		exigirMedida(campos, c("impressao_min"), o.ImpressaoMin, maxImpressaoMin, "min")
		if o.MaxCaracteres != 0 {
			exigirFaixa(campos, c("max_caracteres"), int64(o.MaxCaracteres), 1, 60, "De 1 a 60 caracteres")
		}

		switch o.Tipo {
		case OpcaoTamanho:
		case OpcaoNivel:
			if !slices.Contains(niveis, o.Nivel) {
				campos[c("nivel")] = "Escolha Essencial, Padrão ou Premium"
			} else if niveisVistos[o.Nivel] {
				campos[c("nivel")] = "Já existe uma opção deste nível"
			}
			niveisVistos[o.Nivel] = true
		default:
			campos[c("tipo")] = "Escolha tamanho ou nível"
		}
		if o.Ativa {
			if tipoAtivo != "" && o.Tipo != tipoAtivo {
				campos["opcoes"] = "As opções ativas precisam ser todas de tamanho ou todas de nível"
			}
			tipoAtivo = o.Tipo
		}
		if o.Recomendada {
			recomendadas++
		}
	}
	if recomendadas > 1 {
		campos["opcoes"] = "Só uma opção pode ser a recomendada"
	}
}

// validarMateriais aplica RN-037: cada material uma vez, com rótulo, dica e acréscimo, e um só
// padrão, que é o que vem selecionado na página.
func validarMateriais(campos map[string]string, materiais []MaterialDaEdicao) {
	if len(materiais) > maxMateriais {
		campos["materiais"] = fmt.Sprintf("No máximo %d materiais", maxMateriais)
		return
	}
	vistos := map[string]bool{}
	padroes := 0
	for i, m := range materiais {
		c := func(campo string) string { return fmt.Sprintf("materiais[%d].%s", i, campo) }
		if vistos[m.Material] {
			campos[c("material")] = "Material repetido"
		}
		vistos[m.Material] = true
		exigirTexto(campos, c("rotulo"), m.Rotulo, 1, 60)
		exigirTexto(campos, c("dica"), m.Dica, 1, 200)
		exigirFaixa(campos, c("acrescimo_centavos"), m.AcrescimoCentavos, 0, maxAcrescimoCentavos, "De R$ 0,00 a R$ 1.000,00")
		if m.Padrao {
			padroes++
		}
	}
	if len(materiais) > 0 && padroes != 1 {
		campos["materiais"] = "Marque um material como padrão"
	}
}

func repetido(lista []string) bool {
	vistos := make(map[string]bool, len(lista))
	for _, x := range lista {
		if vistos[x] {
			return true
		}
		vistos[x] = true
	}
	return false
}

// PendenciasParaPublicar é a conferência de RN-033: o que falta para o produto entrar na loja,
// com o caminho do campo e o que fazer. Vazio quer dizer que dá para publicar. Vale ao publicar e
// ao salvar um produto já publicado, para a edição não esvaziar o que está à venda.
//
// TODO(decisão): RN-033 só exige paleta "quando o produto tem cor escolhida pelo cliente", mas o
// cadastro não tem como marcar um produto sem escolha de cor, e a loja de hoje sempre mostra uma
// paleta. Até haver a decisão (PN-026), toda publicação exige pelo menos uma paleta.
func PendenciasParaPublicar(d DadosDoProduto) map[string]string {
	falta := map[string]string{}
	if d.Titulo == "" {
		falta["titulo"] = "Informe o título"
	}
	if d.Slug == "" {
		falta["slug"] = "Informe o endereço do produto"
	}
	if d.Categoria == "" {
		falta["categoria"] = "Escolha a categoria"
	}
	if d.Descricao == "" {
		falta["descricao"] = "Escreva a descrição"
	}
	// O prazo aparece na página do produto e no pedido.
	if d.DiasProducao == 0 {
		falta["dias_producao"] = "Informe os dias de produção"
	}

	comPreco := false
	for i, o := range d.Opcoes {
		if !o.Ativa {
			continue
		}
		c := func(campo string) string { return fmt.Sprintf("opcoes[%d].%s", i, campo) }
		// Opção ativa sem preço iria à loja por R$ 0,00.
		if o.PrecoCentavos == 0 {
			falta[c("preco_centavos")] = "Informe o preço"
		} else {
			comPreco = true
		}
		// Sem peso e medidas da embalagem não dá para cotar o frete (módulo 6).
		if o.PesoEmbaladoG == 0 {
			falta[c("peso_embalado_g")] = "Informe o peso da embalagem"
		}
		for campo, valor := range map[string]int32{
			"embalagem_largura_mm": o.EmbalagemLarguraMm, "embalagem_altura_mm": o.EmbalagemAlturaMm, "embalagem_profundidade_mm": o.EmbalagemProfundidadeMm,
		} {
			if valor == 0 {
				falta[c(campo)] = "Informe as medidas da embalagem"
			}
		}
	}
	if !comPreco {
		falta["opcoes"] = "Cadastre pelo menos uma opção ativa com preço"
	}
	if len(d.Materiais) == 0 {
		falta["materiais"] = "Ofereça pelo menos um material"
	}
	if len(d.Paletas) == 0 {
		falta["paletas"] = "Marque pelo menos uma paleta"
	}
	return falta
}

// ErroProdutoIncompleto é a publicação recusada por RN-033, com o que falta em cada campo.
type ErroProdutoIncompleto struct {
	Campos map[string]string
}

func (e *ErroProdutoIncompleto) Error() string { return "product incomplete" }

// SlugDaCopia é o slug do produto duplicado: o original com -copia, e -copia-2, -copia-3 se já
// houver. O tamanho fica dentro do limite do slug.
func SlugDaCopia(original string, usados []string) string {
	base := original
	if len(base) > tamanhoSlug-10 {
		base = strings.TrimRight(base[:tamanhoSlug-10], "-")
	}
	base += "-copia"
	slug := base
	for n := 2; slices.Contains(usados, slug); n++ {
		slug = fmt.Sprintf("%s-%d", base, n)
	}
	return slug
}

// SlugLivre devolve o slug com -2, -3... no fim, se o original já estiver em uso. Usado na
// criação de produto e de kit, em que o slug nasce do título e quem cadastra não escolheu um.
func SlugLivre(base string, usados []string) string {
	if len(base) > tamanhoSlug-4 {
		base = strings.TrimRight(base[:tamanhoSlug-4], "-")
	}
	slug := base
	for n := 2; slices.Contains(usados, slug); n++ {
		slug = fmt.Sprintf("%s-%d", base, n)
	}
	return slug
}

// TituloDaCopia acrescenta " (cópia)" ao título, cortando o original se passar do limite.
func TituloDaCopia(titulo string) string {
	const sufixo = " (cópia)"
	runas := []rune(titulo)
	if len(runas)+utf8.RuneCountInString(sufixo) > 120 {
		runas = runas[:120-utf8.RuneCountInString(sufixo)]
	}
	return strings.TrimSpace(string(runas)) + sufixo
}
