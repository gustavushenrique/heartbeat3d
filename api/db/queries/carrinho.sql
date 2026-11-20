-- Carrinho e frete (módulo 6). O preço e a disponibilidade vêm das leituras da vitrine
-- (catalogo.sql); aqui ficam só o caminho da opção até o produto, as embalagens e a cotação.

-- name: ListarProdutosDasOpcoes :many
-- Sem filtro de status: quem decide se o produto vende é a leitura da vitrine, pelo slug
-- (RN-030, RN-071). A opção que não existe simplesmente não volta.
SELECT o.id AS opcao_id, p.slug AS produto_slug
FROM produto_opcao o
JOIN produto p ON p.id = o.produto_id
WHERE o.id = ANY(@opcao_ids::uuid[]);

-- name: ListarEmbalagensDasOpcoes :many
SELECT id, embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g
FROM produto_opcao
WHERE id = ANY(@opcao_ids::uuid[]);

-- name: ListarEmbalagensDosFormatos :many
SELECT slug, embalagem_largura_mm, embalagem_altura_mm, embalagem_profundidade_mm, peso_embalado_g
FROM formato
WHERE slug = ANY(@slugs::text[]) AND excluido_em IS NULL;

-- name: CriarCotacaoFrete :exec
INSERT INTO cotacao_frete (id, cep, itens_hash, subtotal_centavos, opcoes, expira_em, criado_em)
VALUES (@id, @cep, @itens_hash, @subtotal_centavos, @opcoes, @expira_em, @criado_em);

-- name: BuscarCotacaoFrete :one
SELECT id, cep, itens_hash, subtotal_centavos, opcoes, expira_em, criado_em
FROM cotacao_frete
WHERE id = @id;

-- name: ApagarCotacoesVencidas :execrows
-- Rotina do worker: a cotação vencida não serve a pedido nenhum (RN-072).
DELETE FROM cotacao_frete WHERE expira_em < @antes_de;
