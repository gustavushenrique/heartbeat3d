-- PN-031 (decidida em 17/11/2026): um CPF por conta (RN-020).
-- A unicidade fica no banco, e não numa consulta antes de gravar: duas contas salvando o
-- mesmo CPF ao mesmo tempo passariam pela consulta, mas não pelo índice. Conta excluída
-- libera o CPF, como já libera o e-mail. O índice único também serve à busca por CPF da
-- primeira compra (RN-064), que antes usava o usuario_cpf_idx.
DROP INDEX IF EXISTS usuario_cpf_idx;
CREATE UNIQUE INDEX usuario_cpf_uq ON usuario (cpf) WHERE cpf IS NOT NULL AND excluido_em IS NULL;
