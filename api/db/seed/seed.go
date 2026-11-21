// Package seed põe no banco o catálogo inicial, a partir dos JSONs desta pasta, que vieram
// dos mocks do front (PT-020). Os arquivos entram no binário (embed), e por isso o comando
// roda igual na máquina, no Compose e nos testes.
//
// O seed só cria. Item que já existe, pelo slug, fica como está, e com ele o que pende dele
// (opções, materiais, paletas de um produto): o que o dono editar no admin nunca é
// sobrescrito, e rodar de novo não duplica nada.
//
// O SQL fica aqui, e não em db/queries, porque é carga de dados de uma vez só, e não uma
// operação da aplicação: o sqlc tiparia uma dúzia de INSERTs que nenhum outro código chama.
package seed

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed *.json
var arquivos embed.FS

// Resumo diz quantos itens o seed criou em cada tabela. Zero quer dizer que já existiam.
type Resumo struct {
	Materiais, Cores, Paletas, Formatos, Acabamentos, Frases, Categorias, Profissoes, Produtos, Kits, Banners int
	Montador                                                                                                  bool
}

// Aplicar grava o catálogo inicial numa transação só: ou entra tudo o que falta, ou nada.
func Aplicar(ctx context.Context, pool *pgxpool.Pool) (Resumo, error) {
	var dados conteudo
	if err := ler(&dados); err != nil {
		return Resumo{}, err
	}
	var resumo Resumo
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		g := &gravador{ctx: ctx, tx: tx, ids: map[string]map[string]uuid.UUID{}}
		passos := []func(*conteudo, *Resumo) error{
			g.personalizacao, g.montador, g.categorias, g.profissoes, g.produtos, g.kits, g.banners,
		}
		for _, passo := range passos {
			if err := passo(&dados, &resumo); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Resumo{}, fmt.Errorf("aplicar o seed: %w", err)
	}
	return resumo, nil
}

// ---------- Formato dos arquivos ----------

type conteudo struct {
	banners struct {
		Banners []struct {
			Titulo       string       `json:"titulo"`
			Chamada      string       `json:"chamada"`
			Texto        string       `json:"texto"`
			Fundo        string       `json:"fundo"`
			Botao        botaoDoSeed  `json:"botao"`
			Botao2       *botaoDoSeed `json:"botao2"`
			Produto      string       `json:"produto"`
			LinhasPrevia []string     `json:"linhas_previa"`
			Legenda      string       `json:"legenda"`
		} `json:"banners"`
	}
	personalizacao struct {
		Materiais []struct {
			Slug string `json:"slug"`
			Nome string `json:"nome"`
		} `json:"materiais"`
		Cores []struct {
			Slug       string   `json:"slug"`
			Nome       string   `json:"nome"`
			Hex        string   `json:"hex"`
			Disponivel bool     `json:"disponivel"`
			Materiais  []string `json:"materiais"`
		} `json:"cores"`
		Paletas []struct {
			Slug             string `json:"slug"`
			Nome             string `json:"nome"`
			CorBase          string `json:"cor_base"`
			CorTexto         string `json:"cor_texto"`
			CorDestaque      string `json:"cor_destaque"`
			CorRealce        string `json:"cor_realce"`
			PermitidaEmPorta bool   `json:"permitida_em_porta"`
		} `json:"paletas"`
		Formatos []struct {
			Slug               string `json:"slug"`
			Nome               string `json:"nome"`
			LarguraMm          int    `json:"largura_mm"`
			AlturaMm           int    `json:"altura_mm"`
			Arredondado        bool   `json:"arredondado"`
			MaxLinhas          int    `json:"max_linhas"`
			MaxCaracteresLinha int    `json:"max_caracteres_linha"`
			AcrescimoCentavos  int64  `json:"acrescimo_centavos"`
			Disponivel         bool   `json:"disponivel"`
			embalagem
		} `json:"formatos"`
		Acabamentos []struct {
			Slug              string `json:"slug"`
			Nome              string `json:"nome"`
			Dica              string `json:"dica"`
			AcrescimoCentavos int64  `json:"acrescimo_centavos"`
			Disponivel        bool   `json:"disponivel"`
		} `json:"acabamentos"`
	}
	montador struct {
		PrecoBaseCentavos int64 `json:"preco_base_centavos"`
		DiasProducao      int   `json:"dias_producao"`
		FrasePropria      struct {
			MaxLinhas     int `json:"max_linhas"`
			MaxCaracteres int `json:"max_caracteres"`
		} `json:"frase_propria"`
		Materiais []materialOferecido `json:"materiais"`
		Frases    []struct {
			Slug   string   `json:"slug"`
			Grupo  string   `json:"grupo"`
			Linhas []string `json:"linhas"`
		} `json:"frases"`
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
	categorias struct {
		Categorias []struct {
			Slug          string `json:"slug"`
			Nome          string `json:"nome"`
			NomeCurto     string `json:"nome_curto"`
			Titulo        string `json:"titulo"`
			Comando       string `json:"comando"`
			Descricao     string `json:"descricao"`
			Subcategorias []struct {
				Slug      string `json:"slug"`
				Nome      string `json:"nome"`
				NomeCurto string `json:"nome_curto"`
			} `json:"subcategorias"`
		} `json:"categorias"`
	}
	profissoes struct {
		Profissoes []struct {
			Slug string `json:"slug"`
			Nome string `json:"nome"`
		} `json:"profissoes"`
	}
	produtos struct {
		Produtos []produto `json:"produtos"`
	}
	kits struct {
		Kits []struct {
			Slug          string   `json:"slug"`
			Titulo        string   `json:"titulo"`
			Chamada       string   `json:"chamada"`
			Descricao     string   `json:"descricao"`
			PaletaPadrao  string   `json:"paleta_padrao"`
			Paletas       []string `json:"paletas"`
			PrecoCentavos int64    `json:"preco_centavos"`
			DiasProducao  int      `json:"dias_producao"`
			Itens         []struct {
				Produto    string `json:"produto"`
				Opcao      string `json:"opcao"`
				Quantidade int    `json:"quantidade"`
			} `json:"itens"`
		} `json:"kits"`
	}
}

type materialOferecido struct {
	Material          string `json:"material"`
	Rotulo            string `json:"rotulo"`
	Dica              string `json:"dica"`
	AcrescimoCentavos int64  `json:"acrescimo_centavos"`
}

type produto struct {
	Slug            string   `json:"slug"`
	Titulo          string   `json:"titulo"`
	Tipo            string   `json:"tipo"`
	TipoRotulo      string   `json:"tipo_rotulo"`
	Ilustracao      *string  `json:"ilustracao"`
	Categoria       string   `json:"categoria"`
	Descricao       string   `json:"descricao"`
	LinhasPrevia    []string `json:"linhas_previa"`
	Acabamento      *string  `json:"acabamento"`
	PaletaPadrao    string   `json:"paleta_padrao"`
	Paletas         []string `json:"paletas"`
	Selo            *string  `json:"selo"`
	Disponibilidade string   `json:"disponibilidade"`
	PrevisaoTexto   *string  `json:"previsao_texto"`
	DiasProducao    int      `json:"dias_producao"`
	Personalizacao  struct {
		Ativa         bool    `json:"ativa"`
		Obrigatoria   bool    `json:"obrigatoria"`
		Rotulo        *string `json:"rotulo"`
		Exemplo       *string `json:"exemplo"`
		Modelo        *string `json:"modelo"`
		Padrao        *string `json:"padrao"`
		MaxCaracteres *int    `json:"max_caracteres"`
	} `json:"personalizacao"`
	Profissoes     []string `json:"profissoes"`
	Especificacoes []struct {
		Rotulo string `json:"rotulo"`
		Valor  string `json:"valor"`
	} `json:"especificacoes"`
	Materiais []materialOferecido `json:"materiais"`
	Opcoes    []struct {
		// Chave identifica a opção só dentro do seed, para o kit apontar para ela.
		Chave         string  `json:"chave"`
		Tipo          string  `json:"tipo"`
		Nivel         *string `json:"nivel"`
		Nome          string  `json:"nome"`
		Descricao     *string `json:"descricao"`
		MedidaTexto   *string `json:"medida_texto"`
		PrecoCentavos int64   `json:"preco_centavos"`
		LarguraMm     *int    `json:"largura_mm"`
		AlturaMm      *int    `json:"altura_mm"`
		MaxCaracteres *int    `json:"max_caracteres"`
		Recomendada   bool    `json:"recomendada"`
		embalagem
	} `json:"opcoes"`
}

// embalagem é o pacote de uma opção do produto ou de um formato do montador, que vai para a
// cotação de frete (RN-160). Os valores do seed são provisórios até a PN-025.
type embalagem struct {
	EmbalagemLarguraMm      *int `json:"embalagem_largura_mm"`
	EmbalagemAlturaMm       *int `json:"embalagem_altura_mm"`
	EmbalagemProfundidadeMm *int `json:"embalagem_profundidade_mm"`
	PesoEmbaladoG           *int `json:"peso_embalado_g"`
}

// completarEmbalagem preenche só as colunas vazias de um registro que já existia. A embalagem
// chegou depois do registro (módulo 6), e o que o admin já tiver preenchido não é sobrescrito.
func (g *gravador) completarEmbalagem(tabela string, id uuid.UUID, e embalagem) error {
	return g.exec(`UPDATE `+tabela+` SET
			embalagem_largura_mm = COALESCE(embalagem_largura_mm, $2),
			embalagem_altura_mm = COALESCE(embalagem_altura_mm, $3),
			embalagem_profundidade_mm = COALESCE(embalagem_profundidade_mm, $4),
			peso_embalado_g = COALESCE(peso_embalado_g, $5)
		WHERE id = $1`, id, e.EmbalagemLarguraMm, e.EmbalagemAlturaMm, e.EmbalagemProfundidadeMm, e.PesoEmbaladoG)
}

func ler(dados *conteudo) error {
	destinos := map[string]any{
		"personalizacao.json": &dados.personalizacao,
		"montador.json":       &dados.montador,
		"categorias.json":     &dados.categorias,
		"profissoes.json":     &dados.profissoes,
		"produtos.json":       &dados.produtos,
		"kits.json":           &dados.kits,
		"banners.json":        &dados.banners,
	}
	for nome, destino := range destinos {
		bruto, err := arquivos.ReadFile(nome)
		if err != nil {
			return fmt.Errorf("ler %s: %w", nome, err)
		}
		if err := json.Unmarshal(bruto, destino); err != nil {
			return fmt.Errorf("interpretar %s: %w", nome, err)
		}
	}
	return nil
}

// ---------- Gravação ----------

// gravador guarda o id de cada slug gravado ou encontrado, por tabela, para as ligações.
type gravador struct {
	ctx context.Context
	tx  pgx.Tx
	ids map[string]map[string]uuid.UUID
}

// criar insere a linha se o slug ainda não existe e devolve o id, novo ou o que já estava.
// criou diz se a linha nasceu agora: só então o seed grava o que pende dela.
func (g *gravador) criar(tabela, slug, colunas string, valores ...any) (id uuid.UUID, criou bool, err error) {
	novo, err := uuid.NewV7()
	if err != nil {
		return uuid.Nil, false, err
	}
	// O predicado do ON CONFLICT repete o do índice único parcial. Na categoria, criar só
	// grava a raiz; a subcategoria tem índice próprio (ver categorias).
	predicado, raiz := "excluido_em IS NULL", ""
	if tabela == "categoria" {
		predicado = "categoria_pai_id IS NULL AND excluido_em IS NULL"
		raiz = " AND categoria_pai_id IS NULL"
	}
	// A tabela vem do próprio seed, nunca de fora; os valores vão por parâmetro.
	sql := fmt.Sprintf(`INSERT INTO %s (id, slug, %s) VALUES ($1, $2, %s)
		ON CONFLICT (slug) WHERE %s DO NOTHING RETURNING id`, tabela, colunas, marcadores(3, len(valores)), predicado)
	argumentos := append([]any{novo, slug}, valores...)
	err = g.tx.QueryRow(g.ctx, sql, argumentos...).Scan(&id)
	switch {
	case err == nil:
		criou = true
	case errors.Is(err, pgx.ErrNoRows):
		if err = g.tx.QueryRow(g.ctx, fmt.Sprintf(`SELECT id FROM %s WHERE slug = $1 AND excluido_em IS NULL%s`, tabela, raiz), slug).Scan(&id); err != nil {
			return uuid.Nil, false, fmt.Errorf("achar %s %q: %w", tabela, slug, err)
		}
	default:
		return uuid.Nil, false, fmt.Errorf("gravar %s %q: %w", tabela, slug, err)
	}
	if g.ids[tabela] == nil {
		g.ids[tabela] = map[string]uuid.UUID{}
	}
	g.ids[tabela][slug] = id
	return id, criou, nil
}

// id devolve o id de um slug já gravado; slug desconhecido é erro do arquivo de seed.
func (g *gravador) id(tabela, slug string) (uuid.UUID, error) {
	if id, existe := g.ids[tabela][slug]; existe {
		return id, nil
	}
	return uuid.Nil, fmt.Errorf("o seed cita %s %q, que não existe", tabela, slug)
}

func (g *gravador) exec(sql string, argumentos ...any) error {
	_, err := g.tx.Exec(g.ctx, sql, argumentos...)
	return err
}

func (g *gravador) personalizacao(d *conteudo, r *Resumo) error {
	p := d.personalizacao
	for i, m := range p.Materiais {
		_, criou, err := g.criar("material", m.Slug, "nome, ordem", m.Nome, i)
		if err != nil {
			return err
		}
		r.Materiais += contar(criou)
	}
	for i, c := range p.Cores {
		id, criou, err := g.criar("cor_filamento", c.Slug, "nome, hex, disponivel, ordem", c.Nome, c.Hex, c.Disponivel, i)
		if err != nil {
			return err
		}
		if !criou {
			continue
		}
		r.Cores++
		for _, material := range c.Materiais {
			materialID, err := g.id("material", material)
			if err != nil {
				return err
			}
			if err := g.exec(`INSERT INTO cor_filamento_material (cor_filamento_id, material_id) VALUES ($1, $2)`, id, materialID); err != nil {
				return fmt.Errorf("ligar a cor %q ao material %q: %w", c.Slug, material, err)
			}
		}
	}
	for i, pa := range p.Paletas {
		cores := make([]any, 0, 4)
		for _, slug := range []string{pa.CorBase, pa.CorTexto, pa.CorDestaque, pa.CorRealce} {
			corID, err := g.id("cor_filamento", slug)
			if err != nil {
				return err
			}
			cores = append(cores, corID)
		}
		_, criou, err := g.criar("paleta", pa.Slug, "nome, cor_base_id, cor_texto_id, cor_destaque_id, cor_realce_id, permitida_em_porta, ordem",
			append(append([]any{pa.Nome}, cores...), pa.PermitidaEmPorta, i)...)
		if err != nil {
			return err
		}
		r.Paletas += contar(criou)
	}
	for i, f := range p.Formatos {
		id, criou, err := g.criar("formato", f.Slug, `nome, largura_mm, altura_mm, arredondado, max_linhas, max_caracteres_linha, acrescimo_centavos, disponivel, ordem,
			embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g`,
			f.Nome, f.LarguraMm, f.AlturaMm, f.Arredondado, f.MaxLinhas, f.MaxCaracteresLinha, f.AcrescimoCentavos, f.Disponivel, i,
			f.EmbalagemLarguraMm, f.EmbalagemAlturaMm, f.EmbalagemProfundidadeMm, f.PesoEmbaladoG)
		if err != nil {
			return err
		}
		if !criou {
			if err := g.completarEmbalagem("formato", id, f.embalagem); err != nil {
				return fmt.Errorf("completar a embalagem do formato %q: %w", f.Slug, err)
			}
		}
		r.Formatos += contar(criou)
	}
	for i, a := range p.Acabamentos {
		_, criou, err := g.criar("acabamento", a.Slug, "nome, dica, acrescimo_centavos, disponivel, ordem", a.Nome, a.Dica, a.AcrescimoCentavos, a.Disponivel, i)
		if err != nil {
			return err
		}
		r.Acabamentos += contar(criou)
	}
	return nil
}

func (g *gravador) montador(d *conteudo, r *Resumo) error {
	m := d.montador
	for i, f := range m.Frases {
		_, criou, err := g.criar("frase_pronta", f.Slug, "linhas, grupo, ordem", f.Linhas, f.Grupo, i)
		if err != nil {
			return err
		}
		r.Frases += contar(criou)
	}
	ids := map[string]uuid.UUID{}
	for chave, ref := range map[string][2]string{
		"formato": {"formato", m.Padroes.Formato}, "acabamento": {"acabamento", m.Padroes.Acabamento},
		"material": {"material", m.Padroes.Material}, "base": {"cor_filamento", m.Padroes.CorBase},
		"texto": {"cor_filamento", m.Padroes.CorTexto}, "destaque": {"cor_filamento", m.Padroes.CorDestaque},
		"frase": {"frase_pronta", m.Padroes.Frase},
	} {
		id, err := g.id(ref[0], ref[1])
		if err != nil {
			return err
		}
		ids[chave] = id
	}
	tag, err := g.tx.Exec(g.ctx, `
		INSERT INTO montador_configuracao (id, preco_base_centavos, dias_producao, frase_propria_max_linhas, frase_propria_max_caracteres,
			formato_padrao_id, acabamento_padrao_id, material_padrao_id, cor_base_padrao_id, cor_texto_padrao_id, cor_destaque_padrao_id, frase_padrao_id)
		VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		ON CONFLICT (id) DO NOTHING`,
		m.PrecoBaseCentavos, m.DiasProducao, m.FrasePropria.MaxLinhas, m.FrasePropria.MaxCaracteres,
		ids["formato"], ids["acabamento"], ids["material"], ids["base"], ids["texto"], ids["destaque"], ids["frase"])
	if err != nil {
		return fmt.Errorf("gravar a configuração do montador: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return nil
	}
	r.Montador = true
	for i, mo := range m.Materiais {
		materialID, err := g.id("material", mo.Material)
		if err != nil {
			return err
		}
		if err := g.exec(`INSERT INTO montador_material (material_id, rotulo, dica, acrescimo_centavos, ordem) VALUES ($1, $2, $3, $4, $5)`,
			materialID, mo.Rotulo, mo.Dica, mo.AcrescimoCentavos, i); err != nil {
			return fmt.Errorf("gravar o material %q do montador: %w", mo.Material, err)
		}
	}
	return nil
}

// categorias grava raízes e subcategorias. A subcategoria tem slug único só dentro da raiz,
// e por isso fica guardada como "raiz/sub", que é como o produto do seed aponta para ela.
func (g *gravador) categorias(d *conteudo, r *Resumo) error {
	for i, c := range d.categorias.Categorias {
		paiID, criou, err := g.criar("categoria", c.Slug, "nome, nome_curto, titulo, comando, descricao, ordem", c.Nome, c.NomeCurto, c.Titulo, c.Comando, c.Descricao, i)
		if err != nil {
			return err
		}
		r.Categorias += contar(criou)
		for j, s := range c.Subcategorias {
			novo, err := uuid.NewV7()
			if err != nil {
				return err
			}
			var id uuid.UUID
			err = g.tx.QueryRow(g.ctx, `INSERT INTO categoria (id, slug, nome, nome_curto, categoria_pai_id, ordem)
				VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (categoria_pai_id, slug) WHERE categoria_pai_id IS NOT NULL AND excluido_em IS NULL DO NOTHING
				RETURNING id`, novo, s.Slug, s.Nome, s.NomeCurto, paiID, j).Scan(&id)
			switch {
			case err == nil:
				r.Categorias++
			case errors.Is(err, pgx.ErrNoRows):
				if err := g.tx.QueryRow(g.ctx, `SELECT id FROM categoria WHERE categoria_pai_id = $1 AND slug = $2 AND excluido_em IS NULL`, paiID, s.Slug).Scan(&id); err != nil {
					return fmt.Errorf("achar a subcategoria %q de %q: %w", s.Slug, c.Slug, err)
				}
			default:
				return fmt.Errorf("gravar a subcategoria %q de %q: %w", s.Slug, c.Slug, err)
			}
			g.ids["categoria"][c.Slug+"/"+s.Slug] = id
		}
	}
	return nil
}

func (g *gravador) profissoes(d *conteudo, r *Resumo) error {
	for i, p := range d.profissoes.Profissoes {
		_, criou, err := g.criar("profissao", p.Slug, "nome, ordem", p.Nome, i)
		if err != nil {
			return err
		}
		r.Profissoes += contar(criou)
	}
	return nil
}

// tabelaDeOpcoes guarda, em g.ids, "produto/chave" ligado ao id da opção, para o kit
// apontar para ela.
const tabelaDeOpcoes = "produto_opcao"

func (g *gravador) produtos(d *conteudo, r *Resumo) error {
	for i, p := range d.produtos.Produtos {
		if err := g.produto(i, p, r); err != nil {
			return fmt.Errorf("produto %q: %w", p.Slug, err)
		}
	}
	return nil
}

func (g *gravador) produto(ordem int, p produto, r *Resumo) error {
	categoriaID, err := g.id("categoria", p.Categoria)
	if err != nil {
		return err
	}
	paletaID, err := g.id("paleta", p.PaletaPadrao)
	if err != nil {
		return err
	}
	var acabamentoID *uuid.UUID
	if p.Acabamento != nil {
		id, err := g.id("acabamento", *p.Acabamento)
		if err != nil {
			return err
		}
		acabamentoID = &id
	}
	pz := p.Personalizacao
	// Os produtos do seed já estão à venda hoje: nascem ATIVO, visíveis e publicados, e por
	// isso com o slug travado (RN-034).
	id, criou, err := g.criar("produto", p.Slug, `titulo, tipo, tipo_rotulo, ilustracao, categoria_id, descricao, linhas_previa,
		acabamento_id, paleta_padrao_id, selo, status, visivel, disponibilidade, previsao_texto, dias_producao,
		personalizacao_ativa, personalizacao_obrigatoria, personalizacao_rotulo, personalizacao_exemplo,
		personalizacao_modelo, personalizacao_padrao, personalizacao_max_caracteres, publicado_em, ordem`,
		p.Titulo, p.Tipo, p.TipoRotulo, p.Ilustracao, categoriaID, p.Descricao, p.LinhasPrevia,
		acabamentoID, paletaID, p.Selo, "ATIVO", true, p.Disponibilidade, p.PrevisaoTexto, p.DiasProducao,
		pz.Ativa, pz.Obrigatoria, pz.Rotulo, pz.Exemplo, pz.Modelo, pz.Padrao, pz.MaxCaracteres, time.Now().UTC(), ordem)
	if err != nil {
		return err
	}
	if !criou {
		return g.lembrarOpcoes(id, p)
	}
	r.Produtos++

	if g.ids[tabelaDeOpcoes] == nil {
		g.ids[tabelaDeOpcoes] = map[string]uuid.UUID{}
	}
	for j, o := range p.Opcoes {
		opcaoID, err := uuid.NewV7()
		if err != nil {
			return err
		}
		if err := g.exec(`INSERT INTO produto_opcao (id, produto_id, tipo, nivel, nome, descricao, medida_texto, preco_centavos,
				largura_mm, altura_mm, max_caracteres, recomendada, ordem,
				embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
			opcaoID, id, o.Tipo, o.Nivel, o.Nome, o.Descricao, o.MedidaTexto, o.PrecoCentavos,
			o.LarguraMm, o.AlturaMm, o.MaxCaracteres, o.Recomendada, j,
			o.EmbalagemLarguraMm, o.EmbalagemAlturaMm, o.EmbalagemProfundidadeMm, o.PesoEmbaladoG); err != nil {
			return fmt.Errorf("opção %q: %w", o.Chave, err)
		}
		g.ids[tabelaDeOpcoes][p.Slug+"/"+o.Chave] = opcaoID
	}
	for j, m := range p.Materiais {
		materialID, err := g.id("material", m.Material)
		if err != nil {
			return err
		}
		// O primeiro material da lista é o que a página abre selecionado.
		if err := g.exec(`INSERT INTO produto_material (produto_id, material_id, rotulo, dica, acrescimo_centavos, padrao, ordem)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`, id, materialID, m.Rotulo, m.Dica, m.AcrescimoCentavos, j == 0, j); err != nil {
			return fmt.Errorf("material %q: %w", m.Material, err)
		}
	}
	for j, slug := range p.Paletas {
		paleta, err := g.id("paleta", slug)
		if err != nil {
			return err
		}
		if err := g.exec(`INSERT INTO produto_paleta (produto_id, paleta_id, ordem) VALUES ($1, $2, $3)`, id, paleta, j); err != nil {
			return fmt.Errorf("paleta %q: %w", slug, err)
		}
	}
	for _, slug := range p.Profissoes {
		profissao, err := g.id("profissao", slug)
		if err != nil {
			return err
		}
		if err := g.exec(`INSERT INTO produto_profissao (produto_id, profissao_id) VALUES ($1, $2)`, id, profissao); err != nil {
			return fmt.Errorf("profissão %q: %w", slug, err)
		}
	}
	for j, e := range p.Especificacoes {
		especificacaoID, err := uuid.NewV7()
		if err != nil {
			return err
		}
		if err := g.exec(`INSERT INTO produto_especificacao (id, produto_id, rotulo, valor, ordem) VALUES ($1, $2, $3, $4, $5)`,
			especificacaoID, id, e.Rotulo, e.Valor, j); err != nil {
			return fmt.Errorf("especificação %q: %w", e.Rotulo, err)
		}
	}
	return nil
}

// lembrarOpcoes acha as opções de um produto que já existia, pelo nome, para um kit novo do
// seed ainda conseguir apontar para elas.
func (g *gravador) lembrarOpcoes(produtoID uuid.UUID, p produto) error {
	if g.ids[tabelaDeOpcoes] == nil {
		g.ids[tabelaDeOpcoes] = map[string]uuid.UUID{}
	}
	for _, o := range p.Opcoes {
		var id uuid.UUID
		err := g.tx.QueryRow(g.ctx, `SELECT id FROM produto_opcao WHERE produto_id = $1 AND nome = $2 AND excluido_em IS NULL
			ORDER BY ordem LIMIT 1`, produtoID, o.Nome).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return fmt.Errorf("achar a opção %q: %w", o.Chave, err)
		}
		g.ids[tabelaDeOpcoes][p.Slug+"/"+o.Chave] = id
		if err := g.completarEmbalagem(tabelaDeOpcoes, id, o.embalagem); err != nil {
			return fmt.Errorf("completar a embalagem da opção %q: %w", o.Chave, err)
		}
	}
	return nil
}

func (g *gravador) kits(d *conteudo, r *Resumo) error {
	for i, k := range d.kits.Kits {
		paletaID, err := g.id("paleta", k.PaletaPadrao)
		if err != nil {
			return err
		}
		id, criou, err := g.criar("kit", k.Slug, "titulo, chamada, descricao, preco_centavos, paleta_padrao_id, dias_producao, status, ordem",
			k.Titulo, k.Chamada, k.Descricao, k.PrecoCentavos, paletaID, k.DiasProducao, "ATIVO", i)
		if err != nil {
			return err
		}
		if !criou {
			continue
		}
		r.Kits++
		for j, item := range k.Itens {
			opcaoID, err := g.id(tabelaDeOpcoes, item.Produto+"/"+item.Opcao)
			if err != nil {
				return fmt.Errorf("kit %q: %w", k.Slug, err)
			}
			if err := g.exec(`INSERT INTO kit_item (kit_id, produto_opcao_id, quantidade, ordem) VALUES ($1, $2, $3, $4)`,
				id, opcaoID, item.Quantidade, j); err != nil {
				return fmt.Errorf("kit %q, item %q: %w", k.Slug, item.Produto, err)
			}
		}
		for j, slug := range k.Paletas {
			paleta, err := g.id("paleta", slug)
			if err != nil {
				return err
			}
			if err := g.exec(`INSERT INTO kit_paleta (kit_id, paleta_id, ordem) VALUES ($1, $2, $3)`, id, paleta, j); err != nil {
				return fmt.Errorf("kit %q, paleta %q: %w", k.Slug, slug, err)
			}
		}
	}
	return nil
}

type botaoDoSeed struct {
	Rotulo  string  `json:"rotulo"`
	Destino string  `json:"destino"`
	Ref     *string `json:"ref"`
}

// banners cria o carrossel inicial da home (RN-170), com o hero de sempre como primeiro slide.
// Banner não tem slug: o seed só cria quando a tabela nunca teve banner nenhum, nem excluído,
// para o que o admin editar ou apagar não voltar na próxima rodada.
func (g *gravador) banners(d *conteudo, r *Resumo) error {
	var jaTeve bool
	if err := g.tx.QueryRow(g.ctx, `SELECT EXISTS (SELECT 1 FROM banner)`).Scan(&jaTeve); err != nil {
		return fmt.Errorf("conferir banners: %w", err)
	}
	if jaTeve {
		return nil
	}
	hoje := time.Now().In(fusoDaLoja()).Format(time.DateOnly)
	for i, b := range d.banners.Banners {
		produto, err := g.id("produto", b.Produto)
		if err != nil {
			return fmt.Errorf("banner %q: %w", b.Titulo, err)
		}
		id, err := uuid.NewV7()
		if err != nil {
			return err
		}
		var rotulo2, destino2 *string
		var ref2 *string
		if b.Botao2 != nil {
			rotulo2, destino2, ref2 = &b.Botao2.Rotulo, &b.Botao2.Destino, b.Botao2.Ref
		}
		if err := g.exec(`INSERT INTO banner (id, titulo, chamada, texto, fundo, botao_rotulo, botao_destino, botao_ref,
			botao2_rotulo, botao2_destino, botao2_ref, produto_id, linhas_previa, legenda, valido_de, ativo, ordem)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, true, $16)`,
			id, b.Titulo, b.Chamada, b.Texto, b.Fundo, b.Botao.Rotulo, b.Botao.Destino, b.Botao.Ref,
			rotulo2, destino2, ref2, produto, b.LinhasPrevia, b.Legenda, hoje, i); err != nil {
			return fmt.Errorf("banner %q: %w", b.Titulo, err)
		}
		r.Banners++
	}
	return nil
}

// fusoDaLoja é o de Uberlândia: o hero começa a valer no dia de hoje de lá.
func fusoDaLoja() *time.Location {
	fuso, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.FixedZone("BRT", -3*60*60)
	}
	return fuso
}

func marcadores(primeiro, quantos int) string {
	saida := ""
	for i := range quantos {
		if i > 0 {
			saida += ", "
		}
		saida += fmt.Sprintf("$%d", primeiro+i)
	}
	return saida
}

func contar(criou bool) int {
	if criou {
		return 1
	}
	return 0
}
