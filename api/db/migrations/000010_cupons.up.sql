-- Módulo 7.2 (cupons, RN-060 a RN-069). O desconto é sempre calculado no servidor; o banco guarda
-- o cadastro, o escopo e cada uso, reservado no pedido e confirmado no pagamento.

CREATE TABLE cupom (
    id                       uuid         PRIMARY KEY,
    -- RN-060: letras, números e hífen; citext para "natal15" e "NATAL15" serem o mesmo cupom.
    codigo                   citext       NOT NULL CHECK (codigo ~ '^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$' AND char_length(codigo) BETWEEN 3 AND 40),
    descricao                text         NOT NULL CHECK (char_length(descricao) BETWEEN 1 AND 200),
    texto_destaque           text         NULL CHECK (char_length(texto_destaque) BETWEEN 1 AND 80),
    tipo                     text         NOT NULL CHECK (tipo IN ('PERCENTUAL', 'VALOR_FIXO', 'FRETE_GRATIS')),
    -- Percentual com duas casas (15,00%), nunca float.
    percentual               numeric(5,2) NULL CHECK (percentual > 0 AND percentual <= 100),
    valor_centavos           bigint       NULL CHECK (valor_centavos > 0),
    desconto_maximo_centavos bigint       NULL CHECK (desconto_maximo_centavos > 0),
    aplicacao                text         NOT NULL CHECK (aplicacao IN ('CODIGO', 'AUTOMATICA')),
    escopo                   text         NOT NULL CHECK (escopo IN ('PEDIDO', 'PRODUTOS', 'CATEGORIAS')),
    valor_minimo_centavos    bigint       NULL CHECK (valor_minimo_centavos > 0),
    limite_usos_total        integer      NULL CHECK (limite_usos_total > 0),
    limite_usos_cliente      integer      NULL CHECK (limite_usos_cliente > 0),
    so_primeira_compra       boolean      NOT NULL DEFAULT false,
    aceita_kit               boolean      NOT NULL DEFAULT false,
    destacar_no_produto      boolean      NOT NULL DEFAULT false,
    -- Dias inteiros em America/Sao_Paulo (docs/base/conventions.md).
    valido_de                date         NOT NULL,
    valido_ate               date         NULL,
    ativo                    boolean      NOT NULL DEFAULT true,
    criado_em                timestamptz  NOT NULL DEFAULT now(),
    atualizado_em            timestamptz  NOT NULL DEFAULT now(),
    excluido_em              timestamptz  NULL,

    -- O valor acompanha o tipo.
    CHECK ((tipo = 'PERCENTUAL') = (percentual IS NOT NULL)),
    CHECK ((tipo = 'VALOR_FIXO') = (valor_centavos IS NOT NULL)),
    CHECK (desconto_maximo_centavos IS NULL OR tipo = 'PERCENTUAL'),
    CHECK (valido_ate IS NULL OR valido_ate >= valido_de),
    -- RN-065 (PN-042): automático só existe para a primeira compra; ninguém cria por engano um
    -- desconto permanente na loja toda.
    CHECK (aplicacao = 'CODIGO' OR so_primeira_compra),
    -- O destaque mostra o código na página do produto: só cupom por código, e com o texto.
    CHECK (NOT destacar_no_produto OR (aplicacao = 'CODIGO' AND texto_destaque IS NOT NULL))
);

CREATE UNIQUE INDEX cupom_codigo_uq ON cupom (codigo) WHERE excluido_em IS NULL;
-- Os automáticos ativos são lidos a cada cálculo de carrinho.
CREATE INDEX cupom_automatico_idx ON cupom (aplicacao, ativo) WHERE excluido_em IS NULL;

-- RN-061: o escopo restrito. A edição troca as listas inteiras.
CREATE TABLE cupom_produto (
    cupom_id   uuid NOT NULL REFERENCES cupom (id),
    produto_id uuid NOT NULL REFERENCES produto (id),
    PRIMARY KEY (cupom_id, produto_id)
);

CREATE TABLE cupom_categoria (
    cupom_id     uuid NOT NULL REFERENCES cupom (id),
    categoria_id uuid NOT NULL REFERENCES categoria (id),
    PRIMARY KEY (cupom_id, categoria_id)
);

GRANT DELETE ON cupom_produto TO hb3d_app;
GRANT DELETE ON cupom_categoria TO hb3d_app;

-- RN-063 e RN-069: cada uso. A contagem dos limites soma os reservados e os confirmados.
CREATE TABLE cupom_uso (
    id                uuid        PRIMARY KEY,
    cupom_id          uuid        NOT NULL REFERENCES cupom (id),
    -- RN-066: um cupom por pedido.
    pedido_id         uuid        NOT NULL REFERENCES pedido (id),
    usuario_id        uuid        NOT NULL REFERENCES usuario (id),
    -- O CPF do pedido: trocar de e-mail não renova o limite (RN-063).
    cpf               text        NOT NULL CHECK (cpf ~ '^[0-9]{11}$'),
    desconto_centavos bigint      NOT NULL CHECK (desconto_centavos >= 0),
    situacao          text        NOT NULL CHECK (situacao IN ('RESERVADO', 'CONFIRMADO', 'LIBERADO')),
    -- TODO(decisão): o prazo da reserva acompanha o do pagamento (PN-061, módulo 8). Até lá, a
    -- reserva dura enquanto o pedido aguarda pagamento, e a coluna fica nula.
    reservado_ate     timestamptz NULL,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    atualizado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX cupom_uso_pedido_uq ON cupom_uso (pedido_id);
CREATE INDEX cupom_uso_cupom_idx ON cupom_uso (cupom_id, situacao);
CREATE INDEX cupom_uso_usuario_idx ON cupom_uso (cupom_id, usuario_id);
CREATE INDEX cupom_uso_cpf_idx ON cupom_uso (cupom_id, cpf);

-- O pedido guarda o código do cupom aplicado, como cópia (RN-075): o cadastro pode mudar depois.
ALTER TABLE pedido ADD COLUMN cupom_codigo text NULL;
