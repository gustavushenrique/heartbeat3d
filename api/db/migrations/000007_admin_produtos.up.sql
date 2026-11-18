-- Módulo 5 (admin: cadastro de produtos, kits e profissões). As tabelas são do módulo 3; aqui
-- ficam o que o cadastro precisa para existir.

-- O produto nasce em rascunho só com título, tipo e categoria, e é completado no editor. A
-- descrição, os dias de produção e o preço da opção podem faltar enquanto ele é rascunho, e
-- passam a ser exigidos para publicar (RN-033). O banco garante o mínimo de quem já foi
-- publicado; o resto da conferência é do domínio, que devolve todos os campos de uma vez.
ALTER TABLE produto ALTER COLUMN descricao DROP NOT NULL;
ALTER TABLE produto ALTER COLUMN dias_producao DROP NOT NULL;
ALTER TABLE produto ADD CONSTRAINT produto_publicado_completo_check
    CHECK (status = 'RASCUNHO' OR (descricao IS NOT NULL AND dias_producao IS NOT NULL));

-- Opção sem preço só existe em rascunho, como as três de Essencial, Padrão e Premium, que o
-- editor cria vazias. Opção ativa de produto publicado com preço zero é recusada pelo domínio
-- (RN-033): o servidor nunca vende por R$ 0,00.
ALTER TABLE produto_opcao DROP CONSTRAINT produto_opcao_preco_centavos_check;
ALTER TABLE produto_opcao ADD CONSTRAINT produto_opcao_preco_centavos_check CHECK (preco_centavos >= 0);

-- A edição troca as listas inteiras de materiais, paletas, profissões e ficha técnica do
-- produto, e de itens e paletas do kit. São tabelas de ligação sem histórico próprio (o
-- histórico fica em evento_auditoria), como as do módulo 4. Produto, opção, kit e profissão
-- continuam sem DELETE: saem por exclusão lógica (RN-039, RN-153).
GRANT DELETE ON produto_material TO hb3d_app;
GRANT DELETE ON produto_paleta TO hb3d_app;
GRANT DELETE ON produto_profissao TO hb3d_app;
GRANT DELETE ON produto_especificacao TO hb3d_app;
GRANT DELETE ON kit_item TO hb3d_app;
GRANT DELETE ON kit_paleta TO hb3d_app;
