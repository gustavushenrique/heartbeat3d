-- Volta ao índice comum do módulo 1, que aceitava o mesmo CPF em várias contas.
DROP INDEX IF EXISTS usuario_cpf_uq;
CREATE INDEX usuario_cpf_idx ON usuario (cpf) WHERE cpf IS NOT NULL;
