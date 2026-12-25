-- Produção (módulo 9.3): o andamento da impressão por item (RN-090, RN-179), a capacidade e o prazo
-- base da fila na configuração da loja (RN-091) e a contestação do cartão registrada no pedido
-- (RN-089).

-- RN-179: cada item é marcado como impresso na fila de impressão. Quem marcou fica gravado, como
-- nas outras ações do admin; os dois andam juntos.
ALTER TABLE pedido_item
    ADD COLUMN impresso_em  timestamptz NULL,
    ADD COLUMN impresso_por uuid        NULL REFERENCES usuario (id),
    ADD CONSTRAINT pedido_item_impresso_check CHECK ((impresso_em IS NULL) = (impresso_por IS NULL));

-- Os lotes (RN-090) e a fila pública (RN-092) procuram os itens ainda não impressos.
CREATE INDEX pedido_item_nao_impresso_idx ON pedido_item (pedido_id) WHERE impresso_em IS NULL;

-- RN-091: a capacidade e o prazo base começam provisórios (PN-002) e o admin edita.
ALTER TABLE configuracao_loja
    ADD COLUMN pecas_por_dia   integer NOT NULL DEFAULT 6 CHECK (pecas_por_dia BETWEEN 1 AND 500),
    ADD COLUMN prazo_base_dias integer NOT NULL DEFAULT 3 CHECK (prazo_base_dias BETWEEN 1 AND 60);

-- RN-089: uma linha por contestação. O gateway pode avisar a mesma mais de uma vez, e o índice
-- único é o que impede o registro repetido.
CREATE TABLE contestacao (
    id             uuid        PRIMARY KEY,
    pedido_id      uuid        NOT NULL REFERENCES pedido (id),
    pagamento_id   uuid        NOT NULL REFERENCES pagamento (id),
    gateway        text        NOT NULL CHECK (gateway IN ('MERCADOPAGO')),
    contestacao_id text        NOT NULL CHECK (char_length(contestacao_id) BETWEEN 1 AND 100),
    aberta_em      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contestacao_uq ON contestacao (gateway, contestacao_id);
CREATE INDEX contestacao_pedido_idx ON contestacao (pedido_id);
-- A contestação é fato do gateway: não muda depois de registrada.
REVOKE UPDATE ON contestacao FROM hb3d_app;
