-- Leituras públicas do catálogo (módulo 3). A regra de visibilidade vive no WHERE de cada
-- consulta, e não no handler: listas só mostram ATIVO e visível (RN-030, RN-031), e o
-- detalhe aceita o oculto, que continua vendendo pelo link direto (PN-020).

-- name: ListarMateriais :many
SELECT id, slug, nome FROM material
WHERE ativo AND excluido_em IS NULL
ORDER BY ordem, slug;

-- name: ListarCores :many
-- Todas as cores, inclusive as indisponíveis: o hex delas ainda pinta pedidos antigos
-- (RN-040). Quem filtra o que oferecer é a regra de cada tela.
SELECT c.slug, c.nome, c.hex, c.disponivel,
       COALESCE(array_agg(m.slug ORDER BY m.ordem, m.slug) FILTER (WHERE m.id IS NOT NULL), '{}')::text[] AS materiais
FROM cor_filamento c
LEFT JOIN cor_filamento_material cm ON cm.cor_filamento_id = c.id
LEFT JOIN material m ON m.id = cm.material_id AND m.ativo AND m.excluido_em IS NULL
WHERE c.excluido_em IS NULL
GROUP BY c.id
ORDER BY c.ordem, c.slug;

-- name: ListarPaletas :many
SELECT p.slug, p.nome, p.permitida_em_porta,
       base.slug AS cor_base, texto.slug AS cor_texto, destaque.slug AS cor_destaque, realce.slug AS cor_realce
FROM paleta p
JOIN cor_filamento base ON base.id = p.cor_base_id
JOIN cor_filamento texto ON texto.id = p.cor_texto_id
JOIN cor_filamento destaque ON destaque.id = p.cor_destaque_id
JOIN cor_filamento realce ON realce.id = p.cor_realce_id
WHERE p.excluido_em IS NULL
ORDER BY p.ordem, p.slug;

-- name: ListarCategorias :many
-- Árvore inteira, raízes e subcategorias, com a contagem de produtos que a vitrine mostra.
SELECT c.slug, c.nome, c.nome_curto, c.titulo, c.comando, c.descricao, c.ordem,
       pai.slug AS pai_slug,
       (SELECT count(*) FROM produto p
        WHERE p.categoria_id = c.id AND p.status = 'ATIVO' AND p.visivel AND p.excluido_em IS NULL)::int AS quantidade_produtos
FROM categoria c
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
WHERE c.ativa AND c.excluido_em IS NULL
  AND (pai.id IS NULL OR (pai.ativa AND pai.excluido_em IS NULL))
ORDER BY c.ordem, c.slug;

-- name: ListarProfissoes :many
-- Só as que têm produto na vitrine: profissão vazia no menu leva a uma página sem nada.
SELECT pr.slug, pr.nome, pr.descricao, count(p.id)::int AS quantidade_produtos
FROM profissao pr
JOIN produto_profissao pp ON pp.profissao_id = pr.id
JOIN produto p ON p.id = pp.produto_id AND p.status = 'ATIVO' AND p.visivel AND p.excluido_em IS NULL
JOIN categoria c ON c.id = p.categoria_id AND c.ativa AND c.excluido_em IS NULL
WHERE pr.ativa AND pr.excluido_em IS NULL
GROUP BY pr.id
ORDER BY pr.ordem, pr.slug;

-- name: ListarProdutosDaVitrine :many
-- Filtros opcionais: categoria raiz (inclui as subcategorias), subcategoria, profissão e o
-- termo de busca. O termo vem escapado do serviço, porque % e _ digitados pela pessoa não
-- podem virar curinga; acento e maiúscula saem aqui, pela mesma função do índice.
SELECT p.id, p.slug, p.titulo, p.tipo, p.tipo_rotulo, p.ilustracao, p.linhas_previa, p.selo,
       p.disponibilidade, p.previsao_texto,
       COALESCE(pai.slug, c.slug)::text AS categoria_slug,
       sub.slug AS subcategoria_slug,
       a.slug AS acabamento_slug, a.nome AS acabamento_nome,
       pp.slug AS paleta_padrao_slug
FROM produto p
JOIN categoria c ON c.id = p.categoria_id AND c.ativa AND c.excluido_em IS NULL
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
-- A mesma categoria, só quando ela é subcategoria: a coluna sai nula para o produto da raiz.
LEFT JOIN categoria sub ON sub.id = c.id AND c.categoria_pai_id IS NOT NULL
LEFT JOIN acabamento a ON a.id = p.acabamento_id
LEFT JOIN paleta pp ON pp.id = p.paleta_padrao_id
WHERE p.status = 'ATIVO' AND p.visivel AND p.excluido_em IS NULL
  AND (pai.id IS NULL OR (pai.ativa AND pai.excluido_em IS NULL))
  AND (sqlc.narg('categoria')::text IS NULL OR COALESCE(pai.slug, c.slug) = sqlc.narg('categoria'))
  AND (sqlc.narg('subcategoria')::text IS NULL OR (pai.id IS NOT NULL AND c.slug = sqlc.narg('subcategoria')))
  AND (sqlc.narg('profissao')::text IS NULL OR EXISTS (
        SELECT 1 FROM produto_profissao x JOIN profissao pr ON pr.id = x.profissao_id
        WHERE x.produto_id = p.id AND pr.slug = sqlc.narg('profissao') AND pr.ativa AND pr.excluido_em IS NULL))
  AND (sqlc.narg('busca')::text IS NULL
       OR texto_de_busca(p.titulo, p.tipo_rotulo, p.linhas_previa) LIKE '%' || sem_acento(sqlc.narg('busca')) || '%')
ORDER BY COALESCE(pai.ordem, c.ordem), c.ordem, p.ordem, p.titulo;

-- name: BuscarProdutoPorSlug :one
-- RN-030: rascunho, inativo e excluído não existem para a loja. RN-031: o oculto existe.
SELECT p.id, p.slug, p.titulo, p.tipo, p.tipo_rotulo, p.ilustracao, p.linhas_previa, p.selo,
       p.disponibilidade, p.previsao_texto, p.descricao, p.dias_producao,
       p.personalizacao_ativa, p.personalizacao_obrigatoria, p.personalizacao_rotulo,
       p.personalizacao_exemplo, p.personalizacao_modelo, p.personalizacao_padrao,
       p.personalizacao_max_caracteres,
       COALESCE(pai.slug, c.slug)::text AS categoria_slug,
       sub.slug AS subcategoria_slug,
       a.slug AS acabamento_slug, a.nome AS acabamento_nome,
       pp.slug AS paleta_padrao_slug
FROM produto p
JOIN categoria c ON c.id = p.categoria_id
LEFT JOIN categoria pai ON pai.id = c.categoria_pai_id
-- A mesma categoria, só quando ela é subcategoria: a coluna sai nula para o produto da raiz.
LEFT JOIN categoria sub ON sub.id = c.id AND c.categoria_pai_id IS NOT NULL
LEFT JOIN acabamento a ON a.id = p.acabamento_id
LEFT JOIN paleta pp ON pp.id = p.paleta_padrao_id
WHERE p.slug = @slug AND p.status = 'ATIVO' AND p.excluido_em IS NULL;

-- name: ListarOpcoesDosProdutos :many
SELECT o.id, o.produto_id, o.tipo, o.nivel, o.nome, o.descricao, o.medida_texto, o.preco_centavos,
       o.largura_mm, o.altura_mm, o.max_caracteres, o.recomendada
FROM produto_opcao o
WHERE o.produto_id = ANY(@produto_ids::uuid[]) AND o.ativa AND o.excluido_em IS NULL
ORDER BY o.produto_id, o.ordem, o.preco_centavos;

-- name: ListarMateriaisDosProdutos :many
SELECT pm.produto_id, m.slug, m.nome, pm.rotulo, pm.dica, pm.acrescimo_centavos, pm.padrao
FROM produto_material pm
JOIN material m ON m.id = pm.material_id AND m.ativo AND m.excluido_em IS NULL
WHERE pm.produto_id = ANY(@produto_ids::uuid[])
ORDER BY pm.produto_id, pm.ordem, m.ordem;

-- name: ListarPaletasDosProdutos :many
SELECT pp.produto_id, pa.slug
FROM produto_paleta pp
JOIN paleta pa ON pa.id = pp.paleta_id AND pa.excluido_em IS NULL
WHERE pp.produto_id = ANY(@produto_ids::uuid[])
ORDER BY pp.produto_id, pp.ordem, pa.ordem;

-- name: ListarProfissoesDosProdutos :many
SELECT pp.produto_id, pr.slug
FROM produto_profissao pp
JOIN profissao pr ON pr.id = pp.profissao_id AND pr.ativa AND pr.excluido_em IS NULL
WHERE pp.produto_id = ANY(@produto_ids::uuid[])
ORDER BY pp.produto_id, pr.ordem, pr.slug;

-- name: ListarEspecificacoesDoProduto :many
SELECT rotulo, valor FROM produto_especificacao
WHERE produto_id = @produto_id
ORDER BY ordem, rotulo;

-- name: BuscarConfiguracaoDoMontador :one
SELECT mc.preco_base_centavos, mc.dias_producao, mc.frase_propria_max_linhas, mc.frase_propria_max_caracteres,
       f.slug AS formato_slug, a.slug AS acabamento_slug, m.slug AS material_slug,
       cb.slug AS cor_base_slug, ct.slug AS cor_texto_slug, cd.slug AS cor_destaque_slug,
       fr.slug AS frase_slug
FROM montador_configuracao mc
JOIN formato f ON f.id = mc.formato_padrao_id
JOIN acabamento a ON a.id = mc.acabamento_padrao_id
JOIN material m ON m.id = mc.material_padrao_id
JOIN cor_filamento cb ON cb.id = mc.cor_base_padrao_id
JOIN cor_filamento ct ON ct.id = mc.cor_texto_padrao_id
JOIN cor_filamento cd ON cd.id = mc.cor_destaque_padrao_id
JOIN frase_pronta fr ON fr.id = mc.frase_padrao_id
WHERE mc.id = 1;

-- name: ListarFormatosDisponiveis :many
SELECT slug, nome, largura_mm, altura_mm, arredondado, max_linhas, max_caracteres_linha, acrescimo_centavos
FROM formato
WHERE disponivel AND excluido_em IS NULL
ORDER BY ordem, slug;

-- name: ListarAcabamentosDisponiveis :many
SELECT slug, nome, dica, acrescimo_centavos
FROM acabamento
WHERE disponivel AND excluido_em IS NULL
ORDER BY ordem, slug;

-- name: ListarMateriaisDoMontador :many
SELECT m.slug, m.nome, mm.rotulo, mm.dica, mm.acrescimo_centavos
FROM montador_material mm
JOIN material m ON m.id = mm.material_id AND m.ativo AND m.excluido_em IS NULL
ORDER BY mm.ordem, m.ordem;

-- name: ListarFrasesProntas :many
SELECT slug, grupo, linhas
FROM frase_pronta
WHERE ativa AND excluido_em IS NULL
ORDER BY ordem, slug;

-- name: ListarKits :many
-- Kits ATIVO, sem excluir. O filtro de visível fica com o chamador: a lista exige, o detalhe
-- não (mesma semântica do produto). A regra dos itens (RN-051) é conferida no serviço, sobre
-- os itens lidos em ListarItensDosKits, para a lista e o detalhe aplicarem a mesma conta.
SELECT k.id, k.slug, k.titulo, k.chamada, k.descricao, k.preco_centavos, k.dias_producao, k.visivel,
       pa.slug AS paleta_padrao_slug
FROM kit k
JOIN paleta pa ON pa.id = k.paleta_padrao_id
WHERE k.status = 'ATIVO' AND k.excluido_em IS NULL
  AND (sqlc.narg('slug')::text IS NULL OR k.slug = sqlc.narg('slug'))
ORDER BY k.ordem, k.slug;

-- name: ListarItensDosKits :many
-- Cada item traz o estado do produto e da opção: o serviço decide se o kit vende (RN-051).
SELECT ki.kit_id, ki.quantidade,
       o.id AS opcao_id, o.nome AS opcao_nome, o.tipo AS opcao_tipo, o.preco_centavos AS opcao_preco_centavos,
       o.ativa AS opcao_ativa, o.excluido_em AS opcao_excluida_em,
       p.id AS produto_id, p.slug AS produto_slug, p.titulo AS produto_titulo, p.tipo AS produto_tipo,
       p.ilustracao, p.linhas_previa, p.status AS produto_status, p.visivel AS produto_visivel,
       p.disponibilidade AS produto_disponibilidade, p.excluido_em AS produto_excluido_em,
       a.slug AS acabamento_slug, a.nome AS acabamento_nome,
       -- A categoria direta da peça: placa de porta restringe a paleta do kit (RN-038).
       c.slug AS categoria_slug
FROM kit_item ki
JOIN produto_opcao o ON o.id = ki.produto_opcao_id
JOIN produto p ON p.id = o.produto_id
JOIN categoria c ON c.id = p.categoria_id
LEFT JOIN acabamento a ON a.id = p.acabamento_id
WHERE ki.kit_id = ANY(@kit_ids::uuid[])
ORDER BY ki.kit_id, ki.ordem;

-- name: ListarPaletasDosKits :many
SELECT kp.kit_id, pa.slug
FROM kit_paleta kp
JOIN paleta pa ON pa.id = kp.paleta_id AND pa.excluido_em IS NULL
WHERE kp.kit_id = ANY(@kit_ids::uuid[])
ORDER BY kp.kit_id, kp.ordem, pa.ordem;
