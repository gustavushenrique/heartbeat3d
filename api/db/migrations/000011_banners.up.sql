-- Entrega 7.3 (banners da home, RN-170 a RN-175). O banco guarda o cadastro; o que está no ar,
-- com o produto e o cupom resolvidos, é decidido pelo serviço a cada leitura da home.

CREATE TABLE banner (
    id            uuid        PRIMARY KEY,
    -- O título aceita quebra de linha ("Seu quarto,\nversão 2.0.").
    titulo        text        NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 80),
    chamada       text        NULL CHECK (char_length(chamada) BETWEEN 1 AND 60),
    texto         text        NULL CHECK (char_length(texto) BETWEEN 1 AND 240),
    -- Só os tokens da marca: o banner nunca traz cor própria.
    fundo         text        NOT NULL DEFAULT 'CLARO' CHECK (fundo IN ('CLARO', 'MARINHO', 'VERDE', 'ESCURO')),
    -- RN-171: destino como tipo e slug, nunca URL; a API monta o caminho.
    botao_rotulo  text        NOT NULL CHECK (char_length(botao_rotulo) BETWEEN 1 AND 30),
    botao_destino text        NOT NULL CHECK (botao_destino IN ('CATALOGO', 'CATEGORIA', 'PRODUTO', 'KITS', 'KIT', 'MONTADOR')),
    botao_ref     text        NULL CHECK (char_length(botao_ref) BETWEEN 1 AND 120),
    botao2_rotulo  text       NULL CHECK (char_length(botao2_rotulo) BETWEEN 1 AND 30),
    botao2_destino text       NULL CHECK (botao2_destino IN ('CATALOGO', 'CATEGORIA', 'PRODUTO', 'KITS', 'KIT', 'MONTADOR')),
    botao2_ref     text       NULL CHECK (char_length(botao2_ref) BETWEEN 1 AND 120),
    -- RN-172: o produto do visual; as linhas próprias substituem as do produto na prévia.
    produto_id    uuid        NULL REFERENCES produto (id),
    linhas_previa text[]      NULL CHECK (cardinality(linhas_previa) BETWEEN 1 AND 6),
    legenda       text        NULL CHECK (char_length(legenda) BETWEEN 1 AND 120),
    -- RN-173: o cupom anunciado; código e desconto vêm do cadastro dele.
    cupom_id      uuid        NULL REFERENCES cupom (id),
    -- Dias inteiros em America/Sao_Paulo (docs/base/conventions.md).
    valido_de     date        NOT NULL,
    valido_ate    date        NULL,
    ativo         boolean     NOT NULL DEFAULT true,
    ordem         integer     NOT NULL DEFAULT 0,
    criado_em     timestamptz NOT NULL DEFAULT now(),
    atualizado_em timestamptz NOT NULL DEFAULT now(),
    excluido_em   timestamptz NULL,

    -- O slug acompanha exatamente os destinos que apontam para um item da vitrine.
    CHECK ((botao_destino IN ('CATEGORIA', 'PRODUTO', 'KIT')) = (botao_ref IS NOT NULL)),
    -- O segundo botão vem inteiro ou não vem.
    CHECK ((botao2_rotulo IS NULL) = (botao2_destino IS NULL)),
    CHECK (botao2_destino IS NOT NULL OR botao2_ref IS NULL),
    CHECK (botao2_destino IS NULL OR (botao2_destino IN ('CATEGORIA', 'PRODUTO', 'KIT')) = (botao2_ref IS NOT NULL)),
    -- Linhas e legenda descrevem a prévia do produto: sem produto, não há prévia.
    CHECK (produto_id IS NOT NULL OR (linhas_previa IS NULL AND legenda IS NULL)),
    CHECK (valido_ate IS NULL OR valido_ate >= valido_de)
);

-- A home lê os ativos na ordem a cada visita.
CREATE INDEX banner_ativo_ordem_idx ON banner (ativo, ordem) WHERE excluido_em IS NULL;
