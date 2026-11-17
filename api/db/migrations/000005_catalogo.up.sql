-- Módulo 3 (catálogo): materiais, cores, paletas, formatos, acabamentos, frases, montador,
-- categorias, produtos e opções, profissões e kits (docs/features/catalogo-e-produtos.md e
-- docs/features/personalizacao.md).
--
-- Neste módulo a aplicação só lê o catálogo; quem escreve é o seed, como hb3d_app. As escritas
-- do admin entram nos módulos 4 e 5. As permissões padrão do papel (SELECT, INSERT, UPDATE,
-- sem DELETE) valem para todas as tabelas daqui: nenhuma é fila nem evento.

-- Slug público, em toda tabela daqui: minúsculas, letras sem acento, números e hífen, sem
-- hífen nas pontas (RN-034). Vale para tudo o que aparece em URL ou identifica um item do
-- catálogo para o front.

-- ---------- Personalização ----------

-- RN-037: PLA e PETG. Tabela, e não enum, porque o rótulo, a dica e o acréscimo variam por
-- produto e pelo montador.
CREATE TABLE material (
    id            uuid        PRIMARY KEY,
    slug          text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome          text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
    descricao     text        NULL CHECK (char_length(descricao) BETWEEN 1 AND 300),
    ativo         boolean     NOT NULL DEFAULT true,
    ordem         integer     NOT NULL DEFAULT 0,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL
);
CREATE UNIQUE INDEX material_slug_uq ON material (slug) WHERE excluido_em IS NULL;

-- RN-040: a cor é o rolo de filamento que existe na bancada. O hex é aproximado e só pinta a
-- prévia. Cor sem estoque fica indisponível e some da loja, sem apagar o histórico.
CREATE TABLE cor_filamento (
    id            uuid        PRIMARY KEY,
    slug          text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome          text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
    hex           text        NOT NULL CHECK (hex ~ '^#[0-9a-f]{6}$'),
    disponivel    boolean     NOT NULL DEFAULT true,
    ordem         integer     NOT NULL DEFAULT 0,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL
);
CREATE UNIQUE INDEX cor_filamento_slug_uq ON cor_filamento (slug) WHERE excluido_em IS NULL;

-- Em quais materiais a cor existe (RN-043). Que exista em pelo menos um é conferido no
-- cadastro (módulo 4), porque um CHECK não enxerga outra tabela.
CREATE TABLE cor_filamento_material (
    cor_filamento_id uuid NOT NULL REFERENCES cor_filamento (id),
    material_id      uuid NOT NULL REFERENCES material (id),
    PRIMARY KEY (cor_filamento_id, material_id)
);
CREATE INDEX cor_filamento_material_material_idx ON cor_filamento_material (material_id);

-- Combinação nomeada de quatro cores, usada nos produtos do catálogo. A disponibilidade é
-- derivada das cores, por material (RN-038), e nunca gravada: ela muda quando uma cor muda.
CREATE TABLE paleta (
    id                 uuid        PRIMARY KEY,
    slug               text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome               text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
    cor_base_id        uuid        NOT NULL REFERENCES cor_filamento (id),
    cor_texto_id       uuid        NOT NULL REFERENCES cor_filamento (id),
    cor_destaque_id    uuid        NOT NULL REFERENCES cor_filamento (id),
    cor_realce_id      uuid        NOT NULL REFERENCES cor_filamento (id),
    -- RN-038: Build Passing não vai em placa de porta.
    permitida_em_porta boolean     NOT NULL DEFAULT true,
    ordem              integer     NOT NULL DEFAULT 0,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz NOT NULL DEFAULT now(),
    excluido_em        timestamptz NULL,
    -- RN-042: texto da mesma cor da base não se lê.
    CHECK (cor_texto_id <> cor_base_id)
);
CREATE UNIQUE INDEX paleta_slug_uq ON paleta (slug) WHERE excluido_em IS NULL;

-- Formato da placa montada. O acréscimo pode ser negativo: o quadrado e o círculo gastam
-- menos material que o retangular, que é a referência do preço base (RN-046).
CREATE TABLE formato (
    id                  uuid        PRIMARY KEY,
    slug                text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome                text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
    largura_mm          integer     NOT NULL CHECK (largura_mm BETWEEN 10 AND 300),
    altura_mm           integer     NOT NULL CHECK (altura_mm BETWEEN 10 AND 300),
    arredondado         boolean     NOT NULL DEFAULT false,
    -- RN-044: limite da frase neste formato.
    max_linhas          integer     NOT NULL CHECK (max_linhas BETWEEN 1 AND 6),
    max_caracteres_linha integer    NOT NULL CHECK (max_caracteres_linha BETWEEN 4 AND 40),
    acrescimo_centavos  bigint      NOT NULL DEFAULT 0,
    disponivel          boolean     NOT NULL DEFAULT true,
    ordem               integer     NOT NULL DEFAULT 0,
    criado_em           timestamptz NOT NULL DEFAULT now(),
    atualizado_em       timestamptz NOT NULL DEFAULT now(),
    excluido_em         timestamptz NULL
);
CREATE UNIQUE INDEX formato_slug_uq ON formato (slug) WHERE excluido_em IS NULL;

-- Cada acabamento é uma placa de impressão PEI que o dono tem. O acréscimo só vale no
-- montador; no produto do catálogo o acabamento é fixo e já está no preço (RN-036).
CREATE TABLE acabamento (
    id                 uuid        PRIMARY KEY,
    slug               text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome               text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 60),
    dica               text        NOT NULL CHECK (char_length(dica) BETWEEN 1 AND 200),
    acrescimo_centavos bigint      NOT NULL DEFAULT 0 CHECK (acrescimo_centavos >= 0),
    disponivel         boolean     NOT NULL DEFAULT true,
    ordem              integer     NOT NULL DEFAULT 0,
    criado_em          timestamptz NOT NULL DEFAULT now(),
    atualizado_em      timestamptz NOT NULL DEFAULT now(),
    excluido_em        timestamptz NULL
);
CREATE UNIQUE INDEX acabamento_slug_uq ON acabamento (slug) WHERE excluido_em IS NULL;

-- Frases prontas do montador. O slug identifica a frase no item do carrinho.
CREATE TABLE frase_pronta (
    id            uuid        PRIMARY KEY,
    slug          text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    linhas        text[]      NOT NULL CHECK (cardinality(linhas) BETWEEN 1 AND 6),
    grupo         text        NOT NULL CHECK (char_length(grupo) BETWEEN 1 AND 30),
    ativa         boolean     NOT NULL DEFAULT true,
    ordem         integer     NOT NULL DEFAULT 0,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL
);
CREATE UNIQUE INDEX frase_pronta_slug_uq ON frase_pronta (slug) WHERE excluido_em IS NULL;

-- Parâmetros do "Monte sua placa". Uma linha só: o CHECK no id impede a segunda.
CREATE TABLE montador_configuracao (
    id                           smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    -- RN-046: preço da placa montada antes dos acréscimos.
    preco_base_centavos          bigint      NOT NULL CHECK (preco_base_centavos > 0),
    dias_producao                integer     NOT NULL CHECK (dias_producao BETWEEN 1 AND 60),
    -- RN-044: frase própria de até 2 linhas de até 20 caracteres.
    frase_propria_max_linhas     integer     NOT NULL CHECK (frase_propria_max_linhas BETWEEN 1 AND 6),
    frase_propria_max_caracteres integer     NOT NULL CHECK (frase_propria_max_caracteres BETWEEN 4 AND 40),
    formato_padrao_id            uuid        NOT NULL REFERENCES formato (id),
    acabamento_padrao_id         uuid        NOT NULL REFERENCES acabamento (id),
    material_padrao_id           uuid        NOT NULL REFERENCES material (id),
    cor_base_padrao_id           uuid        NOT NULL REFERENCES cor_filamento (id),
    cor_texto_padrao_id          uuid        NOT NULL REFERENCES cor_filamento (id),
    cor_destaque_padrao_id       uuid        NOT NULL REFERENCES cor_filamento (id),
    frase_padrao_id              uuid        NOT NULL REFERENCES frase_pronta (id),
    atualizado_em                timestamptz NOT NULL DEFAULT now(),
    CHECK (cor_texto_padrao_id <> cor_base_padrao_id)
);

-- Materiais oferecidos no montador, com o rótulo, a dica e o acréscimo de cada um (RN-046).
CREATE TABLE montador_material (
    material_id        uuid    PRIMARY KEY REFERENCES material (id),
    rotulo             text    NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 60),
    dica               text    NOT NULL CHECK (char_length(dica) BETWEEN 1 AND 200),
    acrescimo_centavos bigint  NOT NULL DEFAULT 0 CHECK (acrescimo_centavos >= 0),
    ordem              integer NOT NULL DEFAULT 0
);

-- ---------- Catálogo ----------

-- Categoria e subcategoria na mesma tabela. A raiz aparece na home e no menu com título,
-- comando e descrição; a subcategoria (Decoração → Porta, Mesa) só precisa do nome. A mesma
-- subcategoria existe em mais de uma raiz (há placa de porta decorativa e personalizável), e
-- por isso o slug dela é único dentro da raiz, e não no catálogo inteiro.
CREATE TABLE categoria (
    id               uuid        PRIMARY KEY,
    slug             text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome             text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 60),
    nome_curto       text        NOT NULL CHECK (char_length(nome_curto) BETWEEN 1 AND 30),
    titulo           text        NULL CHECK (char_length(titulo) BETWEEN 1 AND 80),
    comando          text        NULL CHECK (char_length(comando) BETWEEN 1 AND 60),
    descricao        text        NULL CHECK (char_length(descricao) BETWEEN 1 AND 400),
    categoria_pai_id uuid        NULL REFERENCES categoria (id),
    ordem            integer     NOT NULL DEFAULT 0,
    ativa            boolean     NOT NULL DEFAULT true,
    criado_em        timestamptz NOT NULL DEFAULT now(),
    atualizado_em    timestamptz NOT NULL DEFAULT now(),
    excluido_em      timestamptz NULL,
    CHECK (categoria_pai_id <> id),
    CHECK (categoria_pai_id IS NOT NULL OR (titulo IS NOT NULL AND comando IS NOT NULL AND descricao IS NOT NULL))
);
CREATE UNIQUE INDEX categoria_slug_uq ON categoria (slug) WHERE categoria_pai_id IS NULL AND excluido_em IS NULL;
CREATE UNIQUE INDEX categoria_sub_slug_uq ON categoria (categoria_pai_id, slug) WHERE categoria_pai_id IS NOT NULL AND excluido_em IS NULL;
CREATE INDEX categoria_pai_idx ON categoria (categoria_pai_id) WHERE excluido_em IS NULL;

-- Classificação transversal: o produto continua na categoria e pode ter várias (RN-053).
CREATE TABLE profissao (
    id            uuid        PRIMARY KEY,
    slug          text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    nome          text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 60),
    descricao     text        NULL CHECK (char_length(descricao) BETWEEN 1 AND 400),
    ordem         integer     NOT NULL DEFAULT 0,
    ativa         boolean     NOT NULL DEFAULT true,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL
);
CREATE UNIQUE INDEX profissao_slug_uq ON profissao (slug) WHERE excluido_em IS NULL;

-- Três eixos independentes (status, visível, disponibilidade), e não um status só: cada um
-- responde uma pergunta diferente (RN-030 a RN-032).
CREATE TABLE produto (
    id                          uuid        PRIMARY KEY,
    slug                        text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    titulo                      text        NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 120),
    tipo_rotulo                 text        NOT NULL CHECK (char_length(tipo_rotulo) BETWEEN 1 AND 60),
    -- Decide a prévia da vitrine: placa, chaveiro ou ilustração do acessório.
    tipo                        text        NOT NULL CHECK (tipo IN ('PLACA', 'CHAVEIRO', 'ACESSORIO')),
    ilustracao                  text        NULL CHECK (ilustracao ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    categoria_id                uuid        NOT NULL REFERENCES categoria (id),
    descricao                   text        NOT NULL CHECK (char_length(descricao) BETWEEN 1 AND 2000),
    linhas_previa               text[]      NOT NULL DEFAULT '{}' CHECK (cardinality(linhas_previa) <= 8),
    -- RN-036: fixo do modelo; nulo no acessório cuja face não aparece.
    acabamento_id               uuid        NULL REFERENCES acabamento (id),
    paleta_padrao_id            uuid        NULL REFERENCES paleta (id),
    selo                        text        NULL CHECK (char_length(selo) BETWEEN 1 AND 30),
    status                      text        NOT NULL DEFAULT 'RASCUNHO' CHECK (status IN ('RASCUNHO', 'ATIVO', 'INATIVO')),
    visivel                     boolean     NOT NULL DEFAULT true,
    disponibilidade             text        NOT NULL DEFAULT 'DISPONIVEL' CHECK (disponibilidade IN ('DISPONIVEL', 'EM_BREVE')),
    previsao_texto              text        NULL CHECK (char_length(previsao_texto) BETWEEN 1 AND 40),
    dias_producao               integer     NOT NULL CHECK (dias_producao BETWEEN 1 AND 60),
    personalizacao_ativa        boolean     NOT NULL DEFAULT false,
    personalizacao_obrigatoria  boolean     NOT NULL DEFAULT false,
    personalizacao_rotulo       text        NULL CHECK (char_length(personalizacao_rotulo) BETWEEN 1 AND 60),
    personalizacao_exemplo      text        NULL CHECK (char_length(personalizacao_exemplo) BETWEEN 1 AND 60),
    -- Molde do texto, com {texto} no lugar do que o cliente digita: "{texto}@quarto:~$".
    personalizacao_modelo       text        NULL CHECK (personalizacao_modelo LIKE '%{texto}%'),
    -- Expressão regular dos caracteres aceitos, quando o produto restringe mais que RN-044.
    personalizacao_padrao       text        NULL CHECK (char_length(personalizacao_padrao) BETWEEN 1 AND 120),
    -- Limite do texto quando a opção não define o próprio (RN-044).
    personalizacao_max_caracteres integer   NULL CHECK (personalizacao_max_caracteres BETWEEN 1 AND 60),
    origem_modelo_3d            text        NULL CHECK (origem_modelo_3d IN ('PROPRIO', 'CRIAR', 'MAKERWORLD', 'MAKERWORLD_REMIX')),
    licenca_modelo_3d           text        NULL CHECK (char_length(licenca_modelo_3d) BETWEEN 1 AND 200),
    url_modelo_3d               text        NULL CHECK (url_modelo_3d ~ '^https://'),
    -- RN-034: a partir da primeira publicação o slug trava.
    publicado_em                timestamptz NULL,
    ordem                       integer     NOT NULL DEFAULT 0,
    criado_em                   timestamptz NOT NULL DEFAULT now(),
    atualizado_em               timestamptz NOT NULL DEFAULT now(),
    excluido_em                 timestamptz NULL,
    -- RN-032: em breve aparece com a previsão.
    CHECK (disponibilidade <> 'EM_BREVE' OR previsao_texto IS NOT NULL),
    CHECK (tipo = 'ACESSORIO' OR ilustracao IS NULL),
    -- Personalização ligada precisa de rótulo e de limite; desligada não pode ser obrigatória.
    CHECK (NOT personalizacao_ativa OR (personalizacao_rotulo IS NOT NULL AND personalizacao_max_caracteres IS NOT NULL)),
    CHECK (personalizacao_ativa OR NOT personalizacao_obrigatoria),
    -- Produto publicado tem data de publicação; é ela que trava o slug.
    CHECK (status = 'RASCUNHO' OR publicado_em IS NOT NULL)
);
CREATE UNIQUE INDEX produto_slug_uq ON produto (slug) WHERE excluido_em IS NULL;
-- A vitrine só lista ATIVO e visível (RN-031): o índice cobre exatamente essas linhas.
CREATE INDEX produto_vitrine_idx ON produto (categoria_id, ordem) WHERE status = 'ATIVO' AND visivel AND excluido_em IS NULL;

-- Texto sem acento e em minúsculas, para comparar "Reunião" com "reuniao". O unaccent puro é
-- STABLE (depende do dicionário configurado) e não entra em índice; fixar o dicionário torna o
-- resultado previsível, e por isso a função pode ser declarada IMMUTABLE. A mesma função trata
-- o texto do produto e o termo digitado: os dois lados da comparação passam pela mesma regra.
CREATE FUNCTION sem_acento(texto text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, texto)) $$;

-- O que a busca da vitrine procura: título, tipo e linhas da prévia. A chamada leva o schema
-- porque, desde o Postgres 17, a criação de índice roda com search_path restrito, e uma função
-- sem schema não seria achada.
CREATE FUNCTION texto_de_busca(titulo text, tipo_rotulo text, linhas text[]) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.sem_acento(titulo || ' ' || tipo_rotulo || ' ' || array_to_string(linhas, ' ')) $$;

-- Busca por trecho em qualquer ponto do texto (LIKE '%termo%'), que o B-tree não atende.
CREATE INDEX produto_busca_idx ON produto
    USING gin (texto_de_busca(titulo, tipo_rotulo, linhas_previa) gin_trgm_ops)
    WHERE status = 'ATIVO' AND visivel AND excluido_em IS NULL;

-- Tamanho (placa e chaveiro) ou nível (Essencial, Padrão, Premium) são o mesmo conceito:
-- uma opção com preço próprio, absoluto, e não acréscimo sobre um preço base.
CREATE TABLE produto_opcao (
    id                        uuid        PRIMARY KEY,
    produto_id                uuid        NOT NULL REFERENCES produto (id),
    tipo                      text        NOT NULL CHECK (tipo IN ('TAMANHO', 'NIVEL')),
    nivel                     text        NULL CHECK (nivel IN ('ESSENCIAL', 'PADRAO', 'PREMIUM')),
    nome                      text        NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 60),
    descricao                 text        NULL CHECK (char_length(descricao) BETWEEN 1 AND 300),
    medida_texto              text        NULL CHECK (char_length(medida_texto) BETWEEN 1 AND 60),
    -- Preço em PLA, sem o acréscimo do material.
    preco_centavos            bigint      NOT NULL CHECK (preco_centavos > 0),
    largura_mm                integer     NULL CHECK (largura_mm > 0),
    altura_mm                 integer     NULL CHECK (altura_mm > 0),
    profundidade_mm           integer     NULL CHECK (profundidade_mm > 0),
    -- Dados de produção e de frete. Opcionais até haver os valores reais (PN-025); a
    -- publicação passa a exigi-los no cadastro do admin (RN-033, módulo 5).
    peso_g                    integer     NULL CHECK (peso_g > 0),
    embalagem_largura_mm      integer     NULL CHECK (embalagem_largura_mm > 0),
    embalagem_altura_mm       integer     NULL CHECK (embalagem_altura_mm > 0),
    embalagem_profundidade_mm integer     NULL CHECK (embalagem_profundidade_mm > 0),
    peso_embalado_g           integer     NULL CHECK (peso_embalado_g > 0),
    filamento_g               integer     NULL CHECK (filamento_g > 0),
    impressao_min             integer     NULL CHECK (impressao_min > 0),
    max_caracteres            integer     NULL CHECK (max_caracteres BETWEEN 1 AND 60),
    recomendada               boolean     NOT NULL DEFAULT false,
    ativa                     boolean     NOT NULL DEFAULT true,
    ordem                     integer     NOT NULL DEFAULT 0,
    criado_em                 timestamptz NOT NULL DEFAULT now(),
    atualizado_em             timestamptz NOT NULL DEFAULT now(),
    excluido_em               timestamptz NULL,
    -- RN-035: opção de nível diz qual é; opção de tamanho não tem nível.
    CHECK ((tipo = 'NIVEL') = (nivel IS NOT NULL))
);
CREATE INDEX produto_opcao_produto_idx ON produto_opcao (produto_id, ordem) WHERE excluido_em IS NULL;
-- RN-035: no máximo uma opção de cada nível, e por isso no máximo três.
CREATE UNIQUE INDEX produto_opcao_nivel_uq ON produto_opcao (produto_id, nivel) WHERE nivel IS NOT NULL AND excluido_em IS NULL;
-- "Mais escolhido": no máximo uma por produto.
CREATE UNIQUE INDEX produto_opcao_recomendada_uq ON produto_opcao (produto_id) WHERE recomendada AND excluido_em IS NULL;

-- RN-037: materiais do produto, com o acréscimo sobre o preço da opção.
CREATE TABLE produto_material (
    produto_id         uuid    NOT NULL REFERENCES produto (id),
    material_id        uuid    NOT NULL REFERENCES material (id),
    rotulo             text    NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 60),
    dica               text    NOT NULL CHECK (char_length(dica) BETWEEN 1 AND 200),
    acrescimo_centavos bigint  NOT NULL DEFAULT 0 CHECK (acrescimo_centavos >= 0),
    -- O que vem selecionado na página do produto.
    padrao             boolean NOT NULL DEFAULT false,
    ordem              integer NOT NULL DEFAULT 0,
    PRIMARY KEY (produto_id, material_id)
);
CREATE UNIQUE INDEX produto_material_padrao_uq ON produto_material (produto_id) WHERE padrao;
CREATE INDEX produto_material_material_idx ON produto_material (material_id);

CREATE TABLE produto_paleta (
    produto_id uuid    NOT NULL REFERENCES produto (id),
    paleta_id  uuid    NOT NULL REFERENCES paleta (id),
    ordem      integer NOT NULL DEFAULT 0,
    PRIMARY KEY (produto_id, paleta_id)
);
CREATE INDEX produto_paleta_paleta_idx ON produto_paleta (paleta_id);

CREATE TABLE produto_profissao (
    produto_id   uuid NOT NULL REFERENCES produto (id),
    profissao_id uuid NOT NULL REFERENCES profissao (id),
    PRIMARY KEY (produto_id, profissao_id)
);
CREATE INDEX produto_profissao_profissao_idx ON produto_profissao (profissao_id);

-- Ficha técnica da página do produto.
CREATE TABLE produto_especificacao (
    id         uuid    PRIMARY KEY,
    produto_id uuid    NOT NULL REFERENCES produto (id),
    rotulo     text    NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 40),
    valor      text    NOT NULL CHECK (char_length(valor) BETWEEN 1 AND 300),
    ordem      integer NOT NULL DEFAULT 0
);
CREATE INDEX produto_especificacao_produto_idx ON produto_especificacao (produto_id, ordem);

-- Fotos do produto. Enquanto não há foto, a vitrine usa a prévia gerada ou a ilustração.
CREATE TABLE produto_imagem (
    id                uuid        PRIMARY KEY,
    produto_id        uuid        NOT NULL REFERENCES produto (id),
    arquivo_chave     text        NOT NULL CHECK (char_length(arquivo_chave) BETWEEN 1 AND 300),
    -- Acessibilidade: imagem sem descrição não entra.
    texto_alternativo text        NOT NULL CHECK (char_length(texto_alternativo) BETWEEN 1 AND 200),
    ordem             integer     NOT NULL DEFAULT 0,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    excluido_em       timestamptz NULL
);
CREATE INDEX produto_imagem_produto_idx ON produto_imagem (produto_id, ordem) WHERE excluido_em IS NULL;

-- ---------- Kits ----------

-- RN-050: preço próprio, menor que a soma avulsa. A economia é derivada, nunca gravada.
CREATE TABLE kit (
    id               uuid        PRIMARY KEY,
    slug             text        NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
    titulo           text        NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 120),
    chamada          text        NOT NULL CHECK (char_length(chamada) BETWEEN 1 AND 120),
    descricao        text        NOT NULL CHECK (char_length(descricao) BETWEEN 1 AND 2000),
    preco_centavos   bigint      NOT NULL CHECK (preco_centavos > 0),
    paleta_padrao_id uuid        NOT NULL REFERENCES paleta (id),
    dias_producao    integer     NOT NULL CHECK (dias_producao BETWEEN 1 AND 60),
    status           text        NOT NULL DEFAULT 'RASCUNHO' CHECK (status IN ('RASCUNHO', 'ATIVO', 'INATIVO')),
    visivel          boolean     NOT NULL DEFAULT true,
    ordem            integer     NOT NULL DEFAULT 0,
    criado_em        timestamptz NOT NULL DEFAULT now(),
    atualizado_em    timestamptz NOT NULL DEFAULT now(),
    excluido_em      timestamptz NULL
);
CREATE UNIQUE INDEX kit_slug_uq ON kit (slug) WHERE excluido_em IS NULL;

-- A opção define o produto. De 2 a 6 itens por kit (RN-050), conferido no cadastro.
CREATE TABLE kit_item (
    kit_id           uuid    NOT NULL REFERENCES kit (id),
    produto_opcao_id uuid    NOT NULL REFERENCES produto_opcao (id),
    quantidade       integer NOT NULL CHECK (quantidade BETWEEN 1 AND 20),
    ordem            integer NOT NULL DEFAULT 0,
    PRIMARY KEY (kit_id, produto_opcao_id)
);
CREATE INDEX kit_item_opcao_idx ON kit_item (produto_opcao_id);

-- Paletas do kit: só as permitidas em todos os itens, conferido no cadastro.
CREATE TABLE kit_paleta (
    kit_id    uuid    NOT NULL REFERENCES kit (id),
    paleta_id uuid    NOT NULL REFERENCES paleta (id),
    ordem     integer NOT NULL DEFAULT 0,
    PRIMARY KEY (kit_id, paleta_id)
);
