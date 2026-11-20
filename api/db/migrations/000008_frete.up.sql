-- Módulo 6 (carrinho e frete). A cotação passa a ser do servidor (RN-160), e a placa montada
-- ganha embalagem própria, que até aqui só existia na opção do produto do catálogo.

-- A placa montada não tem opção de produto: o tamanho dela é o do formato, e é no formato que
-- fica o pacote que vai para a cotação. Opcional como na opção do produto, até haver os valores
-- medidos (PN-025); o seed preenche com valores provisórios.
ALTER TABLE formato
    ADD COLUMN embalagem_largura_mm      integer NULL CHECK (embalagem_largura_mm > 0),
    ADD COLUMN embalagem_altura_mm       integer NULL CHECK (embalagem_altura_mm > 0),
    ADD COLUMN embalagem_profundidade_mm integer NULL CHECK (embalagem_profundidade_mm > 0),
    ADD COLUMN peso_embalado_g           integer NULL CHECK (peso_embalado_g > 0);

-- RN-160: a cotação fica guardada para o pedido usar o valor que o servidor cotou, e não o que
-- o cliente mandar. Ela nunca muda depois de criada: não tem atualizado_em nem exclusão lógica,
-- e o worker apaga as vencidas há mais de um dia. Visitante também cota, por isso não há
-- ligação com usuário.
CREATE TABLE cotacao_frete (
    id                uuid        PRIMARY KEY,
    cep               text        NOT NULL CHECK (cep ~ '^[0-9]{8}$'),
    -- SHA-256 dos itens cotados, em forma canônica: o pedido confere que são os mesmos.
    itens_hash        text        NOT NULL CHECK (char_length(itens_hash) = 64),
    -- RN-159: o subtotal sobre o qual o frete grátis foi decidido.
    subtotal_centavos bigint      NOT NULL CHECK (subtotal_centavos >= 0),
    opcoes            jsonb       NOT NULL CHECK (jsonb_typeof(opcoes) = 'array'),
    expira_em         timestamptz NOT NULL,
    criado_em         timestamptz NOT NULL DEFAULT now(),
    CHECK (expira_em > criado_em)
);

-- A limpeza do worker procura pelas vencidas.
CREATE INDEX cotacao_frete_expira_em_idx ON cotacao_frete (expira_em);

-- O worker apaga as cotações vencidas; nenhuma outra tabela aponta para elas.
GRANT DELETE ON cotacao_frete TO hb3d_app;
