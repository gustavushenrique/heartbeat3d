# Produção: fila, lotes e arquivos de impressão

> **Regras:** RN-077, RN-089 a RN-094, RN-162 a RN-164, RN-176 a RN-179.
>
> **Telas:** `/admin/pedidos` (lista com o atalho "Próximo lote", detalhe com o andamento por
> item), `/admin/producao` (**Fila de impressão**, os lotes), o bloco "Produção" de
> `/admin/configuracao`, a faixa "Na fila agora" na home e a linha da fila na página de produto.
>
> **Rotas:** grupo [`/admin/pedidos` e `/admin/producao`](../api/endpoints.md#admin-pedidos-e-produção)
> e `GET /fila`. Módulo 9 do [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Lote é derivado, não tabela.** A fila de impressão agrupa os **itens** ainda não impressos dos
pedidos `NA_FILA` e `IMPRIMINDO` por cores, acabamento e material no momento da consulta (RN-090).
Gravar lote exigiria manter o agrupamento sincronizado a cada pedido pago, item impresso e
cancelamento, para uma informação que só serve na hora de imprimir. As cores e o acabamento saem
da cópia do item (RN-075); os nomes das cores são resolvidos pela tabela de cores, com o slug de
reserva.

**O andamento é do item, e o status do pedido segue os itens** (RN-179). O item guarda quando saiu
da impressora e quem marcou; a primeira peça leva o pedido a `IMPRIMINDO`, e a etiqueta e a
retirada só existem com todos os itens impressos. Não há mais troca manual `NA_FILA → IMPRIMINDO`.

**A fila pública é uma visão sem dado pessoal** (RN-092): tipo de peça, cores e cidade dos itens
dos pedidos `IMPRIMINDO`, mais as peças por imprimir e o prazo atual (RN-091). Ela é calculada no
servidor e guardada em memória por 60 segundos, porque a home inteira a consulta; marcar um item
ou mudar a capacidade a recalcula na hora.

**O arquivo de impressão é gerado fora da requisição** (RN-093). O admin pede, recebe o id
da tarefa, e o worker gera o SVG com o script de texto (fontTools + Shapely), guardando o
resultado no armazenamento.

---

## `arquivo_impressao`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK; é o id da tarefa |
| `pedido_id` | uuid | não | FK → `pedido` |
| `pedido_item_id` | uuid | sim | Nulo = todos os itens do pedido |
| `situacao` | text | não | `NA_FILA`, `GERANDO`, `PRONTO`, `FALHOU` |
| `arquivo_chave` | text | sim | Chave no armazenamento quando pronto |
| `erro` | text | sim | |
| `solicitado_por` | uuid | não | FK → `usuario` (admin) |
| `criado_em` / `atualizado_em` | timestamptz | | |

## Colunas de produção em `pedido_item` (entrega 9.3)

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `impresso_em` | timestamptz | sim | Quando o item saiu da impressora (RN-179) |
| `impresso_por` | uuid | sim | FK → `usuario` (admin); nulo junto com `impresso_em` |

Índice parcial nos itens ainda não impressos, que são os que a fila e os lotes leem.

## `contestacao`

O chargeback avisado pelo gateway (RN-089), só de inclusão: `id`, `pedido_id`, `pagamento_id`,
`gateway` (`MERCADOPAGO`), `contestacao_id` (o id no gateway), `aberta_em`. Único por
`(gateway, contestacao_id)`: o aviso repetido não duplica nem repete o histórico. O tratamento
fica para a PT-068.

---

## Envio (entrega 9.2)

**A etiqueta guarda cópia** da caixa, do peso e do remetente usados, como o pedido guarda cópia do
que foi vendido (RN-075): mudar a embalagem ou a configuração depois não muda a etiqueta comprada.

**A compra tem passos** no Melhor Envio (carrinho, pagamento, geração), e cada um grava a situação
da etiqueta. Se um falhar, gerar de novo continua do passo em que parou (RN-162): o id do envio no
Melhor Envio fica gravado desde o carrinho, e a etiqueta é uma por pedido.

**O rastreio vem da consulta do envio**, e não da rota de rastreio em lote do Melhor Envio, que no
sandbox demorou a refletir a geração (22/11/2026).

## `configuracao_loja`

Uma linha só (`id = 1`). Remetente (RN-176): `remetente_nome`, `remetente_cpf`,
`remetente_telefone`, `remetente_email`, `remetente_cep`, `remetente_logradouro`,
`remetente_numero`, `remetente_complemento`, `remetente_bairro`, `remetente_cidade`,
`remetente_uf`, todos texto e nulos até a primeira configuração; `atualizado_em`. Produção
(RN-091, entrega 9.3): `pecas_por_dia` (integer, padrão 6, de 1 a 500) e `prazo_base_dias`
(integer, padrão 3, de 1 a 60), provisórios até a PN-002.

## `embalagem`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `nome` | text | não | "Caixa P", único entre as não excluídas |
| `largura_mm` / `altura_mm` / `profundidade_mm` | integer | não | Medidas internas, > 0 |
| `peso_g` | integer | não | Peso da caixa vazia, ≥ 0 |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | Exclusão lógica |

## `etiqueta`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pedido_id` | uuid | não | FK → `pedido`, único |
| `situacao` | text | não | `NO_CARRINHO`, `PAGA`, `GERADA` |
| `envio_id` | text | não | Id do envio no Melhor Envio |
| `protocolo` | text | sim | `ORD-…` do Melhor Envio |
| `codigo_rastreio` | text | sim | Gravado quando a etiqueta é gerada (RN-094) |
| `custo_centavos` | bigint | sim | Preço pago pela etiqueta, para o módulo 11 |
| `embalagem_nome` | text | não | Cópia da caixa escolhida |
| `largura_mm` / `altura_mm` / `profundidade_mm` | integer | não | Cópia das medidas |
| `peso_conteudo_g` / `peso_total_g` | integer | não | O informado e o da etiqueta (com a caixa) |
| `criado_por` | uuid | não | FK → `usuario` (admin) |
| `criado_em` / `atualizado_em` | timestamptz | | |

## `pedido_rastreio`

Os eventos da entrega (RN-163), só de inclusão: `id`, `pedido_id`, `evento` (`GERADA`, `POSTADA`,
`ENTREGUE`), `ocorrido_em` (a data do Melhor Envio), `criado_em`. Único por `(pedido_id, evento)`:
a consulta repetida não duplica.
