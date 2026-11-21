-- Cadastro de personalização no admin (módulo 4): cores, formatos, acabamentos, paletas e o
-- montador. As leituras trazem também os indisponíveis, que a loja esconde e o admin precisa
-- ver. Exclusão é lógica (RN-041, RN-153), e o item em uso é conferido antes (RN-041, RN-049).

-- ---------- Materiais ----------

-- name: MateriaisPorSlug :many
SELECT id, slug FROM material
WHERE slug = ANY(@slugs::text[]) AND ativo AND excluido_em IS NULL;

-- ---------- Cores ----------

-- name: ListarCoresDoAdmin :many
SELECT c.id, c.slug, c.nome, c.hex, c.disponivel,
       COALESCE(array_agg(m.slug ORDER BY m.ordem, m.slug) FILTER (WHERE m.id IS NOT NULL), '{}')::text[] AS materiais
FROM cor_filamento c
LEFT JOIN cor_filamento_material cm ON cm.cor_filamento_id = c.id
LEFT JOIN material m ON m.id = cm.material_id AND m.excluido_em IS NULL
WHERE c.excluido_em IS NULL
GROUP BY c.id
ORDER BY c.ordem, c.slug;

-- name: BuscarCorParaAlterar :one
-- A trava serializa duas edições da mesma cor: a segunda vê o resultado da primeira.
SELECT id, slug, nome, hex, disponivel FROM cor_filamento
WHERE id = @id AND excluido_em IS NULL
FOR UPDATE;

-- name: MateriaisDaCor :many
SELECT m.slug FROM cor_filamento_material cm
JOIN material m ON m.id = cm.material_id
WHERE cm.cor_filamento_id = @cor_id
ORDER BY m.ordem, m.slug;

-- name: CriarCor :exec
INSERT INTO cor_filamento (id, slug, nome, hex, disponivel, ordem)
VALUES (@id, @slug, @nome, @hex, @disponivel,
        (SELECT COALESCE(MAX(ordem), -1) + 1 FROM cor_filamento));

-- name: AtualizarCor :exec
UPDATE cor_filamento
SET nome = @nome, hex = @hex, disponivel = @disponivel, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: LimparMateriaisDaCor :exec
DELETE FROM cor_filamento_material WHERE cor_filamento_id = @cor_id;

-- name: LigarMaterialDaCor :exec
INSERT INTO cor_filamento_material (cor_filamento_id, material_id) VALUES (@cor_id, @material_id);

-- name: ExcluirCor :execrows
-- Fica indisponível também: um item excluído nunca volta a aparecer por engano.
UPDATE cor_filamento SET excluido_em = now(), disponivel = false, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: PaletasQueUsamACor :many
SELECT nome FROM paleta
WHERE excluido_em IS NULL
  AND @cor_id::uuid IN (cor_base_id, cor_texto_id, cor_destaque_id, cor_realce_id)
ORDER BY ordem, slug;

-- name: MontadorUsaACor :one
SELECT EXISTS (
  SELECT 1 FROM montador_configuracao
  WHERE @cor_id::uuid IN (cor_base_padrao_id, cor_texto_padrao_id, cor_destaque_padrao_id)
)::bool AS usa;

-- name: CoresPorSlug :many
SELECT id, slug, disponivel FROM cor_filamento
WHERE slug = ANY(@slugs::text[]) AND excluido_em IS NULL;

-- ---------- Formatos ----------

-- name: ListarFormatosDoAdmin :many
SELECT id, slug, nome, largura_mm, altura_mm, arredondado, max_linhas, max_caracteres_linha, acrescimo_centavos, disponivel
FROM formato
WHERE excluido_em IS NULL
ORDER BY ordem, slug;

-- name: BuscarFormatoParaAlterar :one
SELECT id, slug, nome, largura_mm, altura_mm, arredondado, max_linhas, max_caracteres_linha, acrescimo_centavos, disponivel
FROM formato
WHERE id = @id AND excluido_em IS NULL
FOR UPDATE;

-- name: CriarFormato :exec
INSERT INTO formato (id, slug, nome, largura_mm, altura_mm, arredondado, max_linhas, max_caracteres_linha, acrescimo_centavos, disponivel, ordem)
VALUES (@id, @slug, @nome, @largura_mm, @altura_mm, @arredondado, @max_linhas, @max_caracteres_linha, @acrescimo_centavos, @disponivel,
        (SELECT COALESCE(MAX(ordem), -1) + 1 FROM formato));

-- name: AtualizarFormato :exec
UPDATE formato
SET nome = @nome, largura_mm = @largura_mm, altura_mm = @altura_mm, arredondado = @arredondado,
    max_linhas = @max_linhas, max_caracteres_linha = @max_caracteres_linha,
    acrescimo_centavos = @acrescimo_centavos, disponivel = @disponivel, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirFormato :execrows
UPDATE formato SET excluido_em = now(), disponivel = false, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: MontadorUsaOFormato :one
SELECT EXISTS (SELECT 1 FROM montador_configuracao WHERE formato_padrao_id = @formato_id::uuid)::bool AS usa;

-- name: FormatoPorSlug :one
SELECT id, disponivel FROM formato WHERE slug = @slug AND excluido_em IS NULL;

-- ---------- Acabamentos ----------

-- name: ListarAcabamentosDoAdmin :many
SELECT id, slug, nome, dica, acrescimo_centavos, disponivel
FROM acabamento
WHERE excluido_em IS NULL
ORDER BY ordem, slug;

-- name: BuscarAcabamentoParaAlterar :one
SELECT id, slug, nome, dica, acrescimo_centavos, disponivel
FROM acabamento
WHERE id = @id AND excluido_em IS NULL
FOR UPDATE;

-- name: CriarAcabamento :exec
INSERT INTO acabamento (id, slug, nome, dica, acrescimo_centavos, disponivel, ordem)
VALUES (@id, @slug, @nome, @dica, @acrescimo_centavos, @disponivel,
        (SELECT COALESCE(MAX(ordem), -1) + 1 FROM acabamento));

-- name: AtualizarAcabamento :exec
UPDATE acabamento
SET nome = @nome, dica = @dica, acrescimo_centavos = @acrescimo_centavos, disponivel = @disponivel, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirAcabamento :execrows
UPDATE acabamento SET excluido_em = now(), disponivel = false, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: UsoDoAcabamento :one
-- Produtos que têm este acabamento fixo (RN-036) e se ele é o padrão do montador.
SELECT (SELECT count(*) FROM produto WHERE acabamento_id = @acabamento_id::uuid AND excluido_em IS NULL)::int AS produtos,
       EXISTS (SELECT 1 FROM montador_configuracao WHERE acabamento_padrao_id = @acabamento_id::uuid)::bool AS montador;

-- name: ProdutosComOAcabamento :many
-- Os produtos pelo nome, para o diálogo de exclusão dizer de onde tirar o acabamento.
SELECT id, titulo FROM produto
WHERE acabamento_id = @acabamento_id::uuid AND excluido_em IS NULL
ORDER BY titulo;

-- name: AcabamentoPorSlug :one
SELECT id, disponivel FROM acabamento WHERE slug = @slug AND excluido_em IS NULL;

-- ---------- Paletas ----------

-- name: ListarPaletasDoAdmin :many
SELECT p.id, p.slug, p.nome, p.permitida_em_porta,
       base.slug AS cor_base, texto.slug AS cor_texto, destaque.slug AS cor_destaque, realce.slug AS cor_realce
FROM paleta p
JOIN cor_filamento base ON base.id = p.cor_base_id
JOIN cor_filamento texto ON texto.id = p.cor_texto_id
JOIN cor_filamento destaque ON destaque.id = p.cor_destaque_id
JOIN cor_filamento realce ON realce.id = p.cor_realce_id
WHERE p.excluido_em IS NULL
ORDER BY p.ordem, p.slug;

-- name: BuscarPaletaParaAlterar :one
SELECT p.id, p.slug, p.nome, p.permitida_em_porta,
       base.slug AS cor_base, texto.slug AS cor_texto, destaque.slug AS cor_destaque, realce.slug AS cor_realce
FROM paleta p
JOIN cor_filamento base ON base.id = p.cor_base_id
JOIN cor_filamento texto ON texto.id = p.cor_texto_id
JOIN cor_filamento destaque ON destaque.id = p.cor_destaque_id
JOIN cor_filamento realce ON realce.id = p.cor_realce_id
WHERE p.id = @id AND p.excluido_em IS NULL
FOR UPDATE OF p;

-- name: CriarPaleta :exec
INSERT INTO paleta (id, slug, nome, cor_base_id, cor_texto_id, cor_destaque_id, cor_realce_id, permitida_em_porta, ordem)
VALUES (@id, @slug, @nome, @cor_base_id, @cor_texto_id, @cor_destaque_id, @cor_realce_id, @permitida_em_porta,
        (SELECT COALESCE(MAX(ordem), -1) + 1 FROM paleta));

-- name: AtualizarPaleta :exec
UPDATE paleta
SET nome = @nome, cor_base_id = @cor_base_id, cor_texto_id = @cor_texto_id, cor_destaque_id = @cor_destaque_id,
    cor_realce_id = @cor_realce_id, permitida_em_porta = @permitida_em_porta, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirPaleta :execrows
UPDATE paleta SET excluido_em = now(), atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: UsoDaPaleta :one
-- Produtos e kits que oferecem a paleta ou a têm como padrão (RN-049).
SELECT (SELECT count(DISTINCT p.id) FROM produto p
        LEFT JOIN produto_paleta pp ON pp.produto_id = p.id AND pp.paleta_id = @paleta_id::uuid
        WHERE p.excluido_em IS NULL AND (pp.paleta_id IS NOT NULL OR p.paleta_padrao_id = @paleta_id::uuid))::int AS produtos,
       (SELECT count(DISTINCT k.id) FROM kit k
        LEFT JOIN kit_paleta kp ON kp.kit_id = k.id AND kp.paleta_id = @paleta_id::uuid
        WHERE k.excluido_em IS NULL AND (kp.paleta_id IS NOT NULL OR k.paleta_padrao_id = @paleta_id::uuid))::int AS kits;

-- name: ProdutosComAPaleta :many
-- Os produtos pelo nome, com a mesma regra de UsoDaPaleta: oferecem a paleta ou a têm como padrão.
SELECT DISTINCT p.id, p.titulo FROM produto p
LEFT JOIN produto_paleta pp ON pp.produto_id = p.id AND pp.paleta_id = @paleta_id::uuid
WHERE p.excluido_em IS NULL AND (pp.paleta_id IS NOT NULL OR p.paleta_padrao_id = @paleta_id::uuid)
ORDER BY p.titulo;

-- name: KitsComAPaleta :many
SELECT DISTINCT k.id, k.titulo FROM kit k
LEFT JOIN kit_paleta kp ON kp.kit_id = k.id AND kp.paleta_id = @paleta_id::uuid
WHERE k.excluido_em IS NULL AND (kp.paleta_id IS NOT NULL OR k.paleta_padrao_id = @paleta_id::uuid)
ORDER BY k.titulo;

-- ---------- Montador ----------

-- name: TravarConfiguracaoDoMontador :one
-- A edição do montador é uma linha só: a trava serializa dois admins salvando ao mesmo tempo.
SELECT id FROM montador_configuracao WHERE id = 1 FOR UPDATE;

-- name: AtualizarConfiguracaoDoMontador :exec
UPDATE montador_configuracao
SET preco_base_centavos = @preco_base_centavos, dias_producao = @dias_producao,
    frase_propria_max_linhas = @frase_propria_max_linhas, frase_propria_max_caracteres = @frase_propria_max_caracteres,
    formato_padrao_id = @formato_padrao_id, acabamento_padrao_id = @acabamento_padrao_id, material_padrao_id = @material_padrao_id,
    cor_base_padrao_id = @cor_base_padrao_id, cor_texto_padrao_id = @cor_texto_padrao_id, cor_destaque_padrao_id = @cor_destaque_padrao_id,
    frase_padrao_id = @frase_padrao_id, atualizado_em = now()
WHERE id = 1;

-- name: LimparMateriaisDoMontador :exec
DELETE FROM montador_material;

-- name: InserirMaterialDoMontador :exec
INSERT INTO montador_material (material_id, rotulo, dica, acrescimo_centavos, ordem)
VALUES (@material_id, @rotulo, @dica, @acrescimo_centavos, @ordem);

-- name: ListarFrasesDoAdmin :many
SELECT id, slug, grupo, linhas FROM frase_pronta
WHERE excluido_em IS NULL
ORDER BY ordem, slug;

-- name: ExcluirFrasesForaDaLista :exec
-- A edição substitui a lista inteira: a frase que saiu dela é excluída (lógica).
UPDATE frase_pronta SET excluido_em = now(), ativa = false, atualizado_em = now()
WHERE excluido_em IS NULL AND NOT (id = ANY(@ids_mantidos::uuid[]));

-- name: AtualizarFrase :execrows
UPDATE frase_pronta SET grupo = @grupo, linhas = @linhas, ordem = @ordem, atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: CriarFrase :exec
INSERT INTO frase_pronta (id, slug, grupo, linhas, ordem) VALUES (@id, @slug, @grupo, @linhas, @ordem);

-- name: SlugsDeFrase :many
-- Inclui as excluídas: o slug identifica a frase em links já compartilhados (RN-048) e não volta
-- a ser usado por outra.
SELECT slug FROM frase_pronta WHERE slug LIKE @prefixo::text || '%';
