# Pagamentos

> **Regras:** RN-080 a RN-089, RN-069 (confirmação e liberação do cupom), RN-077 (status).
>
> **Telas:** escolha da forma e preço no Pix no `/checkout`; pagamento em `/pedido/:id` (QR do
> Pix ou formulário do cartão, e "Cancelar pedido"); preço no Pix na página do produto e no
> carrinho; estorno no pedido do admin.
>
> **Rotas:** `POST /pedidos/:id/pagamento`, `GET /pedidos/:id/pagamento`,
> `POST /pedidos/:id/cancelamento`, `POST /webhooks/pagamentos`,
> `POST /admin/pedidos/:id/estornos` em [`../api/endpoints.md`](../api/endpoints.md#pagamentos).
> Módulo 8 do [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Mercado Pago, Checkout Transparente, API de Orders** (PN-060,
[`../negocio/decisoes.md`](../negocio/decisoes.md)). A API de Payments, a anterior, está sendo
descontinuada pelo Mercado Pago. O cartão é digitado num formulário da loja com os Secure Fields do
Mercado Pago: número, validade e CVV são iframes deles, e o SDK devolve um token de uso único. O
número do cartão nunca chega à API da loja (RN-084). Até 23/11/2026 era o Card Payment Brick, que
não deixava a loja arrumar a grade nem corrigir o seletor de documento (PT-069, encerrada).

**O gateway é a fonte da verdade do pagamento.** A loja nunca marca um pedido como pago por
conta própria: só o que o Mercado Pago diz, pelo aviso assinado ou pela consulta do servidor, muda o
pedido (RN-081). A volta do cliente para a loja só atualiza a tela.

**Rede de segurança para o aviso perdido.** O aviso pode não chegar (servidor fora do ar, falha de
rede). A cada minuto, o worker consulta no Mercado Pago as cobranças pendentes ou aprovadas sem
confirmação há mais de 2 minutos, e as aprovadas de pedido já cancelado, e aplica o mesmo
tratamento do aviso. Antes de cancelar um pedido vencido, a cobrança dele também é consultada:
paga, o pedido vai para a fila; sem conseguir consultar, ele fica para a próxima rodada.

**Todo evento do gateway é gravado antes de ser processado**, com o id do evento como chave
única. Evento repetido é reconhecido e ignorado; evento que falhou no processamento fica
gravado para reprocessar.

**O cliente do gateway fica atrás de uma interface** em `internal/pagamento`. Trocar de gateway é
trocar a implementação, não o serviço de pedidos.

**O prazo de pagamento é do pedido** (`pedido.pagamento_expira_em`), definido na criação: 15
minutos no Pix e 1 hora no cartão (RN-082). O Pix gerado vence nesse instante, e a reserva do
cupom também (`cupom_uso.reservado_ate`). Uma rotina do worker cancela o pedido vencido. Pix pago
no último segundo, com o pedido já cancelado, é estornado sozinho e fica registrado.

**Uma cobrança por tentativa.** O cartão recusado pode ser tentado de novo dentro do prazo
(RN-082): cada tentativa é um `pagamento`. Por pedido existe no máximo **um pagamento aprovado** e
**um pendente**, garantido por índice único parcial.

**Os valores do gateway são gravados como vieram:** taxa cobrada da loja e valor líquido de cada
pagamento e de cada estorno. São a base do custo de transação no painel financeiro (módulo 11).

**Parcelas** (RN-085): o sem juros é configurado na conta do Mercado Pago, que o aplica pelo valor
(conferido no sandbox em 22/11: 2x sem juros a partir de R$ 100, 3x a partir de R$ 150). A API da
loja calcula a mesma escada para anunciar e recusa cobrança acima de 5x. Os juros do cliente vêm
do gateway (`getInstallments` do SDK, pelo BIN do cartão), e a tela os agrupa em dois cartões:
"Até Nx sem juros", com o 1x dentro, e "com juros", começando no 1x. Abaixo de R$ 100, o primeiro
vira "1x à vista". A tela corta o que passar de 5x.

---

## Mudanças em `pedido`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `forma_pagamento` | text | não | `PIX`, `CARTAO` (o `BOLETO` sai, RN-080) |
| `pagamento_expira_em` | timestamptz | não | Prazo para pagar (RN-082) |
| `pago_em` | timestamptz | sim | Quando o webhook confirmou |

O `desconto_pagamento_centavos` (já existente) passa a ser o desconto do Pix (RN-086).

## `pagamento`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pedido_id` | uuid | não | FK → `pedido` |
| `forma` | text | não | `PIX`, `CARTAO` |
| `gateway` | text | não | `MERCADOPAGO` |
| `gateway_order_id` | text | não | Id da order no Mercado Pago |
| `gateway_pagamento_id` | text | sim | Id do pagamento dentro da order |
| `situacao` | text | não | `PENDENTE`, `APROVADO`, `RECUSADO`, `EXPIRADO`, `CANCELADO`, `ESTORNADO`, `ESTORNADO_PARCIAL` |
| `situacao_detalhe` | text | sim | Motivo do gateway (ex.: saldo insuficiente), para a tela e o suporte |
| `valor_centavos` | bigint | não | O total do pedido cobrado |
| `parcelas` | integer | sim | Cartão |
| `valor_cliente_centavos` | bigint | sim | O que o cliente pagou com juros (4x e 5x, RN-085) |
| `taxa_centavos` | bigint | sim | Taxa cobrada da loja, informada pelo gateway |
| `liquido_centavos` | bigint | sim | O que a loja recebe |
| `pix_copia_cola` | text | sim | |
| `pix_qr_base64` | text | sim | Imagem do QR |
| `expira_em` | timestamptz | sim | Pix: igual ao prazo do pedido |
| `aprovado_em` | timestamptz | sim | |
| `chave_idempotencia` | uuid | não | Enviada ao gateway (`X-Idempotency-Key`) |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices:** `unique (gateway, gateway_order_id)`, `index (pedido_id)`,
`unique (pedido_id) where situacao = 'PENDENTE'`,
`unique (pedido_id) where situacao in ('APROVADO', 'ESTORNADO_PARCIAL')`. O pagamento que chega
depois de outro (Pix pago com o pedido já cancelado, ou em duplicidade) é estornado sozinho e
gravado como `ESTORNADO`, fora do índice.

## `estorno`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pagamento_id` | uuid | não | FK → `pagamento` |
| `valor_centavos` | bigint | não | `> 0` |
| `inclui_frete` | boolean | não | RN-088 |
| `motivo` | text | não | |
| `origem` | text | não | `ADMIN`, `CLIENTE` (cancelamento, RN-087), `SISTEMA` (Pix pago com o pedido já cancelado) |
| `usuario_id` | uuid | sim | Quem pediu |
| `situacao` | text | não | `SOLICITADO`, `CONCLUIDO`, `FALHOU`, `MANUAL` |
| `gateway_id` | text | sim | Id do reembolso no Mercado Pago |
| `taxa_devolvida_centavos` | bigint | sim | Se o gateway devolver parte da taxa (PT-065) |
| `comprovante` | text | sim | Estorno manual: como foi feito |
| `chave_idempotencia` | uuid | não | |
| `criado_em` / `atualizado_em` | timestamptz | | |

A soma dos estornos `SOLICITADO`, `CONCLUIDO` e `MANUAL` nunca passa do valor pago: conferida com a
linha do pagamento travada (RN-083).

## `evento_pagamento`

Só de inclusão, a não ser pelos campos do processamento: `id`, `gateway`, `evento_id` (único por
gateway), `tipo` (ex.: `order`, `chargebacks`), `recurso_id` (a order ou a contestação),
`payload` (jsonb, sem dado de cartão, RN-084), `processado_em`, `tentativas`, `erro`, `criado_em`.

A contestação (RN-089) entra como evento e como linha no `pedido_historico`, com origem `WEBHOOK`.
