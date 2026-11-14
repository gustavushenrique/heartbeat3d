# Comunidade: lista de espera, newsletter e changelog

> **Regras:** RN-032, RN-120 a RN-124.
>
> **Telas:** "Me avise quando sair" na página de produto em breve, `/changelog`,
> formulário do rodapé, aba "Lista de espera" em `/admin/orcamentos`. O cadastro do
> changelog no admin **ainda não existe**.
>
> **Rotas:** `POST /produtos/:slug/avise-me`, `POST /newsletter`,
> `GET /newsletter/descadastrar`, `GET /changelog` e o grupo admin em
> [`../api/endpoints.md`](../api/endpoints.md#comunidade). Módulo 12 do
> [cronograma](../cronograma-backend.md).

## Decisão de modelagem

**Consentimento é registro, não marca.** A newsletter guarda quando, de onde (IP) e **qual
texto** a pessoa aceitou (RN-122). Um booleano `aceitou = true` não prova nada numa
reclamação; o registro prova.

---

## `aviso_disponibilidade`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `produto_id` | uuid | não | FK → `produto` |
| `email` | citext | não | |
| `usuario_id` | uuid | sim | Se estava logado |
| `avisado_em` | timestamptz | sim | Preenchido quando o e-mail "saiu!" vai (RN-121) |
| `criado_em` | timestamptz | não | |

**Índices:** `unique (produto_id, email)`

## `inscricao_newsletter`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `email` | citext | não | Único |
| `consentimento_texto` | text | não | O texto exato que estava na tela |
| `consentimento_em` | timestamptz | não | |
| `consentimento_ip` | inet | não | |
| `token_descadastro_hash` | text | não | Link de descadastro sem login |
| `descadastrado_em` | timestamptz | sim | |
| `criado_em` / `atualizado_em` | timestamptz | | |

Reinscrever quem se descadastrou grava novo consentimento.

## `versao_changelog`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `versao` | text | não | `v1.4.0`, único |
| `data` | date | não | |
| `titulo` | text | não | |
| `itens` | text[] | não | O que mudou |
| `publicada` | boolean | não | RN-124 |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |
