# Pedidos para empresas (orçamentos)

> **Regras:** RN-130 a RN-132.
>
> **Telas:** `/empresas`, aba "Orçamentos" em `/admin/orcamentos`.
>
> **Rotas:** `POST /orcamentos`, `/admin/orcamentos` em
> [`../api/endpoints.md`](../api/endpoints.md#orçamentos). Módulo 13 do
> [cronograma](../cronograma-backend.md).

## Decisão de modelagem

**Orçamento não vira pedido sozinho.** Pedido de empresa tem negociação (quantidade, prova,
prazo, nota para CNPJ), e as regras ainda estão em aberto (`[DEFINIR · PN-054]`). Fechado o
negócio, o dono cria o pedido pela loja ou por fora; o orçamento guarda só o andamento.

## `orcamento`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `numero` | bigint | não | Sequência; `#0001` |
| `empresa` | text | não | |
| `cnpj` | text | sim | Só dígitos, validado (RN-130) |
| `contato_nome` / `contato_email` / `contato_telefone` | text / citext / text | não | |
| `tipo` | text | não | `SALA_REUNIAO`, `BRINDE_TIME`, `PORTA_ESCRITORIO`, `EVENTO`, `OUTRO` |
| `quantidade` | integer | não | `>= 1` |
| `data_desejada` | date | sim | |
| `mensagem` | text | não | 10 a 2.000 caracteres |
| `anexo_chave` | text | sim | No armazenamento (RN-132) |
| `status` | text | não | RN-131 |
| `observacao_interna` | text | sim | Só admin |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices:** `unique (numero)`, `index (status, criado_em desc)`
