-- Desfaz a 000007. Falha se houver rascunho sem descrição, sem dias de produção ou com opção
-- sem preço: complete ou exclua esses rascunhos antes de voltar.
REVOKE DELETE ON kit_paleta FROM hb3d_app;
REVOKE DELETE ON kit_item FROM hb3d_app;
REVOKE DELETE ON produto_especificacao FROM hb3d_app;
REVOKE DELETE ON produto_profissao FROM hb3d_app;
REVOKE DELETE ON produto_paleta FROM hb3d_app;
REVOKE DELETE ON produto_material FROM hb3d_app;

ALTER TABLE produto_opcao DROP CONSTRAINT produto_opcao_preco_centavos_check;
ALTER TABLE produto_opcao ADD CONSTRAINT produto_opcao_preco_centavos_check CHECK (preco_centavos > 0);

ALTER TABLE produto DROP CONSTRAINT produto_publicado_completo_check;
ALTER TABLE produto ALTER COLUMN dias_producao SET NOT NULL;
ALTER TABLE produto ALTER COLUMN descricao SET NOT NULL;
