package main

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
	"github.com/gustavushenrique/heartbeat3d/api/internal/repository/postgres"
	"github.com/gustavushenrique/heartbeat3d/api/internal/service/banners"
)

// arquivosEmMemoria faz o papel do armazenamento S3. O cliente de verdade tem os testes dele, contra
// um servidor S3 real, em internal/armazenamento.
type arquivosEmMemoria struct {
	mu       sync.Mutex
	arquivos map[string][]byte
}

func (a *arquivosEmMemoria) Salvar(_ context.Context, chave string, conteudo io.Reader, _ int64, _ string) error {
	dados, err := io.ReadAll(conteudo)
	if err != nil {
		return err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.arquivos[chave] = dados
	return nil
}

func (a *arquivosEmMemoria) Abrir(_ context.Context, chave string) (io.ReadCloser, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	dados, ok := a.arquivos[chave]
	if !ok {
		return nil, domain.ErrRegistroNaoEncontrado
	}
	return io.NopCloser(bytes.NewReader(dados)), nil
}

func (a *arquivosEmMemoria) Remover(_ context.Context, chave string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.arquivos, chave)
	return nil
}

func (a *arquivosEmMemoria) quantos() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return len(a.arquivos)
}

// imagemPNG gera uma imagem lisa nas dimensões pedidas: lisa, comprime para poucos kB.
func imagemPNG(t *testing.T, largura, altura int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, largura, altura))
	for x := 0; x < largura; x += 50 {
		img.Set(x, 0, color.RGBA{R: 31, G: 47, B: 87, A: 255})
	}
	var saida bytes.Buffer
	require.NoError(t, png.Encode(&saida, img))
	return saida.Bytes()
}

func imagemJPEG(t *testing.T, largura, altura int) []byte {
	t.Helper()
	var saida bytes.Buffer
	require.NoError(t, jpeg.Encode(&saida, image.NewRGBA(image.Rect(0, 0, largura, altura)), nil))
	return saida.Bytes()
}

type imagemEnviada struct {
	ID      string `json:"id"`
	Largura int    `json:"largura"`
	Altura  int    `json:"altura"`
}

type imagemRecebida struct {
	URL     string `json:"url"`
	Largura int    `json:"largura"`
	Altura  int    `json:"altura"`
}

// enviarImagem manda o arquivo como o editor manda: multipart, no campo "arquivo", com o token.
func (n *navegador) enviarImagem(nome string, conteudo []byte, tipoDeclarado string) resposta {
	n.loja.t.Helper()
	var corpo bytes.Buffer
	escritor := multipart.NewWriter(&corpo)
	cabecalho := make(map[string][]string)
	cabecalho["Content-Disposition"] = []string{`form-data; name="arquivo"; filename="` + nome + `"`}
	cabecalho["Content-Type"] = []string{tipoDeclarado}
	parte, err := escritor.CreatePart(cabecalho)
	require.NoError(n.loja.t, err)
	_, err = parte.Write(conteudo)
	require.NoError(n.loja.t, err)
	require.NoError(n.loja.t, escritor.Close())

	requisicao := n.requisicao(http.MethodPost, "/api/v1/admin/banners/imagens", &corpo, escritor.FormDataContentType())
	gravador, e := pedir(n.loja.t, n.loja.roteador, requisicao)
	return resposta{status: gravador.Code, cabecalho: gravador.Header(), envelope: e}
}

// baixar lê um arquivo da API: a resposta é o próprio arquivo, sem envelope.
func (n *navegador) baixar(caminho string) *httptest.ResponseRecorder {
	n.loja.t.Helper()
	requisicao := n.requisicao(http.MethodGet, caminho, nil, "")
	gravador := httptest.NewRecorder()
	n.loja.roteador.ServeHTTP(gravador, requisicao)
	return gravador
}

// RN-172: a imagem é conferida no conteúdo, e cada recusa volta no campo do arquivo.
func TestEnvioDaImagemDeBanner(t *testing.T) {
	_, admin := novoAdmin(t)

	r := admin.enviarImagem("black.png", imagemPNG(t, 1920, 800), "image/png")
	require.Equal(t, http.StatusCreated, r.status, string(r.Data))
	enviada := dado[imagemEnviada](t, r)
	assert.Equal(t, 1920, enviada.Largura)
	assert.Equal(t, 800, enviada.Altura)

	recusas := map[string]struct {
		nome, tipo string
		conteudo   []byte
	}{
		"pequena":                    {"pequena.jpg", "image/jpeg", imagemJPEG(t, 1200, 600)},
		"svg, que pode levar script": {"arte.svg", "image/svg+xml", []byte(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="800"><script>alert(1)</script></svg>`)},
		"html com nome de imagem":    {"foto.png", "image/png", []byte("<html><body>oi</body></html>")},
		"png com cabeçalho quebrado": {"quebrada.png", "image/png", append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte{0}, 64)...)},
	}
	for nome, c := range recusas {
		t.Run(nome, func(t *testing.T) {
			r := admin.enviarImagem(c.nome, c.conteudo, c.tipo)
			assert.Equal(t, http.StatusUnprocessableEntity, r.status)
			assert.Contains(t, r.campos(t), "arquivo")
		})
	}

	t.Run("acima de 2 MB é recusado antes de ler tudo", func(t *testing.T) {
		r := admin.enviarImagem("enorme.png", bytes.Repeat([]byte{1}, 3<<20), "image/png")
		assert.Equal(t, http.StatusRequestEntityTooLarge, r.status)
	})

	t.Run("cliente não envia imagem", func(t *testing.T) {
		l, _ := novaVitrine(t)
		cliente := l.cadastrar("Bruno Lima", "bruno@exemplo.com", senhaBoa)
		r := cliente.enviarImagem("black.png", imagemPNG(t, 1920, 800), "image/png")
		assert.Equal(t, http.StatusForbidden, r.status)
	})
}

// RN-172: o banner com imagem de fundo, com e sem produto, e a entrega só enquanto está no ar.
func TestBannerComImagemDeFundo(t *testing.T) {
	l, admin := novoAdmin(t)
	visitante := l.navegador()
	enviada := dado[imagemEnviada](t, admin.enviarImagem("black.png", imagemPNG(t, 1920, 800), "image/png"))

	t.Run("fundo de imagem sem imagem é recusado", func(t *testing.T) {
		r := admin.pedir(http.MethodPost, "/api/v1/admin/banners", banner("Sem imagem", func(b gin.H) { b["fundo"] = "IMAGEM" }))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
		assert.Contains(t, r.campos(t), "imagem_id")
	})

	so := admin.criarBanner(banner("Só a imagem", func(b gin.H) {
		b["fundo"] = "IMAGEM"
		b["imagem_id"] = enviada.ID
	}))
	admin.criarBanner(banner("Imagem e produto", func(b gin.H) {
		b["fundo"] = "IMAGEM"
		b["imagem_id"] = enviada.ID
		b["produto_id"] = idDoProduto(t, l, "devops")
	}))

	var noAr []struct {
		Titulo  string          `json:"titulo"`
		Fundo   string          `json:"fundo"`
		Imagem  *imagemRecebida `json:"imagem"`
		Produto *cardRecebido   `json:"produto"`
	}
	require.NoError(t, json.Unmarshal(visitante.pedir(http.MethodGet, "/api/v1/banners", nil).Data, &struct {
		Itens *[]struct {
			Titulo  string          `json:"titulo"`
			Fundo   string          `json:"fundo"`
			Imagem  *imagemRecebida `json:"imagem"`
			Produto *cardRecebido   `json:"produto"`
		} `json:"itens"`
	}{Itens: &noAr}))
	require.Len(t, noAr, 3)
	assert.Nil(t, noAr[0].Imagem, "o hero continua de cor")
	require.NotNil(t, noAr[1].Imagem)
	assert.Equal(t, "/api/v1/banners/imagens/"+enviada.ID, noAr[1].Imagem.URL)
	assert.Equal(t, 1920, noAr[1].Imagem.Largura)
	assert.Nil(t, noAr[1].Produto, "só a imagem")
	assert.NotNil(t, noAr[2].Produto, "imagem com o produto por cima")

	publica := visitante.baixar(noAr[1].Imagem.URL)
	require.Equal(t, http.StatusOK, publica.Code)
	assert.Equal(t, "image/png", publica.Header().Get("Content-Type"))
	assert.Equal(t, "nosniff", publica.Header().Get("X-Content-Type-Options"))
	assert.Contains(t, publica.Header().Get("Cache-Control"), "immutable")
	assert.Equal(t, imagemPNG(t, 1920, 800), publica.Body.Bytes())

	t.Run("fora do ar, só o admin vê", func(t *testing.T) {
		// Os dois banners usam a imagem: desativados os dois, ela sai do ar.
		for _, b := range itens[bannerDoAdminRecebido](t, admin.pedir(http.MethodGet, "/api/v1/admin/banners", nil)) {
			if b.Titulo == "Só a imagem" || b.Titulo == "Imagem e produto" {
				corpo := banner(b.Titulo, func(c gin.H) {
					c["fundo"] = "IMAGEM"
					c["imagem_id"] = enviada.ID
					c["ativo"] = false
				})
				require.Equal(t, http.StatusOK, admin.pedir(http.MethodPut, "/api/v1/admin/banners/"+b.ID, corpo).status)
			}
		}
		assert.Equal(t, http.StatusNotFound, visitante.baixar("/api/v1/banners/imagens/"+enviada.ID).Code)
		assert.Equal(t, http.StatusUnauthorized, visitante.baixar("/api/v1/admin/banners/imagens/"+enviada.ID).Code,
			"o visitante não lê pela rota do admin")
		doAdmin := admin.baixar("/api/v1/admin/banners/imagens/" + enviada.ID)
		assert.Equal(t, http.StatusOK, doAdmin.Code)
		assert.Contains(t, doAdmin.Header().Get("Cache-Control"), "private")
	})

	t.Run("imagem que não existe é recusada ao salvar", func(t *testing.T) {
		r := admin.pedir(http.MethodPut, "/api/v1/admin/banners/"+so.ID, banner("Só a imagem", func(b gin.H) {
			b["fundo"] = "IMAGEM"
			b["imagem_id"] = domain.NovoID().String()
		}))
		assert.Equal(t, http.StatusUnprocessableEntity, r.status)
		assert.Contains(t, r.campos(t), "imagem_id")
	})
}

// RN-172: a imagem enviada e nunca salva, ou trocada, sai depois de um dia; a que está em uso fica.
func TestFaxinaDasImagensOrfas(t *testing.T) {
	l, admin := novoAdmin(t)
	banco.Limpar(t, "imagem_de_banner")
	emUso := dado[imagemEnviada](t, admin.enviarImagem("uso.png", imagemPNG(t, 1920, 800), "image/png"))
	dado[imagemEnviada](t, admin.enviarImagem("orfa.png", imagemPNG(t, 1600, 600), "image/png"))
	admin.criarBanner(banner("Com imagem", func(b gin.H) {
		b["fundo"] = "IMAGEM"
		b["imagem_id"] = emUso.ID
	}))
	require.Equal(t, 2, l.arquivos.quantos())

	faxina := banners.NewFaxina(postgres.NewBannersRepo(banco.App), l.arquivos)

	// Antes de um dia, nada sai: o admin pode estar com o editor aberto.
	require.NoError(t, faxina.LimparImagensOrfas(context.Background()))
	assert.Equal(t, 2, l.arquivos.quantos())

	amanha := func() time.Time { return time.Now().Add(25 * time.Hour) }
	require.NoError(t, faxina.ComRelogio(amanha).LimparImagensOrfas(context.Background()))
	assert.Equal(t, 1, l.arquivos.quantos(), "só a órfã sai")
	var restantes int
	require.NoError(t, banco.Dono.QueryRow(context.Background(), "SELECT count(*) FROM imagem_de_banner").Scan(&restantes))
	assert.Equal(t, 1, restantes)
}
