# Produção: fila, lotes e arquivos de impressão

> **Regras:** RN-077, RN-090 a RN-094.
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
