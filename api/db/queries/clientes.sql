-- Toda consulta deste arquivo filtra por usuario_id: a posse é conferida aqui, e não no
-- handler, que é a camada que alguém esquece (RN-016).

-- name: BuscarUsuarioPorIDParaAlterar :one
-- A trava serializa duas edições simultâneas do mesmo perfil: sem ela, as duas poderiam
-- marcar um principal diferente ao mesmo tempo (RN-023).
SELECT * FROM usuario WHERE id = @id AND excluido_em IS NULL FOR UPDATE;

-- name: AtualizarDadosDoUsuario :exec
UPDATE usuario
SET nome = @nome, cpf = sqlc.narg('cpf'), atualizado_em = now()
WHERE id = @id AND excluido_em IS NULL;

-- name: ListarTelefones :many
SELECT * FROM telefone
WHERE usuario_id = @usuario_id AND excluido_em IS NULL
ORDER BY criado_em, id;

-- name: ExcluirTelefonesForaDaLista :exec
-- A edição substitui a lista inteira: o que sumiu dela é excluído (RN-153, exclusão lógica).
UPDATE telefone
SET excluido_em = now(), principal = false, atualizado_em = now()
WHERE usuario_id = @usuario_id AND excluido_em IS NULL AND NOT (id = ANY(@ids_mantidos::uuid[]));

-- name: DesmarcarTelefonesPrincipais :exec
-- Antes de gravar o principal novo: o índice único não aceita dois, nem por um instante.
UPDATE telefone SET principal = false
WHERE usuario_id = @usuario_id AND principal AND excluido_em IS NULL;

-- name: CriarTelefone :exec
INSERT INTO telefone (id, usuario_id, numero, rotulo, whatsapp, principal)
VALUES (@id, @usuario_id, @numero, @rotulo, @whatsapp, @principal);

-- name: AtualizarTelefone :execrows
-- Zero linhas quer dizer que o id não existe ou é de outra pessoa: o serviço responde 404.
UPDATE telefone
SET numero = @numero, rotulo = @rotulo, whatsapp = @whatsapp, principal = @principal, atualizado_em = now()
WHERE id = @id AND usuario_id = @usuario_id AND excluido_em IS NULL;

-- name: ListarEnderecos :many
SELECT * FROM endereco
WHERE usuario_id = @usuario_id AND excluido_em IS NULL
ORDER BY criado_em, id;

-- name: ExcluirEnderecosForaDaLista :exec
UPDATE endereco
SET excluido_em = now(), principal = false, atualizado_em = now()
WHERE usuario_id = @usuario_id AND excluido_em IS NULL AND NOT (id = ANY(@ids_mantidos::uuid[]));

-- name: DesmarcarEnderecosPrincipais :exec
UPDATE endereco SET principal = false
WHERE usuario_id = @usuario_id AND principal AND excluido_em IS NULL;

-- name: CriarEndereco :exec
INSERT INTO endereco (id, usuario_id, rotulo, destinatario, cep, logradouro, numero, complemento, bairro, cidade, uf, principal)
VALUES (@id, @usuario_id, @rotulo, @destinatario, @cep, @logradouro, @numero, sqlc.narg('complemento'), @bairro, @cidade, @uf, @principal);

-- name: AtualizarEndereco :execrows
UPDATE endereco
SET rotulo = @rotulo, destinatario = @destinatario, cep = @cep, logradouro = @logradouro, numero = @numero,
    complemento = sqlc.narg('complemento'), bairro = @bairro, cidade = @cidade, uf = @uf, principal = @principal,
    atualizado_em = now()
WHERE id = @id AND usuario_id = @usuario_id AND excluido_em IS NULL;
