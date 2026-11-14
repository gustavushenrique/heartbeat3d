# Convenções do modelo de dados

> O que toda tabela herda antes de existir. O **contrato HTTP** está em
> [`../api/conventions.md`](../api/conventions.md); o **estilo de código**, em
> [`padroes-de-codigo.md`](./padroes-de-codigo.md). O mapa da documentação está em
> [`../README.md`](../README.md).

## Escopo

Uma loja só, de um dono só. **Não há multi-tenancy**: não existe `conta_id`, e todas as
tabelas pertencem à mesma loja. Quem separa o que cada pessoa vê é o **papel** (`CLIENTE`
ou `ADMIN`, RN-014) e o **dono do registro** (`usuario_id` em pedido, chamado, endereço).

Se um dia a plataforma atender mais de uma loja, a raiz de isolamento entra como coluna em
toda tabela, com FK composta, como nos outros projetos. Não antes: isolamento sem segundo
inquilino é custo sem uso.

## Nomenclatura

- Tabelas e colunas em `snake_case`, **em português**, no singular (`produto`,
  `pedido_item`).
- Chave primária sempre `id`. Chave estrangeira `<entidade>_id`.
- Booleanos afirmativos (`ativo`, `visivel`, `principal`), nunca negativos.
- Enums em `SCREAMING_SNAKE` no valor gravado, documentados na feature.
- Valor em centavos termina em `_centavos` (`preco_centavos`). Peso em `_g`, medida em
  `_mm`, tempo em `_min`. A unidade no nome evita a conversão errada que compila.

## Tipos

| Uso | Tipo Postgres | Observação |
|---|---|---|
| Chave primária | `uuid` | UUIDv7 gerado na aplicação, antes do `INSERT` |
| Dinheiro | `bigint` | **Centavos inteiros** (RN-151). Nunca `float`, nunca `numeric` com casas |
| Percentual | `numeric(7,4)` | `15.0000` para 15%. Usado em cupom, taxas e margem |
| Peso | `integer` | Gramas |
| Medida | `integer` | Milímetros |
| Data sem hora | `date` | Validade de cupom, data de compra de filamento |
| Data com hora | `timestamptz` | Sempre UTC |
| Texto | `text` | Limites de tamanho com `CHECK`, não com `varchar(n)` |
| E-mail | `citext` | Exige a extensão `citext` |
| CPF, CNPJ, CEP, telefone | `text` | Só dígitos, conferidos por `CHECK` de formato |
| Cor | `text` | `#rrggbb`, conferido por `CHECK` |
| Lista pequena e fechada | `text[]` | Ex.: linhas da prévia. Lista que cresce ou é consultada vira tabela |
| Dado sem esquema fixo | `jsonb` | Só para cópia histórica (snapshot do item no pedido) e payload de webhook |

**Por que centavos e não string decimal**, como nos outros projetos: aqui não há rateio nem
base de cálculo de imposto. Centavos inteiros são exatos, são o formato de todo gateway de
pagamento e já são o que o front usa. Percentual continua decimal porque 15% de R$ 84,90 tem
arredondamento, e a regra dele (RN-067) é explícita.

## Extensões

| Extensão | Para quê | O que quebra sem ela |
|---|---|---|
| `citext` | E-mail sem diferenciar maiúscula (RN-001) | A unicidade vira comparação manual, e alguém esquece o `lower()` |
| `unaccent` | Busca de produto sem acento ("organizacao" acha "organização") | A busca do catálogo e do terminal (Ctrl+K) falha em português |
| `pg_trgm` | Índice para a busca por trecho de texto | A busca vira varredura da tabela |

## Campos de auditoria

```
criado_em      timestamptz not null default now()
atualizado_em  timestamptz not null default now()
excluido_em    timestamptz null
```

- **Exclusão lógica** em tudo que participa de pedido ou histórico (RN-153). Toda consulta
  padrão filtra `excluido_em is null`.
- **Exceções:** `evento_auditoria` e `evento_pagamento` são só de inclusão: sem
  `atualizado_em` nem `excluido_em`.
- Índices únicos são **parciais**: `unique (slug) where excluido_em is null`.

## Enums

Gravados como `text` com `CHECK`, **não** como `enum` nativo. Alterar enum nativo trava a
tabela e não permite remover valor; `CHECK` muda em migração simples.

Cada enum aparece em quatro lugares, que **mudam juntos**: o `CHECK` da coluna, as
constantes em `internal/domain`, o `oneof` do binding e o tipo TypeScript do front. Um teste
trava a sincronia entre os dois do Go.

## Cópia histórica

Pedido não aponta para o estado atual do produto. O item do pedido guarda **cópia** do que
foi vendido (RN-075): título, opção, material, cores, acabamento, texto, preço unitário e a
composição do kit. A FK para `produto` existe para relatório, mas a tela do pedido lê só a
cópia. Sem isso, editar o preço de um produto mudaria pedidos já pagos.

## Fuso horário

O banco roda em UTC. Regra com significado de calendário (validade de cupom, faturamento do
dia, prazo de envio) usa `America/Sao_Paulo`, convertido uma vez, na borda da aplicação.
Validade de cupom "até 30/11" vale até 23:59:59 de 30/11 em São Paulo.

## Números legíveis

Pedido (`#0014`), chamado (`#0003`) e orçamento (`#0001`) têm um número sequencial além do
UUID. A sequência é uma `sequence` do Postgres por entidade; o número é formatado com zeros
à esquerda na resposta. Sequência pode pular número quando uma transação falha, e isso é
aceito: número legível é para conversa, não para contagem fiscal. (RN-076 fala em "sem
buracos por concorrência": dois pedidos nunca recebem o mesmo número.)
