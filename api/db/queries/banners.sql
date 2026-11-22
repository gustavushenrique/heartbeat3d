-- Banners da home (entrega 7.3, RN-170 a RN-175). O cupom vem junto, para o serviço decidir se o
-- banner está no ar (RN-173) sem uma consulta por banner.

-- name: ListarBanners :many
SELECT b.id, b.titulo, b.chamada, b.texto, b.fundo, b.botao_rotulo, b.botao_destino, b.botao_ref,
       b.botao2_rotulo, b.botao2_destino, b.botao2_ref, b.produto_id, b.linhas_previa, b.legenda, b.cupom_id,
       b.valido_de, b.valido_ate, b.ativo, b.ordem, b.imagem_id,
       COALESCE(i.largura, 0)::int AS imagem_largura, COALESCE(i.altura, 0)::int AS imagem_altura,
       COALESCE(c.codigo::text, '')::text AS cupom_codigo, c.tipo AS cupom_tipo,
       COALESCE((c.percentual * 100)::bigint, 0)::bigint AS cupom_percentual_centesimos,
       c.valor_centavos AS cupom_valor_centavos, c.desconto_maximo_centavos AS cupom_desconto_maximo_centavos,
       c.aplicacao AS cupom_aplicacao, c.ativo AS cupom_ativo, c.valido_de AS cupom_valido_de,
       c.valido_ate AS cupom_valido_ate, (c.excluido_em IS NOT NULL)::boolean AS cupom_excluido
FROM banner b
LEFT JOIN cupom c ON c.id = b.cupom_id
LEFT JOIN imagem_de_banner i ON i.id = b.imagem_id
WHERE b.excluido_em IS NULL
ORDER BY b.ordem, b.criado_em;

-- name: TravarCadastroDeBanners :exec
-- RN-170: o limite de ativos e a ordem são conferidos com o cadastro travado, para duas abas
-- salvando ao mesmo tempo não passarem de 6 nem repetirem posição.
SELECT pg_advisory_xact_lock(hashtext('banner'));

-- name: ContarOutrosBannersAtivos :one
SELECT count(*)::int FROM banner WHERE ativo AND excluido_em IS NULL AND id <> @id;

-- name: ProximaOrdemDeBanner :one
SELECT (COALESCE(max(ordem), -1) + 1)::int FROM banner WHERE excluido_em IS NULL;

-- name: CriarBanner :exec
INSERT INTO banner (id, titulo, chamada, texto, fundo, botao_rotulo, botao_destino, botao_ref, botao2_rotulo,
    botao2_destino, botao2_ref, produto_id, linhas_previa, legenda, cupom_id, valido_de, valido_ate, ativo, ordem, imagem_id)
VALUES (@id, @titulo, sqlc.narg('chamada'), sqlc.narg('texto'), @fundo, @botao_rotulo, @botao_destino, sqlc.narg('botao_ref'),
    sqlc.narg('botao2_rotulo'), sqlc.narg('botao2_destino'), sqlc.narg('botao2_ref'), sqlc.narg('produto_id'),
    sqlc.narg('linhas_previa'), sqlc.narg('legenda'), sqlc.narg('cupom_id'), @valido_de, sqlc.narg('valido_ate'), @ativo, @ordem, sqlc.narg('imagem_id'));

-- name: AtualizarBanner :exec
UPDATE banner SET titulo = @titulo, chamada = sqlc.narg('chamada'), texto = sqlc.narg('texto'), fundo = @fundo,
    botao_rotulo = @botao_rotulo, botao_destino = @botao_destino, botao_ref = sqlc.narg('botao_ref'),
    botao2_rotulo = sqlc.narg('botao2_rotulo'), botao2_destino = sqlc.narg('botao2_destino'), botao2_ref = sqlc.narg('botao2_ref'),
    produto_id = sqlc.narg('produto_id'), linhas_previa = sqlc.narg('linhas_previa'), legenda = sqlc.narg('legenda'),
    cupom_id = sqlc.narg('cupom_id'), valido_de = @valido_de, valido_ate = sqlc.narg('valido_ate'), ativo = @ativo,
    imagem_id = sqlc.narg('imagem_id'), atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ExcluirBanner :execrows
UPDATE banner SET excluido_em = now(), ativo = false, atualizado_em = now() WHERE id = @id AND excluido_em IS NULL;

-- name: DefinirOrdemDoBanner :exec
UPDATE banner SET ordem = @ordem, atualizado_em = now() WHERE id = @id AND excluido_em IS NULL;

-- name: BuscarAplicacaoDoCupom :one
-- RN-173: só cupom por código entra em banner; o automático não tem código para digitar.
SELECT aplicacao FROM cupom WHERE id = @id AND excluido_em IS NULL;

-- Imagem de fundo do banner (RN-172).

-- name: CriarImagemDeBanner :exec
INSERT INTO imagem_de_banner (id, chave, tipo, largura, altura, tamanho_bytes)
VALUES (@id, @chave, @tipo, @largura, @altura, @tamanho_bytes);

-- name: BuscarImagemDeBanner :one
SELECT id, chave, tipo, largura, altura, tamanho_bytes FROM imagem_de_banner WHERE id = @id;

-- name: ListarImagensDeBannerOrfas :many
-- Rotina do worker: imagem que nenhum banner usa (nem excluído, que guarda a dele para a auditoria)
-- e que já teve tempo de ser associada. O limite segura cada rodada.
SELECT i.id, i.chave FROM imagem_de_banner i
WHERE i.criado_em < @antes_de AND NOT EXISTS (SELECT 1 FROM banner b WHERE b.imagem_id = i.id)
ORDER BY i.criado_em
LIMIT 100;

-- name: ApagarImagemDeBanner :execrows
-- Confere de novo que está órfã: um banner pode ter sido salvo com ela entre a lista e a exclusão.
DELETE FROM imagem_de_banner i WHERE i.id = @id AND NOT EXISTS (SELECT 1 FROM banner b WHERE b.imagem_id = i.id);
