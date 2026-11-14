# Pagamentos

> **Regras:** RN-080 a RN-084, RN-069 (confirmação do cupom).
>
> **Telas:** escolha da forma no `/checkout`, QR do Pix e boleto em `/pedido/:id`,
> estorno no detalhe do pedido do admin.
>
> **Rotas:** `POST /pedidos/:id/pagamento`, `GET /pedidos/:id/pagamento`,
> `POST /webhooks/pagamentos`, `POST /admin/pedidos/:id/estornos` em
> [`../api/endpoints.md`](../api/endpoints.md#pagamentos). Módulo 8 do
> [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**O gateway é a fonte da verdade do pagamento.** A loja nunca marca um pedido como pago por
conta própria: só o webhook assinado faz isso (RN-081). A volta do cliente para a loja só
atualiza a tela.

**Todo evento do gateway é gravado antes de ser processado**, com o id do evento como chave
única. Evento repetido é reconhecido e ignorado; evento que falhou no processamento fica
gravado para reprocessar.

**O cliente do gateway fica atrás de uma interface** em `internal/pagamento`. A escolha do
gateway está em aberto (`[DEFINIR · PN-060]`); trocar de gateway é trocar a implementação,
não o serviço de pedidos.

---

## `pagamento`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pedido_id` | uuid | não | FK → `pedido` |
| `forma` | text | não | `PIX`, `CARTAO`, `BOLETO` |
| `gateway` | text | não | Nome do provedor |
| `gateway_id` | text | não | Id da cobrança no provedor |
| `situacao` | text | não | `PENDENTE`, `APROVADO`, `RECUSADO`, `EXPIRADO`, `ESTORNADO`, `ESTORNADO_PARCIAL` |
| `valor_centavos` | bigint | não | |
| `parcelas` | integer | sim | Cartão |
| `pix_copia_cola` / `pix_qr_url` | text | sim | |
| `boleto_linha_digitavel` / `boleto_url` | text | sim | |
| `expira_em` | timestamptz | sim | Pix e boleto (RN-082) |
| `aprovado_em` | timestamptz | sim | |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices:** `unique (gateway, gateway_id)`, `index (pedido_id)`, `index (situacao, expira_em)`

## `estorno`

`id`, `pagamento_id`, `valor_centavos`, `motivo`, `gateway_id`, `situacao`
(`SOLICITADO`, `CONCLUIDO`, `FALHOU`), `usuario_id` (o admin), `criado_em`,
`atualizado_em`. A soma dos estornos nunca passa do valor pago.

## `evento_pagamento`

Só de inclusão: `id`, `gateway`, `evento_id` (único por gateway), `tipo`, `payload` (jsonb,
sem dado de cartão, RN-084), `processado_em`, `erro`, `criado_em`.
