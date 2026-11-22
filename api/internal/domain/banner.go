package domain

import (
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Banners da home (entrega 7.3, RN-170 a RN-175, docs/features/banners.md).

// MaxBannersAtivos é o teto de banners ativos ao mesmo tempo (RN-170, decidido em 21/11/2026).
const MaxBannersAtivos = 6

// MaxLinhasDoBanner é o teto de linhas próprias na prévia do produto.
const MaxLinhasDoBanner = 6

// Fundos do banner: só os tokens da marca.
const (
	FundoClaro   = "CLARO"
	FundoMarinho = "MARINHO"
	FundoVerde   = "VERDE"
	FundoEscuro  = "ESCURO"
	// FundoImagem cobre o slide com a imagem enviada no admin (RN-172).
	FundoImagem = "IMAGEM"
)

// Limites da imagem de fundo (RN-172, decididos em 21/11/2026). A largura mínima cobre a home em
// tela larga sem a imagem esticar; a altura, o slide mais baixo.
const (
	MaxBytesDaImagemDeBanner   = 2 << 20
	MinLarguraDaImagemDeBanner = 1600
	MinAlturaDaImagemDeBanner  = 600
	// Teto das dimensões: acima disso o arquivo é pesado demais para o navegador abrir, mesmo
	// cabendo nos 2 MB (imagem lisa comprime muito).
	MaxLadoDaImagemDeBanner = 8000
)

// Tipos aceitos na imagem de fundo, conferidos no conteúdo do arquivo. SVG fica de fora: é um
// documento que pode levar script, e a API o entregaria como se fosse dela.
var TiposDaImagemDeBanner = map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

// Destinos do botão (RN-171): páginas da própria loja, nunca URL.
const (
	DestinoCatalogo  = "CATALOGO"
	DestinoCategoria = "CATEGORIA"
	DestinoProduto   = "PRODUTO"
	DestinoKits      = "KITS"
	DestinoKit       = "KIT"
	DestinoMontador  = "MONTADOR"
)

// Situação do banner no admin: o que a home faz com ele hoje.
const (
	BannerNoAr          = "NO_AR"
	BannerAgendado      = "AGENDADO"
	BannerEncerrado     = "ENCERRADO"
	BannerInativo       = "INATIVO"
	BannerForaDaVitrine = "FORA_DA_VITRINE"
)

var (
	ErrBannerNaoEncontrado = errors.New("banner not found")
	ErrLimiteDeBanners     = errors.New("too many active banners")
	// RN-172: imagem inexistente, ou de banner fora do ar na rota pública.
	ErrImagemNaoEncontrada = errors.New("banner image not found")
)

// ImagemDoBanner é a imagem de fundo como o banco guarda: o arquivo fica no armazenamento, na chave.
type ImagemDoBanner struct {
	ID           uuid.UUID
	Chave        string
	Tipo         string
	Largura      int
	Altura       int
	TamanhoBytes int64
}

// ConferirImagemDeBanner aplica os limites da RN-172 ao que o servidor leu do arquivo. O tipo chega
// vazio quando o conteúdo não é de nenhum formato aceito.
func ConferirImagemDeBanner(tipo string, largura, altura int, tamanho int64) error {
	mensagem := ""
	switch {
	case tamanho > MaxBytesDaImagemDeBanner:
		mensagem = "A imagem passa de 2 MB. Exporte com mais compressão ou em WebP"
	case TiposDaImagemDeBanner[tipo] == "":
		mensagem = "Envie uma imagem JPEG, PNG ou WebP"
	case largura < MinLarguraDaImagemDeBanner || altura < MinAlturaDaImagemDeBanner:
		mensagem = "A imagem precisa ter pelo menos 1600×600 pixels"
	case largura > MaxLadoDaImagemDeBanner || altura > MaxLadoDaImagemDeBanner:
		mensagem = "A imagem passa de 8000 pixels de lado. Reduza antes de enviar"
	}
	if mensagem != "" {
		return &ErroDeValidacao{Campos: map[string]string{"arquivo": mensagem}}
	}
	return nil
}

// BotaoDoBanner é um botão com destino interno (RN-171). Ref é o slug, quando o destino pede.
type BotaoDoBanner struct {
	Rotulo  string
	Destino string
	Ref     string
}

// PedeRef diz se o destino aponta para um item da vitrine, identificado pelo slug.
func PedeRef(destino string) bool {
	return destino == DestinoCategoria || destino == DestinoProduto || destino == DestinoKit
}

// Caminho é a página da loja para onde o botão leva. Só caminhos montados aqui saem na API: o
// banner nunca carrega URL digitada (RN-171).
func (b BotaoDoBanner) Caminho() string {
	switch b.Destino {
	case DestinoCatalogo:
		return "/catalogo"
	case DestinoCategoria:
		return "/categoria/" + b.Ref
	case DestinoProduto:
		return "/produto/" + b.Ref
	case DestinoKits:
		return "/kits"
	case DestinoKit:
		return "/kit/" + b.Ref
	case DestinoMontador:
		return "/monte-sua-placa"
	}
	return ""
}

// CupomDoBanner é o cupom anunciado, como está no cadastro dele (RN-173).
type CupomDoBanner struct {
	Codigo                 string
	Tipo                   string
	PercentualCentesimos   int64
	ValorCentavos          int64
	DescontoMaximoCentavos int64
	Aplicacao              string
	Ativo                  bool
	Excluido               bool
	ValidoDe               time.Time
	ValidoAte              *time.Time
}

// Vale diz se o cupom pode ser anunciado hoje: por código, ativo e dentro da validade.
func (c CupomDoBanner) Vale(hoje time.Time) bool {
	return c.Aplicacao == CupomPorCodigo && c.Ativo && !c.Excluido && !c.ValidoDe.After(hoje) &&
		(c.ValidoAte == nil || !c.ValidoAte.Before(hoje))
}

// Banner é o cadastro de um slide do carrossel.
type Banner struct {
	ID           uuid.UUID
	Titulo       string
	Chamada      string
	Texto        string
	Fundo        string
	Botao        BotaoDoBanner
	Botao2       *BotaoDoBanner
	ProdutoID    *uuid.UUID
	LinhasPrevia []string
	Legenda      string
	CupomID      *uuid.UUID
	// ImagemID é a imagem de fundo, presente só no fundo IMAGEM (RN-172).
	ImagemID  *uuid.UUID
	ValidoDe  time.Time
	ValidoAte *time.Time
	Ativo     bool
	Ordem     int
	// Cupom vem preenchido na leitura, quando o banner anuncia um.
	Cupom *CupomDoBanner
	// Imagem vem preenchida na leitura, com as dimensões, quando o banner tem uma.
	Imagem *ImagemDoBanner
}

// NoPeriodo diz se hoje está dentro do período do banner (RN-170).
func (b Banner) NoPeriodo(hoje time.Time) bool {
	return !b.ValidoDe.After(hoje) && (b.ValidoAte == nil || !b.ValidoAte.Before(hoje))
}

// Botoes devolve os botões do banner, o principal primeiro.
func (b Banner) Botoes() []BotaoDoBanner {
	if b.Botao2 == nil {
		return []BotaoDoBanner{b.Botao}
	}
	return []BotaoDoBanner{b.Botao, *b.Botao2}
}

// VitrineDoBanner é o que está à venda hoje, para conferir o produto e os destinos do banner.
// O serviço monta a partir do catálogo, que já aplica as regras de vitrine (RN-031, RN-051).
type VitrineDoBanner struct {
	Produtos   map[uuid.UUID]ProdutoResumo
	PorSlug    map[string]uuid.UUID
	Categorias map[string]bool
	Kits       map[string]bool
}

// DestinoNaVitrine diz se o botão leva a uma página que existe hoje.
func (v VitrineDoBanner) DestinoNaVitrine(b BotaoDoBanner) bool {
	switch b.Destino {
	case DestinoCategoria:
		return v.Categorias[b.Ref]
	case DestinoProduto:
		_, existe := v.PorSlug[b.Ref]
		return existe
	case DestinoKit:
		return v.Kits[b.Ref]
	}
	return b.Caminho() != ""
}

// NaVitrine diz se tudo de que o banner depende ainda está à venda: os destinos dos botões e o
// produto do visual (RN-171, RN-172).
func (v VitrineDoBanner) NaVitrine(b Banner) bool {
	for _, botao := range b.Botoes() {
		if !v.DestinoNaVitrine(botao) {
			return false
		}
	}
	if b.ProdutoID != nil {
		if _, existe := v.Produtos[*b.ProdutoID]; !existe {
			return false
		}
	}
	return true
}

// SituacaoDoBanner diz o que a home faz com o banner hoje. Fora da vitrine vem antes do período:
// é o que o admin precisa consertar.
func SituacaoDoBanner(b Banner, v VitrineDoBanner, hoje time.Time) string {
	switch {
	case !b.Ativo:
		return BannerInativo
	case b.ValidoDe.After(hoje):
		return BannerAgendado
	case b.ValidoAte != nil && b.ValidoAte.Before(hoje):
		return BannerEncerrado
	case !v.NaVitrine(b) || (b.Cupom != nil && !b.Cupom.Vale(hoje)):
		return BannerForaDaVitrine
	}
	return BannerNoAr
}

// NormalizarBanner deixa o cadastro como ele é gravado: textos sem espaço sobrando, linhas
// vazias fora, e o que não se aplica zerado (sem produto não há prévia; destino sem slug não
// guarda slug).
func NormalizarBanner(b Banner) Banner {
	b.Titulo = strings.TrimSpace(strings.ReplaceAll(b.Titulo, "\r\n", "\n"))
	b.Chamada, b.Texto, b.Legenda = strings.TrimSpace(b.Chamada), strings.TrimSpace(b.Texto), strings.TrimSpace(b.Legenda)
	b.Botao = normalizarBotao(b.Botao)
	if b.Botao2 != nil {
		botao := normalizarBotao(*b.Botao2)
		b.Botao2 = &botao
		if botao.Rotulo == "" && botao.Destino == "" {
			b.Botao2 = nil
		}
	}
	linhas := make([]string, 0, len(b.LinhasPrevia))
	for _, l := range b.LinhasPrevia {
		if l = strings.TrimSpace(l); l != "" {
			linhas = append(linhas, l)
		}
	}
	b.LinhasPrevia = linhas
	if b.ProdutoID == nil {
		b.LinhasPrevia, b.Legenda = nil, ""
	}
	if b.Fundo == "" {
		b.Fundo = FundoClaro
	}
	// A imagem só vale no fundo dela: trocar o fundo para uma cor solta a imagem, e a faxina apaga.
	if b.Fundo != FundoImagem {
		b.ImagemID = nil
	}
	return b
}

func normalizarBotao(b BotaoDoBanner) BotaoDoBanner {
	b.Rotulo, b.Ref = strings.TrimSpace(b.Rotulo), strings.TrimSpace(b.Ref)
	if !PedeRef(b.Destino) {
		b.Ref = ""
	}
	return b
}

func tamanhoEntre(s string, min, max int) bool {
	n := utf8.RuneCountInString(s)
	return n >= min && n <= max
}

// ConferirBanner valida o cadastro em si (tamanhos, destinos, datas). O que depende do banco
// (destino na vitrine, cupom por código, limite de ativos) o serviço confere.
func ConferirBanner(b Banner) error {
	campos := map[string]string{}
	if !tamanhoEntre(b.Titulo, 1, 80) {
		campos["titulo"] = "Escreva o título, com até 80 caracteres"
	}
	if b.Chamada != "" && !tamanhoEntre(b.Chamada, 1, 60) {
		campos["chamada"] = "Até 60 caracteres"
	}
	if b.Texto != "" && !tamanhoEntre(b.Texto, 1, 240) {
		campos["texto"] = "Até 240 caracteres"
	}
	if b.Legenda != "" && !tamanhoEntre(b.Legenda, 1, 120) {
		campos["legenda"] = "Até 120 caracteres"
	}
	switch b.Fundo {
	case FundoClaro, FundoMarinho, FundoVerde, FundoEscuro:
	case FundoImagem:
		if b.ImagemID == nil {
			campos["imagem_id"] = "Envie a imagem de fundo"
		}
	default:
		campos["fundo"] = "Fundo inválido"
	}
	conferirBotao("botao", b.Botao, campos)
	if b.Botao2 != nil {
		conferirBotao("botao2", *b.Botao2, campos)
	}
	if len(b.LinhasPrevia) > MaxLinhasDoBanner {
		campos["linhas_previa"] = "No máximo 6 linhas"
	}
	for _, l := range b.LinhasPrevia {
		if utf8.RuneCountInString(l) > 60 {
			campos["linhas_previa"] = "Cada linha com até 60 caracteres"
		}
	}
	if b.ValidoAte != nil && b.ValidoAte.Before(b.ValidoDe) {
		campos["valido_ate"] = "O fim não pode ser antes do começo"
	}
	if len(campos) > 0 {
		return &ErroDeValidacao{Campos: campos}
	}
	return nil
}

func conferirBotao(campo string, b BotaoDoBanner, campos map[string]string) {
	if !tamanhoEntre(b.Rotulo, 1, 30) {
		campos[campo+".rotulo"] = "Escreva o texto do botão, com até 30 caracteres"
	}
	if (BotaoDoBanner{Destino: b.Destino, Ref: "x"}).Caminho() == "" {
		campos[campo+".destino"] = "Escolha para onde o botão leva"
		return
	}
	if PedeRef(b.Destino) && b.Ref == "" {
		campos[campo+".ref"] = "Escolha a página de destino"
	}
}

// MapaDoBanner são os campos do banner com os nomes públicos, para a trilha de auditoria (RN-141).
func MapaDoBanner(b Banner) map[string]any {
	ate, produto, cupom, botao2, imagem := "", "", "", "", ""
	if b.ImagemID != nil {
		imagem = b.ImagemID.String()
	}
	if b.ValidoAte != nil {
		ate = b.ValidoAte.Format(time.DateOnly)
	}
	if b.ProdutoID != nil {
		produto = b.ProdutoID.String()
	}
	if b.CupomID != nil {
		cupom = b.CupomID.String()
	}
	if b.Botao2 != nil {
		botao2 = b.Botao2.Rotulo + " → " + b.Botao2.Caminho()
	}
	return map[string]any{
		"titulo": b.Titulo, "chamada": b.Chamada, "texto": b.Texto, "fundo": b.Fundo, "imagem_id": imagem,
		"botao": b.Botao.Rotulo + " → " + b.Botao.Caminho(), "botao2": botao2,
		"produto_id": produto, "linhas_previa": strings.Join(b.LinhasPrevia, " | "), "legenda": b.Legenda,
		"cupom_id": cupom, "valido_de": b.ValidoDe.Format(time.DateOnly), "valido_ate": ate, "ativo": b.Ativo,
	}
}
