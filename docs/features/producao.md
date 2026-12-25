# Produção: fila, lotes e arquivos de impressão

> **Regras:** RN-077, RN-090 a RN-094, RN-162 a RN-164, RN-176 a RN-178.
>
> **Telas:** `/admin/pedidos` (lista, detalhe, mudança de status, "Próximo lote"), faixa "Na
> fila agora" na home, linha da fila na página de produto. A tela **Fila de impressão** do
> admin está marcada "em breve".
>
> **Rotas:** grupo [`/admin/pedidos` e `/admin/producao`](../api/endpoints.md#admin-pedidos-e-produção)
> e `GET /fila`. Módulo 9 do [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Lote é derivado, não tabela.** "Próximo lote" agrupa os pedidos `NA_FILA` por cores e
acabamento no momento da consulta (RN-090). Gravar lote exigiria manter o agrupamento
sincronizado a cada pedido pago e cancelado, para uma informação que só serve na hora de
imprimir.

**A fila pública é uma visão sem dado pessoal** (RN-092): tipo de peça, cores e cidade dos
pedidos `IMPRIMINDO`, mais a contagem dos `PAGO` e `NA_FILA` e o prazo atual. Ela é
calculada no servidor e guardada em cache por 60 segundos, porque a home inteira a consulta.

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

## `producao_configuracao`

Uma linha: `prazo_base_dias`, `pecas_por_dia` (`[DEFINIR · PN-002]`), `mostrar_cidade_na_fila`
(`[DEFINIR · PN-052]`).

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
`remetente_uf`, todos texto e nulos até a primeira configuração; `atualizado_em`. A capacidade por
dia da 9.3 entra aqui.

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
