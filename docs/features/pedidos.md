# Pedidos, carrinho e frete

> **Regras:** RN-046, RN-052, RN-066, RN-067, RN-070 a RN-079, RN-094, RN-159 a RN-164.
>
> **Telas:** `/carrinho`, `/checkout`, `/pedido/:id`, `/conta` (meus pedidos) e o
> histórico de pedidos no admin.
>
> **Rotas:** `POST /carrinho/calcular`, `POST /frete/cotacao`, `POST /pedidos`,
> `GET /pedidos/:id`, `GET /sessao/pedidos` em
> [`../api/endpoints.md`](../api/endpoints.md#carrinho-frete-e-pedidos). Módulos 6 e 7 do
> [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**O carrinho é do navegador, o preço é do servidor.** O carrinho continua no
`localStorage` (Zustand). A cada mudança, o front pede `POST /carrinho/calcular` e mostra o
que o servidor respondeu: preço de cada item, desconto, embrulho, total. A criação do pedido
recalcula tudo de novo (RN-070). Carrinho no banco só entra se houver motivo (carrinho
abandonado por e-mail), e não há hoje.

**Item do pedido é cópia** (RN-075). `pedido_item` guarda o que foi vendido em colunas e num
`jsonb` de detalhe (cores, linhas do texto, composição do kit). A FK para produto e opção
serve a relatório; a tela lê só a cópia.

**Endereço de entrega é cópia**, não FK para `endereco`. O cliente pode editar ou apagar o
endereço depois; o pedido continua com o endereço para onde foi enviado.

**Cotação de frete tem prazo.** `POST /frete/cotacao` grava a cotação e devolve um id por
opção. O pedido referencia esse id, que vale 30 minutos (RN-072). Sem isso, o cliente
poderia mandar um valor de frete qualquer.

**`ATRASADO` é derivado, não status** (RN-077): pedido que passou da data prevista de envio
sem ter sido enviado. Como status, ele precisaria de uma rotina para entrar e outra para
sair, e brigaria com `IMPRIMINDO`.

---

## `cotacao_frete`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK; vai para o cliente como `cotacao_id` |
| `cep` | text | não | |
| `itens_hash` | text | não | SHA-256 dos itens cotados, em forma canônica: o pedido precisa ter os mesmos (RN-160) |
| `subtotal_centavos` | bigint | não | Subtotal sobre o qual o frete grátis foi decidido (RN-159) |
| `opcoes` | jsonb | não | `[{ id, servico, transportadora, nome, prazo_dias, valor_centavos, valor_original_centavos, gratis }]` |
| `expira_em` | timestamptz | não | 30 minutos (RN-072) |
| `criado_em` | timestamptz | não | |

Sem `atualizado_em` nem exclusão lógica: a cotação nunca muda, e o worker apaga as vencidas
há mais de 1 dia. Sem FK para usuário: visitante também cota.

**Embalagem.** O pacote de cada item sai do peso embalado e das medidas da embalagem da
opção do produto (`produto_opcao`) ou, na placa montada, do formato (`formato`, migração
000008). O kit soma as embalagens das peças. Quem decide como juntar os pacotes numa caixa é o
Melhor Envio. Os valores do seed são provisórios até a PN-025.

## `pedido`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `numero` | bigint | não | Sequência; exibido `#0014` (RN-076) |
| `usuario_id` | uuid | não | FK → `usuario` (a conta criada na hora, se preciso, RN-073) |
| `status` | text | não | RN-077 |
| `cliente_nome` / `cliente_email` / `cliente_cpf` / `cliente_telefone` | text | não | Cópia do checkout |
| `entrega_cep`, `entrega_logradouro`, `entrega_numero`, `entrega_complemento`, `entrega_bairro`, `entrega_cidade`, `entrega_uf`, `entrega_destinatario` | text | | Cópia do endereço |
| `cpf_em_outra_conta` | boolean | não | PN-032: o CPF do checkout é de outra conta |
| `cotacao_id` | uuid | não | Único: uma cotação vira no máximo um pedido (RN-079). Sem FK: o worker apaga a cotação |
| `frete_opcao_id` / `frete_servico` / `frete_transportadora` / `frete_nome` | text | não | Cópia da opção ("me-1", `ENTREGA`, "Correios", "PAC") |
| `frete_prazo_dias` | integer | sim | Nulo na retirada |
| `dias_producao` | integer | não | O maior entre os itens, para a previsão no pagamento |
| `texto_conferido_em` | timestamptz | sim | RN-165; nulo sem texto personalizado |
| `subtotal_centavos` | bigint | não | Soma dos itens antes do desconto |
| `desconto_centavos` | bigint | não | Cupom |
| `desconto_pagamento_centavos` | bigint | não | Desconto do Pix (RN-086); 0 no cartão |
| `frete_centavos` | bigint | não | Depois do frete grátis, se houver |
| `embrulho_centavos` | bigint | não | 0 sem embrulho |
| `total_centavos` | bigint | não | `CHECK` = subtotal − descontos + frete + embrulho |
| `forma_pagamento` | text | não | `PIX`, `CARTAO` (RN-080) |
| `pagamento_expira_em` | timestamptz | não | Prazo para pagar: 15 min no Pix, 1 h no cartão (RN-082) |
| `pago_em` | timestamptz | sim | Quando o gateway confirmou o pagamento (RN-081) |
| `envio_previsto_em` | date | sim | Pago em + dias de produção, em dias úteis (RN-077). Nulo antes do pagamento |
| `nova_previsao_envio_em` | date | sim | A nova previsão informada pelo admin no atraso (RN-077) |
| `presente` | boolean | não | RN-074 |
| `presente_mensagem` | text | sim | Até 200 caracteres |
| `presente_embrulho` | boolean | não | |
| `previsao_envio` | date | sim | Calculada no pagamento (RN-091) |
| `etiqueta_id` | text | sim | Id do envio no Melhor Envio, gravado ao gerar a etiqueta (RN-162) |
| `etiqueta_centavos` | bigint | sim | O que a etiqueta custou; a diferença para `frete_centavos` é da loja (RN-162) |
| `rastreio_codigo` | text | sim | Gravado com a etiqueta; obrigatório de `AGUARDANDO_POSTAGEM` em diante (RN-094) |
| `chave_idempotencia` | uuid | não | Único (RN-079) |
| `requisicao_hash` | text | não | SHA-256 do corpo normalizado: a mesma chave com outro conteúdo é recusada |
| `pago_em` / `etiqueta_gerada_em` / `enviado_em` / `entregue_em` / `cancelado_em` | timestamptz | sim | `enviado_em` é a postagem (RN-163) |
| `motivo_cancelamento` | text | sim | |
| `criado_em` / `atualizado_em` | timestamptz | | Pedido não tem exclusão |

**Índices**
- `unique (numero)`, `unique (chave_idempotencia)`, `unique (cotacao_id)`
- `index (usuario_id, criado_em desc)`, `index (status, criado_em)`, `index (cliente_cpf)`

**Número sem buraco (RN-076):** um contador numa linha (`pedido_contador`), atualizado dentro
da transação do pedido. Uma sequência do Postgres pularia número quando a transação desfaz.

**Token do link (RN-078) não é gravado:** é o HMAC do id do pedido com uma chave derivada do
segredo do JWT (rótulo próprio). A repetição do mesmo checkout devolve o mesmo token, e não há
coluna de segredo para vazar. O módulo 9 acrescenta `etiqueta_id`, `etiqueta_centavos`,
`rastreio_codigo`, `previsao_envio` e as datas de status; as colunas acima são as do módulo 7.1.

**Contra o pedido duplicado (RN-079):** a criação trava a chave e a cotação com
`pg_advisory_xact_lock` até o fim da transação. O segundo envio simultâneo espera o primeiro e
encontra o pedido dele.

## `pedido_item`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pedido_id` | uuid | não | FK → `pedido` |
| `tipo` | text | não | `PRODUTO`, `KIT`, `PLACA_MONTADA` |
| `produto_id` / `produto_opcao_id` / `kit_id` | uuid | sim | Para relatório; conforme o tipo |
| `titulo` | text | não | Cópia |
| `opcao_nome` | text | sim | "Padrão", "24 × 12 cm" |
| `material` | text | não | `PLA` / `PETG` |
| `acabamento` | text | sim | |
| `paleta` | text | sim | Nome da paleta |
| `texto_personalizado` | text | sim | Conferido no admin (RN-047) |
| `detalhe` | jsonb | não | Opção, material, acabamento, linhas do modelo, a regra do texto na compra (para a correção seguir a mesma), a placa montada e as peças do kit |
| `quantidade` | integer | não | `>= 1` |
| `preco_unitario_centavos` | bigint | não | |
| `desconto_centavos` | bigint | não | Parte do cupom neste item |
| `total_centavos` | bigint | não | |
| `ordem` | integer | não | A posição no checkout |
| `dias_producao` | integer | não | Do produto, kit ou montador na compra |
| `texto_corrigido_em` | timestamptz | sim | Última correção do cliente (RN-075), marcada para o admin |
| `filamento_g` / `impressao_min` | integer | sim | Cópia da opção, para o financeiro. **Entram no módulo 11**, com os valores medidos (PN-025) |

## `pedido_historico`

`id`, `pedido_id`, `status_anterior`, `status_novo`, `origem` (`CLIENTE`, `ADMIN`,
`WEBHOOK`, `SISTEMA`), `usuario_id` (nulo fora do admin), `observacao`, `criado_em`. É a
linha do tempo da tela do pedido. A mudança feita pelo rastreio (RN-163) entra com origem
`SISTEMA`.

## `pedido_rastreio`

Os eventos de entrega vindos do Melhor Envio (RN-163), mostrados ao cliente abaixo da linha do
tempo. Só inclusão: o evento não muda depois de gravado.

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `pedido_id` | uuid | não | FK → `pedido` |
| `situacao` | text | não | A situação como o Melhor Envio devolve (postado, em trânsito, entregue…) |
| `descricao` | text | sim | Texto do evento, quando vier |
| `ocorrido_em` | timestamptz | não | Quando aconteceu, segundo a transportadora |
| `criado_em` | timestamptz | não | Quando a loja soube |

`unique (pedido_id, situacao, ocorrido_em)`: a consulta repetida não duplica o evento. O formato
exato depende do que a API devolve (PT-064).
