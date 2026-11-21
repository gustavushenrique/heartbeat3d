# Cupons de desconto

> **Regras:** RN-060 a RN-069, RN-123 (cupom da newsletter).
>
> **Telas da loja:** campo "Cupom de desconto" no carrinho e no checkout, linha do desconto
> no resumo e o destaque do cupom na página do produto ("Use o cupom PRIMEIRA10"). Desde a
> entrega 7.2 (21/11/2026).
>
> **Telas do admin:** `/admin/cupons` (lista, criar, editar, desativar, excluir sem uso, ver usos).
>
> **Rotas:** `POST /carrinho/calcular` e o grupo
> [`/admin/cupons`](../api/endpoints.md#admin-cupons). Módulo 7 do
> [cronograma](../cronograma-backend.md).

## O que o cadastro precisa permitir

Pedido do dono: cupom digitado pelo cliente, cupom ligado a produtos (com destaque na página
do produto) e desconto automático na **primeira compra**, de um valor configurável. Tudo
validado pelo servidor; o front só cadastra e mostra.

| Quero... | Configuro |
|---|---|
| Código para divulgar ("NATAL15", 15% em tudo até 25/12) | `CODIGO`, `PERCENTUAL` 15, validade |
| Desconto em produtos específicos, avisado na página deles | Escopo `PRODUTOS`, marca "destacar no produto" |
| R$ 10 na primeira compra de todo mundo, sem código | `AUTOMATICA`, `VALOR_FIXO` 1000, "só primeira compra" |
| Frete grátis acima de R$ 150 | `FRETE_GRATIS`, mínimo 15000 |
| Cupom de boas-vindas da newsletter | `CODIGO`, limite 1 por cliente (RN-123) |
| Encerrar um cupom antes da hora | Desativo, ou encerro a validade hoje |

## Decisões de modelagem

**O servidor calcula o desconto, sempre.** O front envia o código e o carrinho; recebe o
desconto calculado, o cupom aplicado e, se recusado, o motivo. Isso vale no carrinho, no
checkout e na criação do pedido, que recalcula tudo de novo (RN-070): o que a tela mostrou
não é prova de nada.

**Uso em duas fases: reserva e confirmação** (RN-069). Contar o uso só no pagamento deixa
dois clientes passarem do limite com o último uso; contar na criação do pedido gasta o
limite com pedidos que nunca foram pagos. A reserva tem prazo e é liberada pelo worker.

**A recusa diz o motivo**, com código próprio (`ERR_CUPOM_EXPIRADO`,
`ERR_CUPOM_VALOR_MINIMO`…). Cupom inexistente e cupom desativado respondem igual
(`ERR_CUPOM_INVALIDO`): dizer "este cupom existe mas está desativado" ajuda quem tenta
adivinhar códigos.

---

## `cupom`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `codigo` | citext | não | Único. Letras, números e hífen. Nos automáticos, é o nome exibido ("PRIMEIRA-COMPRA") |
| `descricao` | text | não | Uso interno: para que serve |
| `texto_destaque` | text | sim | Frase do destaque no produto ("10% off com PLACA10") |
| `tipo` | text | não | `PERCENTUAL`, `VALOR_FIXO`, `FRETE_GRATIS` (RN-060) |
| `percentual` | numeric(5,2) | sim | Obrigatório em `PERCENTUAL`, de 0,01 a 100. No Go, em centésimos de ponto (15,00% = 1500); no JSON, decimal em texto |
| `valor_centavos` | bigint | sim | Obrigatório em `VALOR_FIXO`, `> 0` |
| `aplicacao` | text | não | `CODIGO` ou `AUTOMATICA` (RN-065) |
| `escopo` | text | não | `PEDIDO`, `PRODUTOS`, `CATEGORIAS` (RN-061) |
| `valor_minimo_centavos` | bigint | sim | RN-062 |
| `desconto_maximo_centavos` | bigint | sim | Teto do percentual ("15% até R$ 30") |
| `limite_usos_total` | integer | sim | Nulo = sem limite (RN-063) |
| `limite_usos_cliente` | integer | sim | Nulo = sem limite |
| `so_primeira_compra` | boolean | não | RN-064 |
| `aceita_kit` | boolean | não | RN-068. Padrão `false` |
| `destacar_no_produto` | boolean | não | Mostra `texto_destaque` nos produtos do escopo (RN-065) |
| `valido_de` / `valido_ate` | date | não / sim | Em `America/Sao_Paulo`, dias inteiros |
| `ativo` | boolean | não | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (codigo) where excluido_em is null`
- `index (aplicacao, ativo)` — busca dos automáticos elegíveis

**`CHECK`s**
- `tipo` coerente com `percentual` / `valor_centavos`
- `valido_ate is null or valido_ate >= valido_de`
- `aplicacao = 'AUTOMATICA'` exige `so_primeira_compra` (RN-065, PN-042 decidida em 20/11):
  automático só existe para a primeira compra, e ninguém cria por engano um desconto permanente.

## `cupom_produto`, `cupom_categoria`

Escopo do cupom: `(cupom_id, produto_id)` e `(cupom_id, categoria_id)`. Vazias quando o
escopo é `PEDIDO`. Na API, a categoria é o caminho (`decoracao` ou `decoracao/porta`), porque o
slug da subcategoria se repete entre raízes.

**Contagem de usos derivada:** os limites contam as linhas de `cupom_uso` reservadas e
confirmadas, com as linhas do cupom travadas (`FOR UPDATE`). Não há contador na tabela `cupom`
para ficar fora de sincronia.

## `cupom_uso`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `cupom_id` | uuid | não | FK → `cupom` |
| `pedido_id` | uuid | não | FK → `pedido`. Um cupom por pedido (RN-066) |
| `usuario_id` | uuid | não | FK → `usuario` |
| `cpf` | text | não | Do pedido, para o limite por cliente (RN-063) |
| `desconto_centavos` | bigint | não | Quanto este uso descontou |
| `situacao` | text | não | `RESERVADO`, `CONFIRMADO`, `LIBERADO` |
| `reservado_ate` | timestamptz | não | Fim da reserva, se o pagamento não vier |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices**
- `unique (pedido_id)`
- `index (cupom_id, situacao)`, `index (cupom_id, usuario_id)`, `index (cupom_id, cpf)`

---

## Cálculo (função pura em `internal/domain`)

Entrada: itens do carrinho já precificados, frete escolhido, cliente (usuário e CPF, se
houver), código digitado (opcional), cupons automáticos ativos. Saída: cupom aplicado (ou
nenhum), desconto por item, desconto no frete, motivo da recusa do código digitado.

1. Separa os itens elegíveis pelo escopo e pelo `aceita_kit`.
2. Confere validade, mínimo, primeira compra e limites (os limites com a contagem de usos
   `RESERVADO` + `CONFIRMADO`).
3. Calcula o desconto de cada candidato: percentual por item, arredondado para baixo, com o
   teto; valor fixo distribuído proporcionalmente entre os itens elegíveis, com o resto em
   centavos no item de maior valor; frete grátis zera o frete.
4. Escolhe o de maior desconto (RN-066).

Os mesmos casos de teste valem para o carrinho e para o pedido, porque é a mesma função.
