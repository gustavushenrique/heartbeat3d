# Clientes: dados, telefones e endereços

> **Regras:** RN-016, RN-020 a RN-024.
>
> **Telas:** `/conta/dados`, `/conta/enderecos` e o passo de endereço do checkout.
>
> **Rotas:** `GET`/`PUT /sessao` em [`../api/endpoints.md`](../api/endpoints.md#sessão-e-dados-do-cliente).
> Módulo 2 do [cronograma](../cronograma-backend.md).

## Decisão de modelagem

**Telefone e endereço são tabelas, não colunas.** A tela já permite vários de cada, com um
principal e a marca de WhatsApp. Coluna `telefone_2`, `telefone_3` vira migração a cada
pedido de "mais um".

**O pedido não aponta para o endereço do cliente: copia.** Editar o endereço de casa depois
da compra não pode mudar para onde o pedido foi enviado (RN-075).

**A edição substitui a lista inteira.** A tela envia telefones e endereços completos num
`PUT /sessao`, como já faz com o mock. Linha que sumiu da lista é excluída (lógica); linha
sem `id` é criada; linha com `id` de outro usuário é recusada como 404 (RN-016).

---

## `telefone`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `usuario_id` | uuid | não | FK → `usuario` |
| `numero` | text | não | Só dígitos, DDD + número, 10 ou 11 (RN-021) |
| `rotulo` | text | não | "Celular", "Trabalho" |
| `whatsapp` | boolean | não | |
| `principal` | boolean | não | Exatamente um por usuário, se houver algum (RN-023) |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (usuario_id) where principal and excluido_em is null`

---

## `endereco`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `usuario_id` | uuid | não | FK → `usuario` |
| `rotulo` | text | não | "Casa", "Trabalho" |
| `destinatario` | text | não | Quem recebe |
| `cep` | text | não | 8 dígitos |
| `logradouro` | text | não | |
| `numero` | text | não | Texto: "s/n", "120-A" |
| `complemento` | text | sim | |
| `bairro` | text | não | |
| `cidade` | text | não | |
| `uf` | text | não | Sigla, `CHECK` contra as 27 UFs |
| `principal` | boolean | não | Exatamente um por usuário, se houver algum (RN-023) |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Índices**
- `unique (usuario_id) where principal and excluido_em is null`

**Nota:** o preenchimento pelo CEP (rua, bairro, cidade) é consulta do front a um serviço
público. O servidor não confia nele: valida os campos como chegaram (RN-022).
