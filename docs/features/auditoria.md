# Auditoria

> **Regras:** RN-140 a RN-143.
>
> **Telas:** nenhuma por enquanto. A consulta da trilha no admin entra quando houver
> necessidade; os eventos são gravados desde o módulo 1.

## Decisões de modelagem

**Na mesma transação da escrita** (RN-140). Auditoria gravada depois, fora da transação,
some justamente quando a escrita falha pela metade, que é o caso em que ela mais importa.

**Só os campos que mudaram** (RN-141). Guardar o registro inteiro a cada edição enche a
tabela e esconde a mudança no meio do que não mudou.

**Só de inclusão, garantido pelo banco** (RN-142). O usuário da aplicação tem `INSERT` e
`SELECT` nesta tabela, nada mais. A garantia não depende de o código lembrar.

## `evento_auditoria`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `entidade` | text | não | `produto`, `cupom`, `pedido`, `cor_filamento`… |
| `entidade_id` | uuid | não | |
| `acao` | text | não | `CRIAR`, `ALTERAR`, `EXCLUIR`, `STATUS`, `ESTORNAR` |
| `alteracoes` | jsonb | não | `{ "campo": { "de": x, "para": y } }`, sem campo sensível (RN-143) |
| `origem` | text | não | `ADMIN`, `CLIENTE`, `SISTEMA`, `WEBHOOK` |
| `usuario_id` | uuid | sim | Nulo em `SISTEMA` e `WEBHOOK` |
| `request_id` | text | sim | Liga o evento ao log da requisição |
| `ip` | inet | sim | |
| `criado_em` | timestamptz | não | |

**Índices:** `index (entidade, entidade_id, criado_em desc)`, `index (usuario_id, criado_em desc)`
