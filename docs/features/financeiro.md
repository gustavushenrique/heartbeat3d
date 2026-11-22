# Financeiro: faturamento, estoque estimado e calculadora

> **Regras:** RN-110 a RN-113.
>
> **Telas:** `/admin/faturamento`, `/admin/estoque`, `/admin/calculadora`.
>
> **Rotas:** grupo [`/admin/financeiro`](../api/endpoints.md#admin-financeiro). Módulo 11 do
> [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Estimativa, não contabilidade** (RN-110, decisão de 13/11). Faturamento, lucro e estoque
são calculados a partir dos pedidos pagos e dos parâmetros da configuração. Não há
lançamento contábil, conciliação nem nota fiscal aqui.

**Relatório é consulta, não tabela.** Faturamento por período e estoque são calculados na
hora a partir de `pedido`, `pedido_item`, `compra_filamento` e `pesagem_filamento`. Volume de
uma loja pequena não justifica tabela agregada; se justificar um dia, entra como visão
materializada.

**O custo usa a cópia do item** (`pedido_item.filamento_g` e `impressao_min`): mudar as
gramas de uma opção no cadastro não reescreve o custo de pedidos antigos.

**Resultado por pedido e por período** (decidido em 22/11): valor recebido, menos estornos, menos
três custos, dá o que sobra. Os custos vêm de lugares diferentes, e a tela diz qual é real e qual é
estimado:

| Custo | De onde vem | Gravado desde |
|---|---|---|
| Transação | Taxa real do Mercado Pago em cada pagamento e estorno (`pagamento.taxa_centavos`, `estorno.taxa_devolvida_centavos`), com Pix e cartão separados | Módulo 8 |
| Envio | Preço real da etiqueta comprada no Melhor Envio; no frete grátis, a loja paga tudo | Módulo 9 |
| Produto | Estimado: gramas × custo do filamento, tempo de impressão, embalagem (calculadora) | Módulo 11 |

Descontos (cupom e Pix) aparecem como informação: já estão fora do valor recebido.

---

## `compra_filamento`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `data` | date | não | |
| `cor_filamento_id` | uuid | não | FK → `cor_filamento` |
| `material_id` | uuid | não | FK → `material` |
| `rolos` | integer | não | `>= 1` |
| `g_por_rolo` | integer | não | 1000 para rolo de 1 kg |
| `total_centavos` | bigint | não | |
| `fornecedor` | text | sim | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

## `pesagem_filamento`

`id`, `data`, `cor_filamento_id`, `material_id`, `restante_g`, `observacao`, auditoria. A
estimativa de estoque daquela cor e material recomeça desta pesagem (RN-112).

## `custo_configuracao`

Uma linha, editada na calculadora:

| Campo | Tipo | Descrição |
|---|---|---|
| `energia_centavos_kwh` | bigint | Tarifa |
| `impressora_watts` | integer | Consumo médio imprimindo |
| `maquina_centavos_hora` | bigint | Desgaste e manutenção |
| `mao_de_obra_centavos_hora` | bigint | Valor da hora |
| `mao_de_obra_min_peca` | integer | Preparar, tirar da placa, acabar, embalar |
| `embalagem_centavos` | bigint | |
| `perda_pct` | numeric(7,4) | Purga, falha, umidade |
| `taxas_pct` | numeric(7,4) | Gateway e cartão |
| `impostos_pct` | numeric(7,4) | |
| `margem_pct` | numeric(7,4) | Desejada |
| `filamento_padrao_centavos_kg` | bigint | Quando a cor não tem compra registrada |
| `dias_estoque_alerta` | integer | Abaixo disso, `EM_BREVE` (RN-113) |
| `atualizado_em` / `atualizado_por` | | |

Todos os valores atuais do mock são de exemplo (`[DEFINIR · PN-001]`).
