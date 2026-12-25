-- Desfaz a 000017. Só para o desenvolvimento: o andamento da impressão e as contestações se perdem.
DROP TABLE contestacao;
ALTER TABLE configuracao_loja DROP COLUMN prazo_base_dias, DROP COLUMN pecas_por_dia;
DROP INDEX pedido_item_nao_impresso_idx;
ALTER TABLE pedido_item DROP CONSTRAINT pedido_item_impresso_check, DROP COLUMN impresso_por, DROP COLUMN impresso_em;
