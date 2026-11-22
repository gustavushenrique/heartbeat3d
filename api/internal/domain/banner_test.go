package domain

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

func dia(s string) time.Time {
	d, _ := time.Parse(time.DateOnly, s)
	return d
}

// RN-171: o caminho é montado aqui, a partir do tipo e do slug; nada de URL digitada.
func TestCaminhoDoBotao(t *testing.T) {
	assert.Equal(t, "/catalogo", BotaoDoBanner{Destino: DestinoCatalogo}.Caminho())
	assert.Equal(t, "/produto/devops", BotaoDoBanner{Destino: DestinoProduto, Ref: "devops"}.Caminho())
	assert.Equal(t, "/kit/setup", BotaoDoBanner{Destino: DestinoKit, Ref: "setup"}.Caminho())
	assert.Equal(t, "/monte-sua-placa", BotaoDoBanner{Destino: DestinoMontador}.Caminho())
	assert.Empty(t, BotaoDoBanner{Destino: "URL", Ref: "https://exemplo.com"}.Caminho())
}

// RN-170 a RN-173: a situação de hoje, na ordem em que o admin precisa agir.
func TestSituacaoDoBanner(t *testing.T) {
	produto := uuid.New()
	v := VitrineDoBanner{Produtos: map[uuid.UUID]ProdutoResumo{produto: {ID: produto}}, PorSlug: map[string]uuid.UUID{}}
	hoje := dia("2026-11-27")
	base := Banner{Ativo: true, ValidoDe: dia("2026-11-27"), Botao: BotaoDoBanner{Destino: DestinoCatalogo}, ProdutoID: &produto}
	assert.Equal(t, BannerNoAr, SituacaoDoBanner(base, v, hoje))

	inativo := base
	inativo.Ativo = false
	assert.Equal(t, BannerInativo, SituacaoDoBanner(inativo, v, hoje))

	agendado := base
	agendado.ValidoDe = dia("2026-11-28")
	assert.Equal(t, BannerAgendado, SituacaoDoBanner(agendado, v, hoje))

	encerrado := base
	ontem := dia("2026-11-26")
	encerrado.ValidoDe, encerrado.ValidoAte = ontem, &ontem
	assert.Equal(t, BannerEncerrado, SituacaoDoBanner(encerrado, v, hoje))

	semProduto := base
	outro := uuid.New()
	semProduto.ProdutoID = &outro
	assert.Equal(t, BannerForaDaVitrine, SituacaoDoBanner(semProduto, v, hoje))

	cupomVencido := base
	cupomVencido.Cupom = &CupomDoBanner{Aplicacao: CupomPorCodigo, Ativo: true, ValidoDe: ontem, ValidoAte: &ontem}
	assert.Equal(t, BannerForaDaVitrine, SituacaoDoBanner(cupomVencido, v, hoje))
}

// Sem produto não há prévia; destino sem slug não guarda slug; segundo botão vazio some.
func TestNormalizarBanner(t *testing.T) {
	b := NormalizarBanner(Banner{
		Titulo: "  Black\r\nFriday ", Botao: BotaoDoBanner{Rotulo: " Ir ", Destino: DestinoCatalogo, Ref: "lixo"},
		Botao2: &BotaoDoBanner{}, LinhasPrevia: []string{"a", " "}, Legenda: "legenda",
	})
	assert.Equal(t, "Black\nFriday", b.Titulo)
	assert.Empty(t, b.Botao.Ref)
	assert.Nil(t, b.Botao2)
	assert.Nil(t, b.LinhasPrevia)
	assert.Empty(t, b.Legenda)
	assert.Equal(t, FundoClaro, b.Fundo)
}

func TestConferirBanner(t *testing.T) {
	ok := Banner{Titulo: "Black Friday", Fundo: FundoEscuro, Botao: BotaoDoBanner{Rotulo: "Ir", Destino: DestinoProduto, Ref: "devops"}, ValidoDe: dia("2026-11-27")}
	assert.NoError(t, ConferirBanner(ok))

	semRef := ok
	semRef.Botao.Ref = ""
	var erro *ErroDeValidacao
	assert.ErrorAs(t, ConferirBanner(semRef), &erro)
	assert.Contains(t, erro.Campos, "botao.ref")

	invertido := ok
	antes := dia("2026-11-01")
	invertido.ValidoAte = &antes
	assert.ErrorAs(t, ConferirBanner(invertido), &erro)
	assert.Contains(t, erro.Campos, "valido_ate")
}

// RN-172: os limites da imagem de fundo, cada recusa no campo do arquivo.
func TestConferirImagemDeBanner(t *testing.T) {
	assert.NoError(t, ConferirImagemDeBanner("image/webp", 1600, 600, 2<<20))
	casos := map[string]struct {
		tipo            string
		largura, altura int
		tamanho         int64
	}{
		"svg ou desconhecido": {"", 1920, 800, 1000},
		"gif":                 {"image/gif", 1920, 800, 1000},
		"estreita":            {"image/png", 1599, 800, 1000},
		"baixa":               {"image/jpeg", 1920, 599, 1000},
		"grande demais":       {"image/jpeg", 1920, 800, 2<<20 + 1},
		"lado gigante":        {"image/png", 8001, 800, 1000},
	}
	for nome, c := range casos {
		err := ConferirImagemDeBanner(c.tipo, c.largura, c.altura, c.tamanho)
		var validacao *ErroDeValidacao
		if assert.ErrorAs(t, err, &validacao, nome) {
			assert.Contains(t, validacao.Campos, "arquivo", nome)
		}
	}
}

// RN-172: o fundo IMAGEM exige a imagem, e trocar para uma cor solta a imagem.
func TestFundoImagem(t *testing.T) {
	imagem := uuid.New()
	base := Banner{Titulo: "Black Friday", Fundo: FundoImagem, Botao: BotaoDoBanner{Rotulo: "Ver", Destino: DestinoCatalogo}, ValidoDe: dia("2026-11-27")}

	var validacao *ErroDeValidacao
	assert.ErrorAs(t, ConferirBanner(NormalizarBanner(base)), &validacao)
	assert.Contains(t, validacao.Campos, "imagem_id")

	comImagem := base
	comImagem.ImagemID = &imagem
	assert.NoError(t, ConferirBanner(NormalizarBanner(comImagem)))

	deCor := comImagem
	deCor.Fundo = FundoMarinho
	assert.Nil(t, NormalizarBanner(deCor).ImagemID)
}
