# Padrões de código

> Como se escreve código neste projeto, dos dois lados. **Forma do dado** está em
> [`conventions.md`](./conventions.md); **contrato HTTP**, em
> [`../api/conventions.md`](../api/conventions.md).

---

## 1. Idioma

### Comentário, docstring e log: português

Tudo que é prosa dentro do código é português do Brasil.

**Mensagem de log é minúscula; `message` de resposta começa com maiúscula.** O log é para
quem opera e segue a convenção do Go; a `message` do envelope é para quem usa a loja
([`../api/conventions.md`](../api/conventions.md) §1).

```go
slog.InfoContext(ctx, "cupom aplicado ao pedido",
    "pedido_id", pedido.ID,
    "cupom_id",  cupom.ID,
    "origem",    "CLIENTE",
)
```

### Identificador: onde fica a fronteira

**A linguagem é inglês; o domínio é português.**

| O que é | Exemplo | Idioma |
|---|---|---|
| Mecanismo em Go | `FindByID`, `Create`, `ctx`, `err` | inglês |
| Domínio em Go | `domain.Pedido`, `PrecoCentavos`, `cupomRepo` | português |
| Mecanismo no front | `useQuery`, `parse`, `render` | inglês |
| Domínio no front, código novo | `aplicarCupom`, `valorDoKit` | português |
| Campo espelhado de coluna e de payload | `preco_centavos`, `forma_pagamento` | português, **fixo** |
| Variável de ambiente | `DATABASE_URL`, `JWT_SECRET` | inglês |

**O front existente fica como está.** Os tipos e funções de `app/src` nasceram em inglês
(`ProductSummary`, `priceCents`) sobre o contrato do mock. Cada módulo, ao integrar com a
API, troca os tipos daquele módulo pelos campos do contrato v1 (`preco_centavos`), porque
campo que espelha payload não se traduz. Renomear o resto sem integração é refatoração sem
valor funcional e não entra.

---

## 2. Estilo de comentário

Frase completa, explicando **o porquê**. Comentário que repete o que a linha faz é ruído.

O teste: apague o código e leia só o comentário. Se ainda ensina alguma coisa, presta.

**Presta:**

```go
// RN-069: a reserva trava a linha do cupom. Sem o FOR UPDATE, dois checkouts
// simultâneos leem "9 de 10 usos" e os dois passam, e o cupom fecha com 11.
```

**Não presta:**

```go
// Busca o cupom pelo código.
```

O que mais merece comentário: decisão contra-intuitiva, armadilha conhecida e regra de
negócio implementada, **citando o número da RN**, que liga o código ao catálogo.

---

## 3. Go

- **Imports em três grupos:** stdlib, externos, internos. `goimports` resolve.
- **Receiver consistente por tipo.** Se é `r` num método de `cupomRepo`, é `r` em todos.
- **Pasta `utils/` ou `helpers/` é proibida.** Cada utilidade vai para o pacote do assunto
  (`internal/credencial` para hash, `internal/handler` para resposta).
- **`ctx` é o primeiro parâmetro** de toda função com I/O.
- **Erro com contexto:** `fmt.Errorf("aplicar cupom: %w", err)`. Comparação com `errors.Is`.
- **Regra de negócio pura em `domain`**, sem banco, testada sem container: cálculo do preço
  do item, do desconto do cupom, do total do pedido, validação da senha e da frase.

## 4. Front-end

- Um componente por arquivo, props em `interface`, `strict` ligado, sem `any`.
- **Componente não chama `fetch`.** Toda chamada passa por `src/api/` (funções tipadas) e
  chega à tela por hook do TanStack Query.
- Estilo só com tokens (`var(--token)`), nunca hex no componente.
- As demais regras de interface estão em [`../front/orientacoes.md`](../front/orientacoes.md).

---

## 5. Onde cada coisa já está definida

Uma regra, um lugar.

| Assunto | Onde |
|---|---|
| Nome de tabela, coluna, enum, tipos | [`conventions.md`](./conventions.md) |
| Tipo no payload, envelope, códigos `ERR_*` | [`../api/conventions.md`](../api/conventions.md) |
| O que nunca entra em log | [`../api/conventions.md`](../api/conventions.md) §10 |
| Layout de pacotes | [`stack.md`](./stack.md) |
| Regras de negócio | [`../regras/regras-de-negocio.md`](../regras/regras-de-negocio.md) |
| Interface, tokens, acessibilidade | [`../front/orientacoes.md`](../front/orientacoes.md) |
| Commits | [`commits.md`](./commits.md) |
