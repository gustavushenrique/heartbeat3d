# Suporte: chamados

> **Regras:** RN-100 a RN-103.
>
> **Telas:** `/conta/suporte`, `/conta/suporte/novo`, `/conta/suporte/:id`,
> `/admin/suporte`.
>
> **Rotas:** `/sessao/chamados` e `/admin/chamados` em
> [`../api/endpoints.md`](../api/endpoints.md#suporte). Módulo 10 do
> [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Chamado, não chat.** Decisão de 13/11: o cliente abre, o dono responde pelo site ou
registra o contato feito por WhatsApp, ligação ou e-mail. A conversa fora do site fica fora
do sistema; o chamado guarda só o registro de que ela aconteceu.

**Foto não trafega dentro do JSON.** O mock recebe as fotos em data URL; a API recebe
`multipart/form-data`, confere tipo pelo conteúdo e tamanho (RN-100) e grava no
armazenamento. Data URL em JSON aumenta o corpo em um terço e obriga o servidor a ler a foto
inteira em memória para validar o resto.

---

## `chamado`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `numero` | bigint | não | Sequência; `#0003` |
| `usuario_id` | uuid | não | FK → `usuario` |
| `pedido_id` | uuid | sim | FK → `pedido`, do próprio usuário (RN-016) |
| `categoria` | text | não | `PAGAMENTO_DUPLICADO`, `NAO_RECEBI`, `DANIFICADO`, `NAO_CORRESPONDE_FOTOS`, `PRODUTO_ERRADO`, `TEXTO_ERRADO`, `ATRASO`, `OUTRO` |
| `status` | text | não | `ABERTO`, `EM_ANALISE`, `RESPONDIDO`, `RESOLVIDO` (RN-102) |
| `prefere_whatsapp` | boolean | não | |
| `whatsapp_numero` | text | sim | Obrigatório com `prefere_whatsapp` (RN-101) |
| `criado_em` / `atualizado_em` | timestamptz | | |

**Índices:** `unique (numero)`, `index (usuario_id, criado_em desc)`, `index (status, categoria)`

## `chamado_mensagem`

`id`, `chamado_id`, `autor` (`CLIENTE`, `LOJA`), `canal` (`SITE`, `WHATSAPP`, `TELEFONE`,
`EMAIL`), `texto` (10 a 2.000 caracteres), `usuario_id`, `criado_em`. A primeira mensagem é
a do cliente ao abrir.

## `chamado_anexo`

`id`, `chamado_id`, `nome_original`, `tipo_conteudo`, `tamanho_bytes`, `arquivo_chave`,
`criado_em`. Até 5 por chamado. Acesso por link assinado de 10 minutos (RN-103).
