package main

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/gustavushenrique/heartbeat3d/api/db/seed"
	"github.com/gustavushenrique/heartbeat3d/api/internal/domain"
)

// cotadorFalso faz o papel do Melhor Envio: devolve PAC e SEDEX com valores fixos e guarda o
// que recebeu, para o teste conferir os pacotes que a loja mandou.
type cotadorFalso struct {
	mu       sync.Mutex
	erro     error
	sem      bool
	origem   string
	cep      string
	recebido []domain.Pacote
}

func (c *cotadorFalso) Cotar(_ context.Context, origem, cep string, pacotes []domain.Pacote) ([]domain.OpcaoDeFrete, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.origem, c.cep, c.recebido = origem, cep, pacotes
	if c.erro != nil {
		return nil, c.erro
	}
	if c.sem {
		return nil, nil
	}
	tres, oito := int32(3), int32(8)
	// Fora de ordem de propósito: quem ordena é a loja.
	return []domain.OpcaoDeFrete{
		{ID: "me-2", Transportadora: "Correios", Nome: "SEDEX", PrazoDias: &tres, ValorCentavos: 3890},
		{ID: "me-1", Transportadora: "Correios", Nome: "PAC", PrazoDias: &oito, ValorCentavos: 2290},
	}, nil
}

type problemaRecebido struct {
	Codigo   string            `json:"codigo"`
	Mensagem string            `json:"mensagem"`
	Campos   map[string]string `json:"campos"`
}

type carrinhoRecebido struct {
	Itens []struct {
		Indice                int               `json:"indice"`
		Tipo                  string            `json:"tipo"`
		Titulo                string            `json:"titulo"`
		Descricao             string            `json:"descricao"`
		Quantidade            int               `json:"quantidade"`
		PrecoUnitarioCentavos int64             `json:"preco_unitario_centavos"`
		TotalCentavos         int64             `json:"total_centavos"`
		DiasProducao          int               `json:"dias_producao"`
		Disponivel            bool              `json:"disponivel"`
		Problema              *problemaRecebido `json:"problema"`
	} `json:"itens"`
	SubtotalCentavos      int64   `json:"subtotal_centavos"`
	DescontoCentavos      int64   `json:"desconto_centavos"`
	CupomAplicado         *string `json:"cupom_aplicado"`
	EmbrulhoCentavos      int64   `json:"embrulho_centavos"`
	TotalEstimadoCentavos int64   `json:"total_estimado_centavos"`
	DiasProducao          int     `json:"dias_producao"`
	Avisos                []struct {
		Codigo string   `json:"codigo"`
		Campos []string `json:"campos"`
	} `json:"avisos"`
}

type cotacaoRecebida struct {
	CotacaoID                    string    `json:"cotacao_id"`
	CEP                          string    `json:"cep"`
	ExpiraEm                     time.Time `json:"expira_em"`
	SubtotalCentavos             int64     `json:"subtotal_centavos"`
	FreteGratisAPartirDeCentavos int64     `json:"frete_gratis_a_partir_de_centavos"`
	Opcoes                       []struct {
		ID                    string `json:"id"`
		Servico               string `json:"servico"`
		Nome                  string `json:"nome"`
		PrazoDias             *int   `json:"prazo_dias"`
		ValorCentavos         int64  `json:"valor_centavos"`
		ValorOriginalCentavos int64  `json:"valor_original_centavos"`
		Gratis                bool   `json:"gratis"`
	} `json:"opcoes"`
}

// produtoDaLoja lê da vitrine o id das opções, para o teste montar o carrinho como o front.
type produtoDaLoja struct {
	Opcoes []struct {
		ID            string `json:"id"`
		Nome          string `json:"nome"`
		PrecoCentavos int64  `json:"preco_centavos"`
	} `json:"opcoes"`
}

func (n *navegador) opcao(slug string, indice int) (string, int64) {
	n.loja.t.Helper()
	p := dado[produtoDaLoja](n.loja.t, n.pedir(http.MethodGet, "/api/v1/produtos/"+slug, nil))
	return p.Opcoes[indice].ID, p.Opcoes[indice].PrecoCentavos
}

func (n *navegador) kit(slug string) (string, int64) {
	n.loja.t.Helper()
	k := dado[struct {
		ID            string `json:"id"`
		PrecoCentavos int64  `json:"preco_centavos"`
	}](n.loja.t, n.pedir(http.MethodGet, "/api/v1/kits/"+slug, nil))
	return k.ID, k.PrecoCentavos
}

func calcular(itens ...gin.H) gin.H { return gin.H{"itens": itens} }

// RN-070 e RN-046: o preço de cada item sai do catálogo do banco, nunca do que o cliente manda.
func TestCarrinhoCalculadoPeloServidor(t *testing.T) {
	_, n := novaVitrine(t)
	opcao, precoOpcao := n.opcao("http-200-ok", 0)
	kit, precoKit := n.kit("setup-do-dev-junior")

	type montadorRecebido struct {
		PrecoBaseCentavos int64 `json:"preco_base_centavos"`
		Formatos          []struct {
			Slug              string `json:"slug"`
			AcrescimoCentavos int64  `json:"acrescimo_centavos"`
		} `json:"formatos"`
		Acabamentos []struct {
			Slug              string `json:"slug"`
			AcrescimoCentavos int64  `json:"acrescimo_centavos"`
		} `json:"acabamentos"`
		Materiais []struct {
			Slug              string `json:"slug"`
			AcrescimoCentavos int64  `json:"acrescimo_centavos"`
		} `json:"materiais"`
		Padroes struct {
			Formato     string `json:"formato"`
			Acabamento  string `json:"acabamento"`
			Material    string `json:"material"`
			CorBase     string `json:"cor_base"`
			CorTexto    string `json:"cor_texto"`
			CorDestaque string `json:"cor_destaque"`
			Frase       string `json:"frase"`
		} `json:"padroes"`
	}
	m := dado[montadorRecebido](t, n.pedir(http.MethodGet, "/api/v1/montador", nil))
	acrescimo := func(slug string, lista []struct {
		Slug              string `json:"slug"`
		AcrescimoCentavos int64  `json:"acrescimo_centavos"`
	}) int64 {
		for _, x := range lista {
			if x.Slug == slug {
				return x.AcrescimoCentavos
			}
		}
		t.Fatalf("%s não está no montador", slug)
		return 0
	}
	p := m.Padroes
	precoPlaca := m.PrecoBaseCentavos + acrescimo(p.Formato, m.Formatos) + acrescimo(p.Acabamento, m.Acabamentos) + acrescimo(p.Material, m.Materiais)
	placa := gin.H{"formato": p.Formato, "material": p.Material, "acabamento": p.Acabamento,
		"cor_base": p.CorBase, "cor_texto": p.CorTexto, "cor_destaque": p.CorDestaque, "frase": p.Frase}

	corpo := calcular(
		// O preço mandado pelo cliente não tem onde entrar: é ignorado.
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": opcao, "material": "petg", "paleta": "deep", "quantidade": 2, "preco_centavos": 1},
		gin.H{"tipo": "KIT", "kit_id": kit, "paleta": "deep", "quantidade": 1},
		gin.H{"tipo": "PLACA_MONTADA", "placa": placa, "quantidade": 1},
	)
	corpo["embrulho"] = true
	corpo["cupom"] = "BEMVINDO"
	r := n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", corpo)
	require.Equal(t, http.StatusOK, r.status, r.Message)
	assert.Equal(t, "no-store", r.cabecalho.Get("Cache-Control"))
	c := dado[carrinhoRecebido](t, r)

	require.Len(t, c.Itens, 3)
	// PETG soma R$ 10,00 à opção, como no seed.
	assert.Equal(t, precoOpcao+1000, c.Itens[0].PrecoUnitarioCentavos)
	assert.Equal(t, 2*(precoOpcao+1000), c.Itens[0].TotalCentavos)
	assert.Equal(t, precoKit, c.Itens[1].PrecoUnitarioCentavos)
	assert.Equal(t, precoPlaca, c.Itens[2].PrecoUnitarioCentavos, "RN-046: base mais os acréscimos")
	for _, i := range c.Itens {
		assert.True(t, i.Disponivel, i.Titulo)
		assert.Nil(t, i.Problema)
	}
	subtotal := 2*(precoOpcao+1000) + precoKit + precoPlaca
	assert.Equal(t, subtotal, c.SubtotalCentavos)
	assert.Equal(t, int64(500), c.EmbrulhoCentavos, "RN-074, valor provisório (PN-050)")
	assert.Equal(t, int64(0), c.DescontoCentavos)
	assert.Nil(t, c.CupomAplicado, "o cupom entra no módulo 7")
	assert.Equal(t, subtotal+500, c.TotalEstimadoCentavos)
	assert.Equal(t, 5, c.DiasProducao)
}

// RN-071: o item que o pedido recusaria volta marcado, fora do subtotal, e o resto do carrinho
// continua calculado.
func TestCarrinhoMarcaOItemQueNaoPodeSerVendido(t *testing.T) {
	l, n := novaVitrine(t)
	porta, preco := n.opcao("http-200-ok", 0)
	inativo, _ := n.opcao("cafe-loop", 0)
	emBreve, _ := n.opcao("devops", 0)
	chaveiro, _ := n.opcao("chaveiro-com-nome", 0)
	l.alterar(`UPDATE produto SET status = 'INATIVO' WHERE slug = 'cafe-loop'`)
	l.alterar(`UPDATE produto SET disponibilidade = 'EM_BREVE', previsao_texto = 'dezembro' WHERE slug = 'devops'`)

	r := n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", calcular(
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1},
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": inativo, "material": "pla", "paleta": "deep", "quantidade": 1},
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": emBreve, "material": "pla", "paleta": "deep", "quantidade": 1},
		// Build Passing não é oferecida em placa de porta (RN-038).
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "build", "quantidade": 1},
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1,
			"texto_personalizado": "Location: /um-texto-longo-demais-para-a-placa"},
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": chaveiro, "material": "pla", "paleta": "deep", "quantidade": 1,
			"texto_personalizado": "ana 🚀"},
		gin.H{"tipo": "PRODUTO", "produto_opcao_id": "019a0000-0000-7000-8000-000000000000", "material": "pla", "paleta": "deep", "quantidade": 1},
	))
	c := dado[carrinhoRecebido](t, r)
	require.Len(t, c.Itens, 7)

	assert.True(t, c.Itens[0].Disponivel)
	esperados := []struct {
		codigo, campo string
	}{
		{"ERR_ITEM_INDISPONIVEL", ""},
		{"ERR_ITEM_INDISPONIVEL", ""},
		{"ERR_ITEM_INDISPONIVEL", "paleta"},
		{"ERR_TEXTO_INVALIDO", "texto_personalizado"},
		{"ERR_TEXTO_INVALIDO", "texto_personalizado"},
		{"ERR_ITEM_INDISPONIVEL", ""},
	}
	for i, e := range esperados {
		item := c.Itens[i+1]
		assert.Falsef(t, item.Disponivel, "item %d", i+1)
		require.NotNilf(t, item.Problema, "item %d", i+1)
		assert.Equalf(t, e.codigo, item.Problema.Codigo, "item %d", i+1)
		if e.campo != "" {
			assert.Containsf(t, item.Problema.Campos, e.campo, "item %d", i+1)
		}
		assert.Equalf(t, i+1, item.Indice, "o índice aponta o item do corpo")
	}
	assert.Equal(t, preco, c.SubtotalCentavos, "só o item disponível entra no subtotal")
}

// RN-042 a RN-045: a placa montada é conferida no servidor, e o contraste baixo só avisa.
func TestPlacaMontadaConferidaNoServidor(t *testing.T) {
	_, n := novaVitrine(t)
	type cor struct {
		Slug       string   `json:"slug"`
		Hex        string   `json:"hex"`
		Disponivel bool     `json:"disponivel"`
		Materiais  []string `json:"materiais"`
	}
	cores := itens[cor](t, n.pedir(http.MethodGet, "/api/v1/cores", nil))
	var noPLA []cor
	for _, c := range cores {
		if c.Disponivel && contem(c.Materiais, "pla") {
			noPLA = append(noPLA, c)
		}
	}
	require.GreaterOrEqual(t, len(noPLA), 2)
	// O par de cores mais parecido do PLA, para provocar o aviso de contraste.
	a, b, menor := noPLA[0], noPLA[1], 100.0
	for i := range noPLA {
		for j := i + 1; j < len(noPLA); j++ {
			if c, ok := domain.Contraste(noPLA[i].Hex, noPLA[j].Hex); ok && c < menor {
				a, b, menor = noPLA[i], noPLA[j], c
			}
		}
	}

	placa := func(mudar func(gin.H)) gin.H {
		p := gin.H{"formato": "retangular", "material": "pla", "acabamento": "lisa",
			"cor_base": a.Slug, "cor_texto": b.Slug, "cor_destaque": b.Slug, "linhas": []string{"Ana", "  dev  "}}
		if mudar != nil {
			mudar(p)
		}
		return gin.H{"tipo": "PLACA_MONTADA", "placa": p, "quantidade": 1}
	}
	r := n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", calcular(
		placa(nil),
		placa(func(p gin.H) { p["cor_texto"] = a.Slug }),
		placa(func(p gin.H) { p["linhas"] = []string{"uma linha longa demais"} }),
		placa(func(p gin.H) { p["linhas"] = []string{"um", "dois", "tres"} }),
		placa(func(p gin.H) { p["formato"] = "estrela" }),
		placa(func(p gin.H) { delete(p, "linhas"); p["frase"] = "nao-existe" }),
	))
	c := dado[carrinhoRecebido](t, r)
	require.Len(t, c.Itens, 6)
	assert.True(t, c.Itens[0].Disponivel, "%+v", c.Itens[0].Problema)
	for i, codigo := range []string{"ERR_PLACA_INVALIDA", "ERR_TEXTO_INVALIDO", "ERR_TEXTO_INVALIDO", "ERR_PLACA_INVALIDA", "ERR_PLACA_INVALIDA"} {
		require.NotNilf(t, c.Itens[i+1].Problema, "item %d", i+1)
		assert.Equalf(t, codigo, c.Itens[i+1].Problema.Codigo, "item %d", i+1)
	}
	if menor < 4.5 {
		require.NotEmpty(t, c.Avisos)
		assert.Equal(t, "CONTRASTE_BAIXO", c.Avisos[0].Codigo)
		assert.Equal(t, []string{"itens[0].placa.cor_texto"}, c.Avisos[0].Campos)
	}
}

func contem(lista []string, valor string) bool {
	for _, v := range lista {
		if v == valor {
			return true
		}
	}
	return false
}

// O corpo fora do formato é recusado inteiro, com o caminho do campo.
func TestCarrinhoRecusaCorpoInvalido(t *testing.T) {
	_, n := novaVitrine(t)
	r := n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", calcular(
		gin.H{"tipo": "PRODUTO", "material": "pla", "paleta": "deep", "quantidade": 100},
		gin.H{"tipo": "BRINDE", "quantidade": 1},
	))
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_VALIDACAO", r.codigo())
	campos := r.campos(t)
	assert.Contains(t, campos, "itens[0].produto_opcao_id")
	assert.Contains(t, campos, "itens[0].quantidade")
	assert.Contains(t, campos, "itens[1].tipo")

	r = n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", gin.H{"itens": []gin.H{}})
	assert.Equal(t, "ERR_VALIDACAO", r.codigo(), "carrinho vazio não tem o que calcular")
}

// RN-159 a RN-161: a cotação ordena as entregas, dá o frete grátis à mais barata a partir de
// R$ 300,00, põe a retirada no fim e manda à transportadora a embalagem de cada peça.
func TestCotacaoDeFrete(t *testing.T) {
	l, n := novaVitrine(t)
	porta, preco := n.opcao("http-200-ok", 0)
	kit, _ := n.kit("setup-do-dev-junior")
	item := func(quantidade int) gin.H {
		return gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": quantidade}
	}

	r := n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400-000", "itens": []gin.H{item(1), {"tipo": "KIT", "kit_id": kit, "paleta": "deep", "quantidade": 2}}})
	require.Equal(t, http.StatusOK, r.status, r.Message)
	c := dado[cotacaoRecebida](t, r)
	assert.Equal(t, "38400000", c.CEP)
	assert.Equal(t, "38400000", l.cotador.cep, "o hífen sai antes de cotar")
	assert.Equal(t, int64(30000), c.FreteGratisAPartirDeCentavos)
	require.Len(t, c.Opcoes, 3)
	assert.Equal(t, []string{"me-1", "me-2", "retirada"}, []string{c.Opcoes[0].ID, c.Opcoes[1].ID, c.Opcoes[2].ID})
	assert.Equal(t, int64(2290), c.Opcoes[0].ValorCentavos)
	assert.False(t, c.Opcoes[0].Gratis, "abaixo de R$ 300,00 o frete é cobrado")
	assert.Equal(t, "RETIRADA", c.Opcoes[2].Servico)
	assert.Nil(t, c.Opcoes[2].PrazoDias)
	assert.Equal(t, int64(0), c.Opcoes[2].ValorCentavos)
	assert.WithinDuration(t, time.Now().Add(30*time.Minute), c.ExpiraEm, time.Minute, "RN-072")

	// A peça avulsa vai com a embalagem da opção; o kit, com a de cada peça, vezes 2.
	require.Len(t, l.cotador.recebido, 4)
	primeiro := l.cotador.recebido[0]
	assert.Equal(t, domain.Embalagem{LarguraMm: 260, AlturaMm: 140, ProfundidadeMm: 30, PesoG: 250}, primeiro.Embalagem)
	assert.Equal(t, preco, primeiro.ValorDeclaradoCentavos)
	for _, p := range l.cotador.recebido[1:] {
		assert.Equal(t, int32(2), p.Quantidade)
		assert.True(t, p.Embalagem.Completa())
	}

	// GET devolve a mesma cotação enquanto ela vale.
	lida := dado[cotacaoRecebida](t, n.pedir(http.MethodGet, "/api/v1/frete/cotacao/"+c.CotacaoID, nil))
	assert.Equal(t, c.Opcoes, lida.Opcoes)

	// Quatro placas passam de R$ 300,00: o PAC sai grátis, o SEDEX continua cobrado.
	c = dado[cotacaoRecebida](t, n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item(4)}}))
	require.GreaterOrEqual(t, c.SubtotalCentavos, int64(30000))
	assert.True(t, c.Opcoes[0].Gratis)
	assert.Equal(t, int64(0), c.Opcoes[0].ValorCentavos)
	assert.Equal(t, int64(2290), c.Opcoes[0].ValorOriginalCentavos)
	assert.False(t, c.Opcoes[1].Gratis)
	assert.Equal(t, int64(3890), c.Opcoes[1].ValorCentavos)

	// Sem nenhuma entrega para o trecho, a retirada continua (RN-161).
	l.cotador.sem = true
	c = dado[cotacaoRecebida](t, n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item(1)}}))
	require.Len(t, c.Opcoes, 1)
	assert.Equal(t, "retirada", c.Opcoes[0].ID)
}

// RN-072: a cotação vale 30 minutos; depois, a tela cota de novo.
func TestCotacaoVence(t *testing.T) {
	l, n := novaVitrine(t)
	porta, _ := n.opcao("http-200-ok", 0)
	c := dado[cotacaoRecebida](t, n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{
		{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1},
	}}))

	l.relogio.Adiantar(31 * time.Minute)
	r := n.pedir(http.MethodGet, "/api/v1/frete/cotacao/"+c.CotacaoID, nil)
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_COTACAO_EXPIRADA", r.codigo())

	r = n.pedir(http.MethodGet, "/api/v1/frete/cotacao/019a0000-0000-7000-8000-000000000000", nil)
	assert.Equal(t, http.StatusNotFound, r.status)
	assert.Equal(t, "ERR_COTACAO_NAO_ENCONTRADA", r.codigo())
	r = n.pedir(http.MethodGet, "/api/v1/frete/cotacao/nao-e-uuid", nil)
	assert.Equal(t, "ERR_COTACAO_NAO_ENCONTRADA", r.codigo())
}

// O que pode dar errado na cotação, cada um com o seu código.
func TestCotacaoRecusada(t *testing.T) {
	l, n := novaVitrine(t)
	porta, _ := n.opcao("http-200-ok", 0)
	item := gin.H{"tipo": "PRODUTO", "produto_opcao_id": porta, "material": "pla", "paleta": "deep", "quantidade": 1}

	r := n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "123", "itens": []gin.H{item}})
	assert.Equal(t, "ERR_CEP_INVALIDO", r.codigo())
	assert.Contains(t, r.campos(t), "cep")

	// O Melhor Envio cota qualquer número de 8 dígitos: quem diz que o CEP não existe é a
	// consulta de CEP, antes de cotar (RN-160).
	r = n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "99999999", "itens": []gin.H{item}})
	assert.Equal(t, http.StatusUnprocessableEntity, r.status)
	assert.Equal(t, "ERR_CEP_INVALIDO", r.codigo())
	var gravadas int
	require.NoError(t, l.consultar(`SELECT count(*) FROM cotacao_frete WHERE cep = '99999999'`).Scan(&gravadas))
	assert.Zero(t, gravadas, "a cotação do CEP inexistente é descartada, sem ser gravada")

	// Com a consulta de CEP fora do ar, a cotação segue: a consulta é ajuda, e não trava a venda.
	l.cep.erro = domain.ErrServicoIndisponivel
	assert.Equal(t, http.StatusOK, n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "99999999", "itens": []gin.H{item}}).status)
	l.cep.erro = nil

	l.cotador.erro = domain.ErrCEPInvalido
	r = n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item}})
	assert.Equal(t, "ERR_CEP_INVALIDO", r.codigo(), "a recusa da transportadora também vale")

	l.cotador.erro = domain.ErrServicoIndisponivel
	r = n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item}})
	assert.Equal(t, http.StatusServiceUnavailable, r.status)
	assert.Equal(t, "ERR_SERVICO_INDISPONIVEL", r.codigo())
	l.cotador.erro = nil

	// Nenhum item vendável: não há o que cotar.
	l.alterar(`UPDATE produto SET status = 'INATIVO' WHERE slug = 'http-200-ok'`)
	r = n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item}})
	assert.Equal(t, "ERR_ITEM_INDISPONIVEL", r.codigo())
	l.alterar(`UPDATE produto SET status = 'ATIVO' WHERE slug = 'http-200-ok'`)

	// Embalagem sem cadastro é falha da loja: serviço indisponível, e o log diz o que falta.
	l.alterar(`UPDATE produto_opcao SET peso_embalado_g = NULL WHERE id = $1`, porta)
	r = n.pedir(http.MethodPost, "/api/v1/frete/cotacao", gin.H{"cep": "38400000", "itens": []gin.H{item}})
	assert.Equal(t, "ERR_SERVICO_INDISPONIVEL", r.codigo())
	// O carrinho continua calculando: só o frete depende da embalagem.
	assert.True(t, dado[carrinhoRecebido](t, n.pedir(http.MethodPost, "/api/v1/carrinho/calcular", calcular(item))).Itens[0].Disponivel)
}

// PN-025: o seed completa a embalagem que falta nos registros que já existiam, sem sobrescrever
// o que o admin preencheu.
func TestSeedCompletaAEmbalagem(t *testing.T) {
	l, _ := novaVitrine(t)
	l.alterar(`UPDATE produto_opcao SET peso_embalado_g = NULL`)
	l.alterar(`UPDATE produto_opcao o SET peso_embalado_g = 999 FROM produto p WHERE p.id = o.produto_id AND p.slug = 'devops'`)
	l.alterar(`UPDATE formato SET embalagem_largura_mm = NULL WHERE slug = 'retangular'`)

	_, err := seed.Aplicar(context.Background(), banco.App)
	require.NoError(t, err)

	var vazias, editado, largura int
	require.NoError(t, l.consultar(`SELECT count(*) FROM produto_opcao WHERE peso_embalado_g IS NULL`).Scan(&vazias))
	assert.Zero(t, vazias)
	require.NoError(t, l.consultar(`SELECT o.peso_embalado_g FROM produto_opcao o JOIN produto p ON p.id = o.produto_id WHERE p.slug = 'devops'`).Scan(&editado))
	assert.Equal(t, 999, editado, "o que o admin preencheu fica")
	require.NoError(t, l.consultar(`SELECT embalagem_largura_mm FROM formato WHERE slug = 'retangular'`).Scan(&largura))
	assert.Equal(t, 260, largura)
}
