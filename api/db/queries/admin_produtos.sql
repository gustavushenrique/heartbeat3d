-- Cadastro de produtos, kits e profissões no admin (módulo 5). As leituras trazem todos os
-- status, que a loja esconde e o admin precisa ver. Exclusão é lógica (RN-039, RN-153); as
-- listas ligadas ao produto e ao kit são trocadas inteiras dentro da transação do serviço.

-- ---------- Produtos: leitura ----------

-- name: ListarProdutosDoAdmin :many
-- Filtros opcionais. A busca procura no título e no slug, sem acento, e vem escapada do
-- serviço, como na vitrine. Sem índice próprio: o admin tem centenas de produtos, no máximo.
SELECT p.id, p.slug, p.titulo, p.tipo, p.tipo_rotulo, p.ilustracao, p.linhas_previa, p.descricao,
       p.status, p.visivel, p.disponibilidade, p.previsao_texto, p.dias_producao,
       p.publicado_em, p.atualizado_em,
       COALESCE(pai.slug, c.slug)::text AS categoria_slug,
       sub.slug AS subcategoria_slug,
       a.slug AS acabamento_slug,
       pp.slug AS paleta_padrao_slug
FROM produto p
JOIN categoria c ON c.id = p.categoria_id
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
-- A mesma categoria, só quando ela é subcategoria: a coluna sai nula para o produto da raiz.
LEFT JOIN categoria sub ON sub.id = c.id AND c.categoria_pai_id IS NOT NULL
LEFT JOIN acabamento a ON a.id = p.acabamento_id
LEFT JOIN paleta pp ON pp.id = p.paleta_padrao_id
WHERE p.excluido_em IS NULL
  AND (sqlc.narg('status')::text IS NULL OR p.status = sqlc.narg('status'))
  AND (sqlc.narg('tipo')::text IS NULL OR p.tipo = sqlc.narg('tipo'))
  AND (sqlc.narg('categoria')::text IS NULL OR COALESCE(pai.slug, c.slug) = sqlc.narg('categoria'))
  AND (sqlc.narg('disponibilidade')::text IS NULL OR p.disponibilidade = sqlc.narg('disponibilidade'))
  AND (sqlc.narg('visivel')::boolean IS NULL OR p.visivel = sqlc.narg('visivel'))
  -- O link "N produtos" do cadastro de profissões abre a lista já filtrada pela profissão.
  AND (sqlc.narg('profissao')::text IS NULL OR EXISTS (
       SELECT 1 FROM produto_profissao ppf JOIN profissao prf ON prf.id = ppf.profissao_id
       WHERE ppf.produto_id = p.id AND prf.slug = sqlc.narg('profissao')))
  AND (sqlc.narg('busca')::text IS NULL
       OR sem_acento(p.titulo || ' ' || p.slug) LIKE '%' || sem_acento(sqlc.narg('busca')) || '%')
ORDER BY p.atualizado_em DESC, p.titulo;

-- name: ContarProdutosPorStatus :many
-- Os chips de status da lista mostram o catálogo inteiro, sem os outros filtros.
SELECT status, count(*)::int AS quantidade FROM produto
WHERE excluido_em IS NULL
GROUP BY status;

-- name: BuscarProdutoDoAdmin :one
SELECT p.id, p.slug, p.titulo, p.tipo, p.tipo_rotulo, p.ilustracao, p.linhas_previa, p.descricao,
       p.selo, p.status, p.visivel, p.disponibilidade, p.previsao_texto, p.dias_producao, p.ordem,
       p.personalizacao_ativa, p.personalizacao_obrigatoria, p.personalizacao_rotulo,
       p.personalizacao_exemplo, p.personalizacao_modelo, p.personalizacao_padrao,
       p.personalizacao_max_caracteres,
       p.origem_modelo_3d, p.licenca_modelo_3d, p.url_modelo_3d,
       p.publicado_em, p.atualizado_em,
       COALESCE(pai.slug, c.slug)::text AS categoria_slug,
       sub.slug AS subcategoria_slug,
       a.slug AS acabamento_slug,
       pp.slug AS paleta_padrao_slug
FROM produto p
JOIN categoria c ON c.id = p.categoria_id
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
LEFT JOIN categoria sub ON sub.id = c.id AND c.categoria_pai_id IS NOT NULL
LEFT JOIN acabamento a ON a.id = p.acabamento_id
LEFT JOIN paleta pp ON pp.id = p.paleta_padrao_id
WHERE p.id = @id AND p.excluido_em IS NULL;

-- name: TravarProduto :one
-- A trava serializa duas edições do mesmo produto: a segunda vê o resultado da primeira.
SELECT id FROM produto WHERE id = @id AND excluido_em IS NULL FOR UPDATE;

-- name: ListarOpcoesDoAdmin :many
-- Todas as opções, inclusive as inativas: elas continuam nos pedidos antigos e podem voltar.
SELECT id, produto_id, tipo, nivel, nome, descricao, medida_texto, preco_centavos,
       largura_mm, altura_mm, profundidade_mm, peso_g,
       embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g,
       filamento_g, impressao_min, max_caracteres, recomendada, ativa
FROM produto_opcao
WHERE produto_id = ANY(@produto_ids::uuid[]) AND excluido_em IS NULL
ORDER BY produto_id, ordem, criado_em;

-- name: ListarProfissoesDoAdminDosProdutos :many
-- Inclusive as profissões inativas: o editor mostra o que está marcado.
SELECT pp.produto_id, pr.slug
FROM produto_profissao pp
JOIN profissao pr ON pr.id = pp.profissao_id AND pr.excluido_em IS NULL
WHERE pp.produto_id = ANY(@produto_ids::uuid[])
ORDER BY pp.produto_id, pr.ordem, pr.slug;

-- name: KitsQueUsamOProduto :many
SELECT DISTINCT k.id, k.titulo, k.status, k.ordem
FROM kit k
JOIN kit_item ki ON ki.kit_id = k.id
JOIN produto_opcao o ON o.id = ki.produto_opcao_id
WHERE o.produto_id = @produto_id AND k.excluido_em IS NULL
ORDER BY k.ordem, k.titulo;

-- name: SlugsDeProduto :many
-- Inclusive os de produto excluído: o slug pode estar num link já compartilhado.
SELECT slug FROM produto WHERE slug LIKE @prefixo::text || '%';

-- name: CategoriaPorSlugs :one
-- A raiz pelo slug e, quando informada, a subcategoria dentro dela.
SELECT c.id FROM categoria c
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
WHERE c.excluido_em IS NULL
  AND ((sqlc.narg('subcategoria')::text IS NULL AND c.categoria_pai_id IS NULL AND c.slug = @categoria)
       OR (pai.slug = @categoria AND c.slug = sqlc.narg('subcategoria') AND pai.excluido_em IS NULL));

-- name: PaletasPorSlug :many
SELECT id, slug FROM paleta
WHERE slug = ANY(@slugs::text[]) AND excluido_em IS NULL;

-- name: ProfissoesPorSlug :many
SELECT id, slug FROM profissao
WHERE slug = ANY(@slugs::text[]) AND excluido_em IS NULL;

-- ---------- Produtos: escrita ----------

-- name: CriarProduto :exec
-- Nasce em rascunho, visível e disponível, só com o mínimo; o resto vem do editor (RN-030).
INSERT INTO produto (id, slug, titulo, tipo_rotulo, tipo, categoria_id, ordem)
VALUES (@id, @slug, @titulo, @tipo_rotulo, @tipo, @categoria_id,
        (SELECT COALESCE(MAX(ordem), -1) + 1 FROM produto WHERE categoria_id = @categoria_id));

-- name: AtualizarProduto :exec
-- Tudo o que o editor manda, menos o status e a data de publicação, que mudam só por publicar e
-- inativar (RN-033).
UPDATE produto SET
    slug = @slug, titulo = @titulo, tipo_rotulo = @tipo_rotulo, tipo = @tipo,
    ilustracao = sqlc.narg('ilustracao'), categoria_id = @categoria_id,
    descricao = sqlc.narg('descricao'), linhas_previa = @linhas_previa::text[],
    acabamento_id = sqlc.narg('acabamento_id'), paleta_padrao_id = sqlc.narg('paleta_padrao_id'),
    selo = sqlc.narg('selo'), visivel = @visivel, disponibilidade = @disponibilidade,
    previsao_texto = sqlc.narg('previsao_texto'), dias_producao = sqlc.narg('dias_producao'),
    ordem = @ordem,
    personalizacao_ativa = @personalizacao_ativa, personalizacao_obrigatoria = @personalizacao_obrigatoria,
    personalizacao_rotulo = sqlc.narg('personalizacao_rotulo'), personalizacao_exemplo = sqlc.narg('personalizacao_exemplo'),
    personalizacao_modelo = sqlc.narg('personalizacao_modelo'), personalizacao_padrao = sqlc.narg('personalizacao_padrao'),
    personalizacao_max_caracteres = sqlc.narg('personalizacao_max_caracteres'),
    origem_modelo_3d = sqlc.narg('origem_modelo_3d'), licenca_modelo_3d = sqlc.narg('licenca_modelo_3d'),
    url_modelo_3d = sqlc.narg('url_modelo_3d'),
    atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: MudarStatusDoProduto :exec
-- A primeira publicação grava a data, que trava o slug dali em diante (RN-034).
UPDATE produto SET
    status = @status,
    publicado_em = CASE WHEN @status = 'ATIVO' THEN COALESCE(publicado_em, now()) ELSE publicado_em END,
    atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: AtualizarVitrineDoProduto :exec
UPDATE produto SET
    visivel = @visivel, disponibilidade = @disponibilidade, previsao_texto = sqlc.narg('previsao_texto'),
    atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirProduto :execrows
-- Toda leitura, da loja e do admin, filtra excluido_em: o produto some de todo lugar, e os kits
-- que o usavam saem da vitrine (RN-051).
UPDATE produto SET excluido_em = now(), atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: LimparRecomendadas :exec
-- Antes de regravar as opções: o índice único da recomendada não aceita duas nem por um
-- instante, e a troca de uma para outra passaria por esse estado.
UPDATE produto_opcao SET recomendada = false WHERE produto_id = @produto_id AND recomendada;

-- name: CriarOpcao :exec
INSERT INTO produto_opcao (
    id, produto_id, tipo, nivel, nome, descricao, medida_texto, preco_centavos,
    largura_mm, altura_mm, profundidade_mm, peso_g,
    embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g,
    filamento_g, impressao_min, max_caracteres, recomendada, ativa, ordem)
VALUES (
    @id, @produto_id, @tipo, sqlc.narg('nivel'), @nome, sqlc.narg('descricao'), sqlc.narg('medida_texto'), @preco_centavos,
    sqlc.narg('largura_mm'), sqlc.narg('altura_mm'), sqlc.narg('profundidade_mm'), sqlc.narg('peso_g'),
    sqlc.narg('embalagem_largura_mm'), sqlc.narg('embalagem_altura_mm'), sqlc.narg('embalagem_profundidade_mm'), sqlc.narg('peso_embalado_g'),
    sqlc.narg('filamento_g'), sqlc.narg('impressao_min'), sqlc.narg('max_caracteres'), @recomendada, @ativa, @ordem);

-- name: AtualizarOpcao :execrows
-- Zero linhas: a opção não é deste produto, ou já foi excluída.
UPDATE produto_opcao SET
    tipo = @tipo, nivel = sqlc.narg('nivel'), nome = @nome, descricao = sqlc.narg('descricao'),
    medida_texto = sqlc.narg('medida_texto'), preco_centavos = @preco_centavos,
    largura_mm = sqlc.narg('largura_mm'), altura_mm = sqlc.narg('altura_mm'),
    profundidade_mm = sqlc.narg('profundidade_mm'), peso_g = sqlc.narg('peso_g'),
    embalagem_largura_mm = sqlc.narg('embalagem_largura_mm'), embalagem_altura_mm = sqlc.narg('embalagem_altura_mm'),
    embalagem_profundidade_mm = sqlc.narg('embalagem_profundidade_mm'), peso_embalado_g = sqlc.narg('peso_embalado_g'),
    filamento_g = sqlc.narg('filamento_g'), impressao_min = sqlc.narg('impressao_min'),
    max_caracteres = sqlc.narg('max_caracteres'), recomendada = @recomendada, ativa = @ativa, ordem = @ordem,
    atualizado_em = now()
WHERE id = @id AND produto_id = @produto_id AND excluido_em IS NULL;

-- name: OpcoesForaDaListaEmKits :many
-- As opções que a edição tirou e que estão em algum kit: essas não saem (o kit perderia a peça).
SELECT DISTINCT o.nome AS opcao_nome, k.titulo AS kit_titulo
FROM produto_opcao o
JOIN kit_item ki ON ki.produto_opcao_id = o.id
JOIN kit k ON k.id = ki.kit_id AND k.excluido_em IS NULL
WHERE o.produto_id = @produto_id AND o.excluido_em IS NULL AND NOT (o.id = ANY(@mantidas::uuid[]))
ORDER BY o.nome, k.titulo;

-- name: ExcluirOpcoesForaDaLista :exec
-- A opção que saiu da lista sai por exclusão lógica: ela continua nos pedidos antigos (RN-075).
UPDATE produto_opcao SET excluido_em = now(), ativa = false, recomendada = false, atualizado_em = now()
WHERE produto_id = @produto_id AND excluido_em IS NULL AND NOT (id = ANY(@mantidas::uuid[]));

-- name: LimparMateriaisDoProduto :exec
DELETE FROM produto_material WHERE produto_id = @produto_id;

-- name: InserirMaterialDoProduto :exec
INSERT INTO produto_material (produto_id, material_id, rotulo, dica, acrescimo_centavos, padrao, ordem)
VALUES (@produto_id, @material_id, @rotulo, @dica, @acrescimo_centavos, @padrao, @ordem);

-- name: LimparPaletasDoProduto :exec
DELETE FROM produto_paleta WHERE produto_id = @produto_id;

-- name: InserirPaletaDoProduto :exec
INSERT INTO produto_paleta (produto_id, paleta_id, ordem) VALUES (@produto_id, @paleta_id, @ordem);

-- name: LimparProfissoesDoProduto :exec
DELETE FROM produto_profissao WHERE produto_id = @produto_id;

-- name: InserirProfissaoDoProduto :exec
INSERT INTO produto_profissao (produto_id, profissao_id) VALUES (@produto_id, @profissao_id);

-- name: LimparEspecificacoesDoProduto :exec
DELETE FROM produto_especificacao WHERE produto_id = @produto_id;

-- name: InserirEspecificacaoDoProduto :exec
INSERT INTO produto_especificacao (id, produto_id, rotulo, valor, ordem) VALUES (@id, @produto_id, @rotulo, @valor, @ordem);

-- ---------- Kits ----------

-- name: ListarKitsDoAdmin :many
-- Todos os status. A regra dos itens (RN-051) é aplicada no serviço, como na vitrine.
SELECT k.id, k.slug, k.titulo, k.chamada, k.descricao, k.preco_centavos, k.dias_producao,
       k.status, k.visivel, k.ordem, pa.slug AS paleta_padrao_slug
FROM kit k
JOIN paleta pa ON pa.id = k.paleta_padrao_id
WHERE k.excluido_em IS NULL
  AND (sqlc.narg('id')::uuid IS NULL OR k.id = sqlc.narg('id'))
ORDER BY k.ordem, k.titulo;

-- name: TravarKit :one
SELECT id FROM kit WHERE id = @id AND excluido_em IS NULL FOR UPDATE;

-- name: ListarItensDosKitsDoAdmin :many
-- A peça com o estado do produto e da opção, mais o que o editor mostra (rótulo, previsão, prazo).
SELECT ki.kit_id, ki.quantidade,
       o.id AS opcao_id, o.nome AS opcao_nome, o.tipo AS opcao_tipo, o.preco_centavos AS opcao_preco_centavos,
       o.ativa AS opcao_ativa, o.excluido_em AS opcao_excluida_em,
       p.id AS produto_id, p.slug AS produto_slug, p.titulo AS produto_titulo, p.tipo AS produto_tipo,
       p.tipo_rotulo AS produto_tipo_rotulo, p.ilustracao, p.linhas_previa,
       p.status AS produto_status, p.visivel AS produto_visivel,
       p.disponibilidade AS produto_disponibilidade, p.previsao_texto AS produto_previsao_texto,
       p.dias_producao AS produto_dias_producao, p.excluido_em AS produto_excluido_em,
       a.slug AS acabamento_slug, a.nome AS acabamento_nome,
       c.slug AS categoria_slug
FROM kit_item ki
JOIN produto_opcao o ON o.id = ki.produto_opcao_id
JOIN produto p ON p.id = o.produto_id
JOIN categoria c ON c.id = p.categoria_id
LEFT JOIN acabamento a ON a.id = p.acabamento_id
WHERE ki.kit_id = ANY(@kit_ids::uuid[])
ORDER BY ki.kit_id, ki.ordem;

-- name: OpcoesExistentes :many
-- As opções que ainda existem, de produto que ainda existe: só elas entram num kit.
SELECT o.id FROM produto_opcao o
JOIN produto p ON p.id = o.produto_id AND p.excluido_em IS NULL
WHERE o.id = ANY(@ids::uuid[]) AND o.excluido_em IS NULL;

-- name: SlugsDeKit :many
SELECT slug FROM kit WHERE slug LIKE @prefixo::text || '%';

-- name: CriarKit :exec
INSERT INTO kit (id, slug, titulo, chamada, descricao, preco_centavos, paleta_padrao_id, dias_producao, status, visivel, ordem)
VALUES (@id, @slug, @titulo, @chamada, @descricao, @preco_centavos, @paleta_padrao_id, @dias_producao, @status, @visivel, @ordem);

-- name: AtualizarKit :exec
UPDATE kit SET
    titulo = @titulo, chamada = @chamada, descricao = @descricao, preco_centavos = @preco_centavos,
    paleta_padrao_id = @paleta_padrao_id, dias_producao = @dias_producao, status = @status,
    visivel = @visivel, ordem = @ordem, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirKit :execrows
UPDATE kit SET excluido_em = now(), status = 'INATIVO', atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: LimparItensDoKit :exec
DELETE FROM kit_item WHERE kit_id = @kit_id;

-- name: InserirItemDoKit :exec
INSERT INTO kit_item (kit_id, produto_opcao_id, quantidade, ordem) VALUES (@kit_id, @produto_opcao_id, @quantidade, @ordem);

-- name: LimparPaletasDoKit :exec
DELETE FROM kit_paleta WHERE kit_id = @kit_id;

-- name: InserirPaletaDoKit :exec
INSERT INTO kit_paleta (kit_id, paleta_id, ordem) VALUES (@kit_id, @paleta_id, @ordem);

-- ---------- Profissões ----------

-- name: ListarProfissoesDoAdmin :many
-- A contagem é de produtos em qualquer status: a ligação só se faz no editor do produto.
SELECT pr.id, pr.slug, pr.nome, pr.descricao, pr.ordem, pr.ativa,
       (SELECT count(*) FROM produto_profissao pp
        JOIN produto p ON p.id = pp.produto_id AND p.excluido_em IS NULL
        WHERE pp.profissao_id = pr.id)::int AS quantidade_produtos
FROM profissao pr
WHERE pr.excluido_em IS NULL
  AND (sqlc.narg('id')::uuid IS NULL OR pr.id = sqlc.narg('id'))
ORDER BY pr.ordem, pr.nome;

-- name: ProdutosDasProfissoes :many
-- Os produtos de cada profissão pelo nome, para o diálogo de exclusão dizer de onde tirar.
SELECT pp.profissao_id, p.id, p.titulo
FROM produto_profissao pp
JOIN produto p ON p.id = pp.produto_id AND p.excluido_em IS NULL
WHERE pp.profissao_id = ANY(@profissao_ids::uuid[])
ORDER BY p.titulo;

-- name: TravarProfissao :one
SELECT id FROM profissao WHERE id = @id AND excluido_em IS NULL FOR UPDATE;

-- name: CriarProfissao :exec
INSERT INTO profissao (id, slug, nome, descricao, ordem, ativa)
VALUES (@id, @slug, @nome, sqlc.narg('descricao'), @ordem, @ativa);

-- name: AtualizarProfissao :exec
UPDATE profissao SET nome = @nome, descricao = sqlc.narg('descricao'), ordem = @ordem, ativa = @ativa, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirProfissao :execrows
UPDATE profissao SET excluido_em = now(), ativa = false, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;
