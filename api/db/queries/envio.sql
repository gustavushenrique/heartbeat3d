-- Envio (módulo 9.2): a configuração da loja com o remetente (RN-176), as embalagens (RN-177), a
-- etiqueta (RN-162) e os eventos do rastreio (RN-163).

-- name: ConfiguracaoDaLoja :one
SELECT * FROM configuracao_loja WHERE id = 1;

-- name: SalvarRemetente :exec
UPDATE configuracao_loja SET
    remetente_nome = @nome, remetente_cpf = @cpf, remetente_telefone = @telefone,
    remetente_email = @email, remetente_cep = @cep, remetente_logradouro = @logradouro,
    remetente_numero = @numero, remetente_complemento = @complemento, remetente_bairro = @bairro,
    remetente_cidade = @cidade, remetente_uf = @uf, atualizado_em = now()
WHERE id = 1;

-- A menor caixa primeiro: é a ordem em que o admin procura a que serve.
-- name: ListarEmbalagens :many
SELECT * FROM embalagem
WHERE excluido_em IS NULL
ORDER BY largura_mm::bigint * altura_mm * profundidade_mm, lower(nome);

-- name: BuscarEmbalagem :one
SELECT * FROM embalagem WHERE id = $1 AND excluido_em IS NULL;

-- name: CriarEmbalagem :exec
INSERT INTO embalagem (id, nome, largura_mm, altura_mm, profundidade_mm, peso_g)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: AtualizarEmbalagem :execrows
UPDATE embalagem
SET nome = $2, largura_mm = $3, altura_mm = $4, profundidade_mm = $5, peso_g = $6, atualizado_em = now()
WHERE id = $1 AND excluido_em IS NULL;

-- name: ExcluirEmbalagem :execrows
UPDATE embalagem SET excluido_em = now(), atualizado_em = now() WHERE id = $1 AND excluido_em IS NULL;

-- name: BuscarEtiqueta :one
SELECT * FROM etiqueta WHERE pedido_id = $1;

-- name: InserirEtiqueta :exec
INSERT INTO etiqueta (id, pedido_id, situacao, envio_id, protocolo, custo_centavos, embalagem_nome,
                      largura_mm, altura_mm, profundidade_mm, peso_conteudo_g, peso_total_g, criado_por)
VALUES ($1, $2, 'NO_CARRINHO', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12);

-- Troca o envio ainda não pago por outro, quando o admin muda a caixa ou o peso (RN-177).
-- name: TrocarEnvioNoCarrinho :exec
UPDATE etiqueta SET
    envio_id = $2, protocolo = $3, custo_centavos = $4, embalagem_nome = $5, largura_mm = $6,
    altura_mm = $7, profundidade_mm = $8, peso_conteudo_g = $9, peso_total_g = $10,
    criado_por = $11, atualizado_em = now()
WHERE pedido_id = $1 AND situacao = 'NO_CARRINHO';

-- name: MarcarEtiquetaPaga :exec
UPDATE etiqueta SET situacao = 'PAGA', atualizado_em = now() WHERE pedido_id = $1 AND situacao = 'NO_CARRINHO';

-- name: MarcarEtiquetaGerada :exec
UPDATE etiqueta
SET situacao = 'GERADA', codigo_rastreio = @codigo_rastreio,
    custo_centavos = COALESCE(sqlc.narg('custo_centavos'), custo_centavos), atualizado_em = now()
WHERE pedido_id = @pedido_id AND situacao = 'PAGA';

-- A chave única deixa a consulta repetida do worker sem efeito: devolve 0 quando o evento já
-- estava gravado.
-- name: RegistrarEventoDeRastreio :execrows
INSERT INTO pedido_rastreio (id, pedido_id, evento, ocorrido_em)
VALUES ($1, $2, $3, $4)
ON CONFLICT (pedido_id, evento) DO NOTHING;

-- name: EventosDoRastreio :many
SELECT evento, ocorrido_em FROM pedido_rastreio WHERE pedido_id = $1 ORDER BY ocorrido_em, criado_em;

-- O worker consulta as etiquetas pagas que ainda não ganharam o código de rastreio (RN-162) e,
-- sem so_pagas, também os pedidos postados ou à espera da postagem (RN-163).
-- name: EnviosParaConsultar :many
SELECT p.id AS pedido_id, e.envio_id
FROM etiqueta e
JOIN pedido p ON p.id = e.pedido_id
WHERE (e.situacao = 'PAGA' AND p.status = 'IMPRIMINDO')
   OR (NOT @so_pagas::boolean AND e.situacao = 'GERADA' AND p.status IN ('AGUARDANDO_POSTAGEM', 'ENVIADO'))
ORDER BY e.atualizado_em;

-- RN-177: a soma dos pesos embalados dos itens, só como referência para o admin na hora de pesar.
-- Item sem peso cadastrado conta zero (PN-025).
-- name: PesoDosItensDoPedido :one
SELECT COALESCE(sum(i.quantidade * CASE i.tipo
    WHEN 'PRODUTO' THEN COALESCE(o.peso_embalado_g, 0)
    WHEN 'PLACA_MONTADA' THEN COALESCE(f.peso_embalado_g, 0)
    WHEN 'KIT' THEN (SELECT COALESCE(sum(ki.quantidade * COALESCE(ko.peso_embalado_g, 0)), 0)
                     FROM kit_item ki JOIN produto_opcao ko ON ko.id = ki.produto_opcao_id
                     WHERE ki.kit_id = i.kit_id)
    ELSE 0 END), 0)::int
FROM pedido_item i
LEFT JOIN produto_opcao o ON o.id = i.produto_opcao_id
LEFT JOIN formato f ON f.slug = i.detalhe -> 'placa' ->> 'formato'
WHERE i.pedido_id = $1;
