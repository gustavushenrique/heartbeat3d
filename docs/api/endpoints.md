# API — Endpoints v1

> **Contrato.** Cada grupo entra com o módulo indicado no
> [cronograma](../cronograma-backend.md); no ar até agora: acesso, sessão e dados do cliente,
> CEP e catálogo (módulos 1 a 3). Toda resposta segue o envelope de
> [`conventions.md`](./conventions.md); toda regra citada está em
> [`../regras/regras-de-negocio.md`](../regras/regras-de-negocio.md).
>
> A versão legível por máquina, com os mesmos dados, é `api/openapi.yaml`, preenchida
> módulo a módulo ([`../base/stack.md`](../base/stack.md#testes)).
>
> A coluna **Mock** mostra a rota que o front chama hoje no MSW
> ([`contrato-mock.md`](./contrato-mock.md)). Quando o módulo migra, o front passa a chamar a
> rota v1 e o handler do mock é apagado ([`../front/integracao-com-a-api.md`](../front/integracao-com-a-api.md)).

## Convenções gerais

| Aspecto | Valor |
|---|---|
| Base | `/api/v1` (desenvolvimento: `http://localhost:8080/api/v1`, pelo proxy do Vite) |
| Content-Type | `application/json; charset=utf-8`; `multipart/form-data` só onde há arquivo |
| Autenticação | `Authorization: Bearer <access_token>` **e** cookie `hb3d_fgp` (RN-011) |
| Refresh | Cookie `hb3d_refresh`, `HttpOnly`, `SameSite=Strict`, Path `/api/v1/auth` |
| Versionamento | Quebra de contrato vai para `/v2`, com a v1 mantida em paralelo |
| Caminhos | Em português, como o modelo. Exceção: `/auth`, vocabulário de protocolo |
| Turnstile | Rotas marcadas com ✓T exigem `turnstile_token` no corpo (RN-158) |
| Limites | Qualquer rota pode responder 429 com `Retry-After`; `/auth`, `/carrinho/calcular`, `/newsletter`, `/orcamentos` e `/avise-me` têm teto menor (RN-154) |

O front chama a API com credenciais (`credentials: 'include'`), porque os cookies são do
servidor. O `access_token` vem no corpo e fica **só em memória**.

---

## Acesso

Módulo 1 · feature [`acesso.md`](../features/acesso.md) · RN-001 a RN-016

### Resposta de sessão

Login, verificação do cadastro, verificação de código e refresh respondem com:

```json
{
  "access_token": "<jwt>",
  "expira_em_segundos": 900,
  "usuario": { "id": "019a…", "nome": "Ana Souza", "email": "ana@exemplo.com", "papel": "CLIENTE", "tem_senha": true }
}
```

| Método | Rota | Mock | Corpo → Resposta | Erros |
|---|---|---|---|---|
| POST | `/auth/cadastro` ✓T | `POST /auth/register` | `{ nome, email, senha }` → **202** `{ reenvio_em_segundos, validade_em_minutos }`, igual exista ou não o e-mail (RN-006) | `ERR_VALIDACAO`, `ERR_SENHA_FRACA`, `ERR_REENVIO_CEDO_DEMAIS` |
| POST | `/auth/cadastro/verificar` | — (novo) | `{ email, codigo }` → **200** sessão. E-mail sem cadastro pendente responde como código errado (RN-006) | `ERR_CODIGO_INVALIDO`, `ERR_CODIGO_EXPIRADO` |
| POST | `/auth/cadastro/reenviar-codigo` ✓T | — (novo) | `{ email }` → **202** | `ERR_REENVIO_CEDO_DEMAIS` |
| POST | `/auth/login` ✓T | `POST /auth/login` | `{ email, senha }` → **200** sessão | `ERR_CREDENCIAIS_INVALIDAS`, `ERR_CONTA_SEM_SENHA`, `ERR_EMAIL_NAO_VERIFICADO` |
| POST | `/auth/codigo` ✓T | `POST /auth/password/code` | `{ email }` → **202** sempre (RN-006, RN-009) | `ERR_REENVIO_CEDO_DEMAIS` |
| POST | `/auth/codigo/verificar` | `POST /auth/password/verify` | `{ email, codigo }` → **200** sessão; desfaz o bloqueio de senha (RN-008) | `ERR_CODIGO_INVALIDO`, `ERR_CODIGO_EXPIRADO` |
| POST | `/auth/refresh` | — (novo) | cookies → **200** sessão + refresh novo | `ERR_NAO_AUTENTICADO`, `ERR_SESSAO_EXPIRADA`, `ERR_SESSAO_REVOGADA` |
| POST | `/auth/logout` | `POST /auth/logout` | → **200**, idempotente; apaga os cookies. A sessão é identificada pelo cookie de refresh, sem token de acesso | |
| PUT | `/sessao/senha` | `PUT /me/password` | `{ senha_atual?, nova_senha }` → **200**. `senha_atual` dispensada na janela de RN-009 e em conta sem senha. Encerra as outras sessões (RN-013) | `ERR_SENHA_FRACA`, `ERR_SENHA_ATUAL_INCORRETA` |

| GET | `/admin/sessao` | — (novo) | Admin → **200** `usuario`. O painel chama a cada tela para conferir o papel, lido do banco (RN-014) | `ERR_NAO_AUTENTICADO`, `ERR_SEM_PERMISSAO` |

**`ERR_SENHA_FRACA`** traz `data.campos.senha` com a lista do que falta: `"Falta: letra
maiúscula, caractere especial"`. Em `PUT /sessao/senha` a chave é `nova_senha`, o nome do campo
da tela.

**Cadastro com e-mail que já tem conta** responde o mesmo 202 (RN-006). Nada muda na conta, e o
dono recebe um e-mail avisando da tentativa.

**Todas as rotas ✓T** respondem `ERR_VERIFICACAO_HUMANA` sem `turnstile_token` válido, antes de
qualquer outra regra (RN-158). O token é de uso único: cada envio do formulário pede outro.

---

## Sessão e dados do cliente

Módulo 2 · feature [`clientes.md`](../features/clientes.md) · RN-016, RN-020 a RN-024

| Método | Rota | Mock | Descrição |
|---|---|---|---|
| GET | `/sessao` | `GET /me` | Usuário com `cpf`, `telefones[]`, `enderecos[]`, `tem_senha` |
| PUT | `/sessao` | `PUT /me` | `{ nome, cpf?, telefones[], enderecos[] }`. Listas substituem as atuais |
| GET | `/sessao/pedidos` | — | Paginada. Módulo 7: ver [Carrinho, frete e pedidos](#carrinho-frete-e-pedidos) |
| GET | `/sessao/chamados` | `GET /me/tickets` | Módulo 10 |

| GET | `/ceps/:cep` | — (novo) | Pública. `{ cep, logradouro, bairro, cidade, uf }` de um CEP de 8 dígitos. Ajuda de preenchimento (RN-025) |

Erros: `ERR_VALIDACAO` (caminho completo: `enderecos[1].cep`), `ERR_DOCUMENTO_INVALIDO`,
`ERR_CPF_EM_USO` (409, CPF já usado em outra conta, RN-020), `ERR_CPF_TRAVADO` (409, troca do CPF
depois do primeiro pedido pago, RN-020),
`ERR_REGISTRO_NAO_ENCONTRADO` (telefone ou endereço de outro usuário, RN-016). Na consulta de
CEP: `ERR_CEP_NAO_ENCONTRADO` (404) e `ERR_SERVICO_INDISPONIVEL` (503); nenhum dos dois impede
salvar o endereço.

`PUT /sessao`: `telefones` e `enderecos` são obrigatórias, mesmo vazias, e têm até 5 itens.
Item novo vai sem `id`. CPF, telefone e CEP vão só com dígitos; `cpf: null` apaga o CPF.

---

## Catálogo

Módulo 3 · feature [`catalogo-e-produtos.md`](../features/catalogo-e-produtos.md),
[`personalizacao.md`](../features/personalizacao.md) · RN-030 a RN-038, RN-040, RN-050 a
RN-054. Públicas.

| Método | Rota | Mock (apagado) | Descrição |
|---|---|---|---|
| GET | `/categorias` | — (era fixo no front) | Raízes na ordem do menu, com `titulo`, `comando`, `descricao` e `subcategorias[]`. Contagem só de produtos à venda; a da raiz soma a das subcategorias |
| GET | `/produtos` | `GET /products` | Cards. Filtros: `categoria` (raiz, inclui as subcategorias), `subcategoria`, `profissao`, `busca` (2 a 60 caracteres, sem acento). Só `ATIVO` e visível (RN-031) |
| GET | `/produtos/:slug` | `GET /products/:slug` | Card + `descricao`, `dias_producao`, `opcoes[]`, `materiais[]`, `paletas_oferecidas[]`, `especificacoes[]`, `personalizacao`. Oculto responde; inativo e rascunho são 404 |
| GET | `/paletas` | `GET /palettes` | Com `disponivel_em[]`: materiais em que as quatro cores estão disponíveis (RN-038) |
| GET | `/cores` | `GET /filaments` | Todas, com `disponivel`, `materiais[]` e `hex`. A indisponível vem marcada, porque ainda pinta pedidos antigos (RN-040) |
| GET | `/profissoes` | `GET /professions` | Só as que têm produto à venda, com `quantidade_produtos` |
| GET | `/montador` | `GET /builder` | Formatos, acabamentos, materiais e frases disponíveis, `frase_propria`, `preco_base_centavos` e `padroes` ajustados ao disponível. As cores vêm de `/cores` |
| GET | `/kits` | `GET /kits` | Kits à venda (RN-051), com `preco_centavos`, `preco_avulso_centavos`, `economia_centavos` |
| GET | `/kits/:slug` | `GET /kits/:slug` | Oculto responde; kit com peça fora de venda é 404 |
| GET | `/banners` | — (novo, entrega 7.3) | Banners no ar da home, na ordem (RN-170 a RN-173). Cada um com `botoes[]` (`rotulo`, `href` já montado), `produto` (card, ou `null`), `linhas_previa`, `legenda` e `cupom` (`codigo`, `tipo`, `percentual`, `valor_centavos`, `desconto_maximo_centavos`, ou `null`) e `imagem` (`url`, `largura`, `altura`, ou `null`). Banner cujo produto, destino ou cupom saiu de cena não vem |
| GET | `/banners/imagens/:id` | — (novo, RN-172) | O arquivo da imagem de fundo, só de banner no ar (senão 404 `ERR_IMAGEM_NAO_ENCONTRADA`). `Cache-Control: public, max-age=31536000, immutable`: o id muda a cada envio |

Card de produto (item de `GET /produtos`):

```json
{
  "id": "019a…", "slug": "http-200-ok", "titulo": "HTTP/1.1 200 OK", "tipo": "PLACA",
  "tipo_rotulo": "Placa de porta", "categoria": "decoracao", "subcategoria": "porta",
  "linhas_previa": ["HTTP/1.1 200 OK", "…"], "ilustracao": null,
  "acabamento": { "slug": "texturizada", "nome": "Texturizada" },
  "paleta_padrao": "deep", "paletas": ["dark", "light", "deep"],
  "preco_a_partir_de_centavos": 7990, "quantidade_opcoes": 2,
  "disponibilidade": "DISPONIVEL", "previsao_texto": null,
  "selo": null, "profissoes": []
}
```

- **`preco_a_partir_de_centavos`** é a opção ativa mais barata mais o menor acréscimo de
  material (RN-054). **`paletas`** são só as que podem ser oferecidas em algum material do
  produto; a padrão que saiu de oferta é trocada pela primeira oferecida.
- **No detalhe**, cada opção (`TAMANHO` ou `NIVEL`) traz `preco_centavos` em PLA, sem o
  acréscimo do material; `paletas_oferecidas[]` diz em quais materiais do produto cada paleta
  pode ser escolhida.
- **Identificadores:** paleta, cor, material, formato, acabamento e frase pelo slug; produto,
  opção e kit pelo id.
- **Cache:** toda rota do catálogo responde com `ETag` e `Cache-Control: public, no-cache`: o
  cliente guarda, mas confere a cada uso. Com `If-None-Match` igual, volta 304 sem corpo. O que
  o admin salva aparece na hora (módulo 4). Erro não é guardado.
- **Erros:** `ERR_VALIDACAO` (filtro fora do formato de slug, `busca` curta ou longa demais, em
  `data.campos`), `ERR_PRODUTO_NAO_ENCONTRADO` e `ERR_KIT_NAO_ENCONTRADO` (404).
- **Destaque de cupom (7.2, RN-065):** `GET /produtos/:slug` traz `cupons_destaque[{ codigo,
  texto }]`, com os cupons por código, ativos, dentro da validade e marcados para destaque, cujo
  escopo alcança o produto. Lista vazia quando não há.
- **Ainda não entram:** as imagens do produto (módulo 5, PT-026). Campo novo não quebra o contrato.

---

## Carrinho, frete e pedidos

Módulos 6 e 7 · feature [`pedidos.md`](../features/pedidos.md),
[`cupons.md`](../features/cupons.md) · RN-060 a RN-079

### Item no corpo

```json
{ "tipo": "PRODUTO", "produto_opcao_id": "019a…", "material": "petg", "paleta": "deep",
  "texto_personalizado": "Location: /quarto", "quantidade": 1 }
```

`tipo: "KIT"` leva `kit_id` e `paleta`; `tipo: "PLACA_MONTADA"` leva `placa`
(`formato`, `material`, `acabamento`, `cor_base`, `cor_texto`, `cor_destaque` e `frase`, o slug
de uma frase pronta, ou `linhas[]`, a frase própria). Tudo pelo slug, menos opção e kit, pelo id.
Quantidade de 1 a 99, até 50 itens. **Nenhum item leva preço.**

**O carrinho calcula mesmo com item indisponível** (módulo 6). Item que o pedido recusaria volta
com `disponivel: false` e `problema { codigo, mensagem, campos? }`, fora do subtotal, para a tela
marcar o item em vez de esconder o carrinho inteiro. Os códigos são os da recusa do pedido
(`ERR_ITEM_INDISPONIVEL`, `ERR_PLACA_INVALIDA`, `ERR_TEXTO_INVALIDO`); quem recusa de fato é o
`POST /pedidos` (RN-071). Corpo fora do formato é `ERR_VALIDACAO`.

| Método | Rota | Mock | Corpo → Resposta | Erros |
|---|---|---|---|---|
| POST | `/carrinho/calcular` | — | Sessão opcional. `{ itens[], embrulho?, cupom?, cpf? }` → **200** `{ itens[{ indice, tipo, titulo, descricao, quantidade, preco_unitario_centavos, total_centavos, dias_producao, disponivel, problema }], subtotal_centavos, desconto_centavos, cupom_aplicado, cupom_recusado, embrulho_centavos, embrulho_preco_centavos, total_estimado_centavos, dias_producao, avisos[] }`. `embrulho_preco_centavos` vem sempre, para a tela oferecer o embrulho. Desde a 7.2: `cupom_aplicado { codigo, tipo, automatico, desconto_centavos, frete_gratis }` ou `null`; `cupom_recusado { codigo, erro, mensagem }` quando o código digitado não vale (ou perdeu para um automático maior, RN-066); `itens[].desconto_centavos`; `primeira_compra_no_checkout: true` quando há cupom de primeira compra e falta saber quem compra (visitante sem CPF, RN-064). O `cpf` vem do checkout, só dígitos | `ERR_VALIDACAO` |
| POST | `/frete/cotacao` | — | `{ cep, itens[] }` → **200** `{ cotacao_id, cep, expira_em, subtotal_centavos, frete_gratis_a_partir_de_centavos, opcoes[{ id, servico, transportadora, nome, prazo_dias, valor_centavos, valor_original_centavos, gratis }] }`. Cota só os itens disponíveis; a retirada (`servico: "RETIRADA"`, `prazo_dias: null`) vem sempre por último (RN-159 a RN-161) | `ERR_VALIDACAO`, `ERR_CEP_INVALIDO`, `ERR_ITEM_INDISPONIVEL` (nenhum item cotável), `ERR_SERVICO_INDISPONIVEL` |
| GET | `/frete/cotacao/:id` | — | → **200** a mesma resposta da cotação. Lida pelo pedido (módulo 7) e, até lá, pelo mock de pedidos | `ERR_COTACAO_NAO_ENCONTRADA`, `ERR_COTACAO_EXPIRADA` |
| POST | `/pedidos` | — | Header `Idempotency-Key` (uuid, obrigatório). Sessão opcional. `{ cliente{nome,email,cpf,telefone}, entrega?{destinatario?,cep,logradouro,numero,complemento?,bairro,cidade,uf}, cotacao_id, frete_opcao_id, forma_pagamento, itens[], presente?{mensagem?,embrulho}, texto_conferido, cupom? }`. O cupom é recalculado e reservado na mesma transação (RN-069); código que não vale recusa o pedido com o erro do cupom → **201** pedido + `token_acompanhamento`. A mesma chave devolve o mesmo pedido (RN-079); `entrega` é ignorada na retirada; `texto_conferido` é obrigatório com texto personalizado (RN-165) | `ERR_VALIDACAO`, `ERR_ITEM_INDISPONIVEL` / `ERR_PLACA_INVALIDA` / `ERR_TEXTO_INVALIDO` (com `data.campos` por item), `ERR_COTACAO_EXPIRADA`, `ERR_COTACAO_NAO_ENCONTRADA`, `ERR_PEDIDO_DUPLICADO` (409, `data.pedido_id`), `ERR_IDEMPOTENCIA_CONFLITO`, `ERR_CUPOM_*` |
| GET | `/pedidos/:id` | — | Sessão do dono ou `?token=` → pedido com itens (cópia), `texto_corrigivel` e histórico. Sem CPF nem telefone | `ERR_PEDIDO_NAO_ENCONTRADO` |
| PUT | `/pedidos/:id/itens/:item_id/texto` | — (novo) | Sessão do dono ou `?token=`. `{ texto }` (frase própria: linhas separadas por `\n`) → **200** pedido. Até a impressão começar (RN-075) | `ERR_VALIDACAO`, `ERR_TEXTO_TRAVADO` (409), `ERR_PEDIDO_NAO_ENCONTRADO` |
| GET | `/sessao/pedidos` | — | Paginada: `{ itens[{ id, numero, numero_exibido, status, criado_em, total_centavos, itens[{titulo, quantidade}] }], total, pagina, por_pagina }` | |

---

## Pagamentos

Módulo 8 · feature [`pagamentos.md`](../features/pagamentos.md) · RN-080 a RN-089 · gateway
Mercado Pago, API de Orders

**Condições de pagamento nas respostas que já existem.** O servidor calcula, e a tela só mostra
(RN-150):

- `GET /produtos/:id`: `preco_pix_centavos` no "a partir de" e em cada opção (RN-086).
- `POST /carrinho/calcular`: `pagamento { pix_desconto_percentual, pix_desconto_centavos,
  pix_total_estimado_centavos, parcelas { maximo, sem_juros[{ parcelas, a_partir_de_centavos }] } }`.
  A escada vem do servidor, como o `frete_gratis_a_partir_de_centavos` da cotação, porque o total
  com frete só fecha no checkout (RN-085).
- `POST /pedidos` e `GET /pedidos/:id`: `forma_pagamento` só `PIX` ou `CARTAO`;
  `desconto_pagamento_centavos` com o desconto do Pix; `pagamento_expira_em`;
  `parcelas { maximo, sem_juros }` calculadas sobre o total; `pode_cancelar`.

| Método | Rota | Acesso | Corpo → Resposta | Erros |
|---|---|---|---|---|
| POST | `/pedidos/:id/pagamento` | dono ou `?token=` | Header `Idempotency-Key`. Pix: `{}`. Cartão: `{ token_cartao, meio, parcelas, emissor_id? }`, do formulário com os Secure Fields (RN-084). → **201** `{ id, forma, situacao, situacao_detalhe, parcelas, valor_centavos, pix { copia_cola, qr_base64, expira_em }? }`. Pix pendente devolve o mesmo Pix; cartão recusado aceita nova tentativa até o prazo (RN-082) | `ERR_VALIDACAO`, `ERR_PARCELAS_INVALIDAS`, `ERR_PAGAMENTO_JA_INICIADO`, `ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO`, `ERR_PEDIDO_NAO_ENCONTRADO`, `ERR_SERVICO_INDISPONIVEL` |
| GET | `/pedidos/:id/pagamento` | dono ou `?token=` | → **200** o último pagamento, ou `null` se ainda não houve cobrança, com o `status` do pedido. A tela consulta a cada 5 s enquanto pendente | `ERR_PEDIDO_NAO_ENCONTRADO` |
| POST | `/pedidos/:id/cancelamento` | dono ou `?token=` | `{ motivo? }` → **200** pedido. Até `NA_FILA`; pago, com estorno total automático (RN-087) | `ERR_CANCELAMENTO_NAO_PERMITIDO`, `ERR_PEDIDO_NAO_ENCONTRADO`, `ERR_SERVICO_INDISPONIVEL` |
| POST | `/webhooks/pagamentos` | assinatura `x-signature` | Notificação do Mercado Pago (`order` e `chargebacks`) → **200** sempre que a assinatura confere, mesmo para evento repetido ou desconhecido. Fora do envelope e fora do teto por IP (PT-067) | `ERR_ASSINATURA_INVALIDA` |
| POST | `/admin/pedidos/:id/estornos` | admin | Header `Idempotency-Key`. `{ valor_centavos, inclui_frete, motivo }` → **201** estorno. Manual: `{ valor_centavos, motivo, comprovante }` em `/admin/pedidos/:id/estornos/manual` | `ERR_VALIDACAO`, `ERR_ESTORNO_ACIMA_DO_PAGO`, `ERR_SEM_PAGAMENTO_APROVADO`, `ERR_SERVICO_INDISPONIVEL` |
| GET | `/admin/pedidos/:id/pagamentos` | admin | → **200** `{ pagamentos[], estornos[], valor_estornavel_centavos, sugestao_por_item[{ item_id, valor_pago_centavos }] }` (RN-083) | `ERR_PEDIDO_NAO_ENCONTRADO` |

---

## Admin: pedidos e produção

Módulo 9 · feature [`producao.md`](../features/producao.md) · RN-077, RN-090 a RN-094

| Método | Rota | Mock | Descrição |
|---|---|---|---|
| GET | `/admin/pedidos` | — (9.1) | Paginada. Filtros `status`, `busca` (número, nome, e-mail, texto personalizado), `atrasado=true`. Cada linha: número, cliente, primeiro item e quantos mais, cores e acabamento, texto, status, `atrasado`, previsão de envio, total, forma de pagamento. Traz `contagens` por status e de atrasados, para os chips e os indicadores |
| GET | `/admin/pedidos/:id` | — (9.1) | O pedido inteiro, com CPF e telefone, os itens (cópia), o histórico, `acoes` (as transições que o admin pode fazer agora, RN-077), `atrasado`, as previsões de envio, os pagamentos e os estornos. Desde a 9.3: `impressao[{ item_id, impresso_em }]`, `pecas_por_imprimir`, `impressao_aberta` (RN-179) e `contestacoes[{ contestacao_id, aberta_em }]` (RN-089) |
| PATCH | `/admin/pedidos/:id/status` | — (9.1) | `{ status, observacao? }`. Só as transições manuais da RN-077: `IMPRIMINDO → AGUARDANDO_RETIRADA` no pedido de retirada com tudo impresso (com o e-mail de RN-164, 9.2), `AGUARDANDO_RETIRADA → ENTREGUE` e `CANCELADO` (de `PAGO` ou `NA_FILA`, com estorno total automático e o cupom de volta, RN-087 e RN-088). `IMPRIMINDO` só pelo item impresso (RN-179, 9.3); `AGUARDANDO_POSTAGEM` só pela etiqueta. Erros: `ERR_TRANSICAO_INVALIDA`, `ERR_PECAS_POR_IMPRIMIR` (422), `ERR_SERVICO_INDISPONIVEL` (o estorno não saiu) |
| PUT | `/admin/pedidos/:id/previsao` | — (9.1) | `{ data, motivo? }`, a nova previsão de envio (RN-077): no histórico e por e-mail ao cliente. Só para pedido ainda não enviado; data a partir de hoje |
| GET | `/admin/contadores` | — (9.1) | `{ a_produzir, atrasados }`, para o menu do admin (PT-038) |
| POST | `/admin/pedidos/:id/etiqueta` | — (9.2) | `{ embalagem_id, peso_conteudo_g }`. Compra e gera a etiqueta no Melhor Envio (RN-162, RN-177) e leva a `AGUARDANDO_POSTAGEM`; de novo, continua do passo que falhou. Erros: `ERR_TRANSICAO_INVALIDA`, `ERR_PECAS_POR_IMPRIMIR` (422, desde a 9.3), `ERR_REMETENTE_INCOMPLETO` (422), `ERR_SALDO_INSUFICIENTE` (422, RN-178), `ERR_ETIQUETA_EM_GERACAO` (409: paga, e o código chega pelo worker em minutos), `ERR_SERVICO_INDISPONIVEL` |
| GET | `/admin/pedidos/:id/etiqueta` | — (9.2) | A etiqueta (ou `null`), com a situação, o rastreio, o custo e a cópia da caixa e do peso, e `peso_dos_itens_g`, a soma dos pesos cadastrados como referência (RN-177) |
| GET | `/admin/pedidos/:id/etiqueta/impressao` | — (9.2) | `{ url }` do PDF no Melhor Envio. `ERR_ETIQUETA_EM_GERACAO` enquanto não há código |
| GET · PUT | `/admin/configuracao` | — (9.2) | O remetente da etiqueta (RN-176), salvo inteiro |
| GET · POST | `/admin/embalagens` | — (9.2) | As caixas do envio (RN-177) |
| PUT · DELETE | `/admin/embalagens/:id` | — (9.2) | Exclusão lógica |
| GET | `/admin/producao/lotes` | — (9.3) | Os lotes dos itens não impressos de `NA_FILA` e `IMPRIMINDO`, do pagamento mais antigo ao mais novo (RN-090): `[{ cores{ paleta, base, texto, destaque, rotulo }, acabamento, material, pecas, itens[{ pedido_id, numero_exibido, status_pedido, item_id, tipo, titulo, opcao_nome, texto_personalizado, linhas_previa, placa, quantidade, pago_em }] }]` |
| PUT · DELETE | `/admin/pedidos/:id/itens/:item_id/impressao` | — (9.3) | Marca ou desmarca o item como impresso (RN-179) e devolve o pedido do admin. Marcar vale em `NA_FILA` e `IMPRIMINDO`, é idempotente e leva `NA_FILA` a `IMPRIMINDO`; desmarcar só em `IMPRIMINDO` sem etiqueta. Erros: `ERR_PEDIDO_NAO_ENCONTRADO`, `ERR_ITEM_NAO_ENCONTRADO` (404), `ERR_IMPRESSAO_FECHADA` (409) |
| GET · PUT | `/admin/configuracao/producao` | — (9.3) | `{ pecas_por_dia, prazo_base_dias }` (RN-091): de 1 a 500 e de 1 a 60. `ERR_VALIDACAO` |
| POST | `/admin/pedidos/:id/arquivos-impressao` | `POST /admin/orders/:id/svg` (apagado na 9.1) | → **202** `{ id, situacao }`. Adiado até o script de impressão (PT-023) |
| GET | `/admin/arquivos-impressao/:id` | — (novo) | Situação e link assinado de download quando pronto. Adiado (PT-023) |
| GET | `/fila` | — (9.3) | **Público.** Fila sem dado pessoal (RN-092): `{ imprimindo[{ peca, cores, cidade }], pecas_na_fila, prazo_atual_dias, prazo_base_dias, atualizada_em }`, em cache de 60 segundos (`Cache-Control: public, max-age=60`) |

---

## Admin: personalização

Módulo 4 · feature [`personalizacao.md`](../features/personalizacao.md) · RN-040 a RN-049.
Exige o papel `ADMIN` (RN-014). Contrato completo em [`api/openapi.yaml`](../../api/openapi.yaml).

| Método | Rota | Descrição |
|---|---|---|
| GET · POST | `/admin/cores` | Todas, inclusive indisponíveis, com `uso` |
| PUT · DELETE | `/admin/cores/:id` | |
| GET · POST | `/admin/formatos` | Medidas em mm, acréscimo em centavos (pode ser negativo) |
| PUT · DELETE | `/admin/formatos/:id` | |
| GET · POST | `/admin/acabamentos` | |
| PUT · DELETE | `/admin/acabamentos/:id` | |
| GET · POST | `/admin/paletas` | Quatro cores pelo slug (RN-049) |
| PUT · DELETE | `/admin/paletas/:id` | |
| GET · PUT | `/admin/montador` | Preço base, prazo, limites da frase própria, padrões, materiais e frases, salvos inteiros |

- **Edição inteira (`PUT`):** o corpo traz todos os campos editáveis; `id`, `slug` e `uso` são
  só de leitura. O slug sai do nome na criação e não muda (RN-048).
- **Listas do admin** trazem `uso` (`paletas[]`, `produtos`, `kits`, `montador`, e os produtos e kits pelo nome em `produtos_em_uso[]` e `kits_em_uso[]`, com `id` e `titulo`): onde o item é
  usado.
- **Erros:** `ERR_VALIDACAO` com todos os campos errados em `data.campos` (no montador, chaves
  como `padroes.cor_texto` e `frases[2].linhas`); `ERR_SLUG_EM_USO` (409, campo `nome`);
  `ERR_EM_USO` (409) ao excluir item em uso, com a mensagem de onde e do que fazer;
  `ERR_REGISTRO_NAO_ENCONTRADO` (404).
- **Toda escrita** entra na trilha de auditoria (RN-140, RN-141).

---

## Admin: produtos, kits e profissões

Módulo 5 · feature [`catalogo-e-produtos.md`](../features/catalogo-e-produtos.md) · RN-030
a RN-039, RN-050 a RN-053. **Tudo novo:** o mock não tem cadastro de produtos.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/produtos` | Todos os status, sem paginação. Filtros `status`, `tipo`, `visivel`, `disponibilidade`, `categoria` (raiz), `profissao` (slug), `busca` (título e slug). Traz `por_status` (contagem no catálogo inteiro) e, por linha, `quantidade_pendencias` |
| POST | `/admin/produtos` | Cria em `RASCUNHO` (campos mínimos: título, tipo, categoria e subcategoria). O slug sai do título, com -2, -3 se já existir |
| GET | `/admin/produtos/:id` | Completo, com dados internos (origem e licença do modelo 3D, gramas, minutos), `pendencias` (RN-033), `kits` em que aparece, `pode_excluir` e `slug_travado` |
| PUT | `/admin/produtos/:id` | Atualiza dados, opções, materiais, paletas, profissões e especificações, inteiros. Opção com `id` é atualizada, sem `id` é criada, fora da lista é excluída (logicamente), salvo se estiver em kit (409). Slug só muda antes da primeira publicação (RN-034). Produto publicado continua exigindo RN-033 |
| POST | `/admin/produtos/:id/publicar` | `RASCUNHO`/`INATIVO` → `ATIVO`. Confere RN-033; erro `ERR_PRODUTO_INCOMPLETO` com os campos |
| POST | `/admin/produtos/:id/inativar` | → `INATIVO` (RN-030). Rascunho não se inativa |
| PATCH | `/admin/produtos/:id/vitrine` | `{ visivel?, disponibilidade?, previsao_texto? }`. `EM_BREVE` → `DISPONIVEL` dispara o aviso (RN-121), quando a lista de espera existir (módulo 12, PN-053) |
| POST | `/admin/produtos/:id/duplicar` | Cópia em `RASCUNHO`, com slug `-copia`. Atalho para "um chaveiro novo igual àquele" |
| DELETE | `/admin/produtos/:id` | Só se nunca vendido (RN-039); senão `ERR_EM_USO`. Até o módulo 7 nenhum produto foi vendido. Os kits que o usam saem da loja (RN-051) |
| GET · POST | `/admin/kits` | Com a soma avulsa, a economia, os dias sugeridos, `na_loja` e o motivo de estar fora; cada item traz o preço unitário e `paletas_permitidas`. Preço menor que a soma avulsa e paletas que valem em todos os itens (RN-050, RN-038) |
| GET · PUT · DELETE | `/admin/kits/:id` | Inclui itens e paletas, trocados inteiros. O slug não muda (RN-048) |
| GET · POST | `/admin/profissoes` | Com `quantidade_produtos` (qualquer status) e `produtos_em_uso[]` (`id`, `titulo`) |
| PUT · DELETE | `/admin/profissoes/:id` | Edição inteira; profissão com produto não sai (`ERR_EM_USO`) |

**Fora do módulo 5:** as imagens do produto (`POST`, `PATCH` e `DELETE` em
`/admin/produtos/:id/imagens`) esperam o endereço público do armazenamento (PT-026), e o
cadastro de categorias continua pelo seed.

**Por que publicar e inativar são rotas próprias**, e não um campo no `PUT`: elas têm
pré-condição (RN-033) e efeito colateral (aviso, auditoria com ação `STATUS`). Num `PUT`
genérico, a mudança de status vira um campo entre trinta, e a pré-condição fica escondida.

---

## Admin: cupons

Módulo 7 · feature [`cupons.md`](../features/cupons.md) · RN-060 a RN-069. **Tudo novo.**

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/cupons` | Filtros `ativo`, `aplicacao`, `busca`. Com `usos_confirmados` e `usos_reservados` |
| POST | `/admin/cupons` | Cria. Escopo com `produto_ids[]` (id) ou `categorias[]` (caminho: `decoracao` inclui as subcategorias; `decoracao/porta` é só ela, porque o slug da subcategoria se repete entre raízes) |
| GET | `/admin/cupons/:id` | |
| PUT | `/admin/cupons/:id` | Com uso confirmado, código, tipo e valor não mudam (`ERR_CUPOM_COM_USO`) |
| POST | `/admin/cupons/:id/desativar` | |
| GET | `/admin/cupons/:id/usos` | Paginada: pedido, cliente, desconto, situação |
| DELETE | `/admin/cupons/:id` | Só sem uso |

---

## Admin: banners

Entrega 7.3 · feature [`banners.md`](../features/banners.md) · RN-170 a RN-175. **Tudo novo.**

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/banners` | Todos, na ordem do carrossel, com `situacao` (`NO_AR`, `AGENDADO`, `ENCERRADO`, `INATIVO`, `FORA_DA_VITRINE`) |
| POST | `/admin/banners` | Cria no fim da ordem. Sétimo ativo: `ERR_LIMITE_DE_BANNERS` (409) |
| GET | `/admin/banners/:id` | |
| PUT | `/admin/banners/:id` | A edição inteira, inclusive `ativo` |
| PUT | `/admin/banners/ordem` | `{ ids: [...] }` com todos os banners, na nova ordem |
| DELETE | `/admin/banners/:id` | Exclusão lógica |
| POST | `/admin/banners/imagens` | **`multipart/form-data`**, campo `arquivo`. JPEG, PNG ou WebP, até 2 MB, no mínimo 1600×600, conferidos no conteúdo (RN-172) → **201** `{ id, largura, altura }`. Recusa em `campos.arquivo` |
| GET | `/admin/banners/imagens/:id` | O arquivo, de qualquer banner: a prévia do editor |

Corpo do cadastro: `titulo`, `chamada?`, `texto?`, `fundo`, `imagem_id?`, `botao` (`rotulo`, `destino`, `ref?`),
`botao2?`, `produto_id?`, `linhas_previa[]`, `legenda?`, `cupom_id?`, `valido_de`, `valido_ate?`,
`ativo`. `fundo`: `CLARO`, `MARINHO`, `VERDE`, `ESCURO` ou `IMAGEM`, que exige `imagem_id`. `destino`: `CATALOGO`, `CATEGORIA`, `PRODUTO`, `KITS`, `KIT`, `MONTADOR`; `ref` é o
slug, obrigatório em `CATEGORIA`, `PRODUTO` e `KIT` (RN-171).

---

## Suporte

Módulo 10 · feature [`suporte.md`](../features/suporte.md) · RN-100 a RN-103

| Método | Rota | Mock | Descrição |
|---|---|---|---|
| GET | `/sessao/chamados` | `GET /me/tickets` | |
| POST | `/sessao/chamados` | `POST /me/tickets` | **`multipart/form-data`**: `categoria`, `pedido_id?`, `mensagem`, `prefere_whatsapp`, `whatsapp_numero?`, `anexos[]` (até 5) |
| GET | `/sessao/chamados/:id` | `GET /me/tickets/:id` | Com mensagens e links temporários dos anexos |
| GET | `/admin/chamados` | `GET /admin/tickets` | Paginada. Filtros `categoria`, `status` |
| GET | `/admin/chamados/:id` | — | |
| POST | `/admin/chamados/:id/mensagens` | `POST /admin/tickets/:id/replies` | `{ canal, texto }` |
| PATCH | `/admin/chamados/:id` | `PATCH /admin/tickets/:id` | `{ status }` |

---

## Admin: financeiro

Módulo 11 · feature [`financeiro.md`](../features/financeiro.md) · RN-110 a RN-113

| Método | Rota | Mock |
|---|---|---|
| GET | `/admin/financeiro/vendas?de=&ate=` | `GET /admin/reports/sales` |
| GET | `/admin/financeiro/estoque` | `GET /admin/stock` |
| GET · POST | `/admin/financeiro/compras` | `/admin/purchases` |
| DELETE | `/admin/financeiro/compras/:id` | `/admin/purchases/:id` |
| GET · POST | `/admin/financeiro/pesagens` | `/admin/stock-adjustments` |
| GET · PUT | `/admin/financeiro/custos` | `/admin/settings/costs` |

---

## Comunidade

Módulo 12 · feature [`comunidade.md`](../features/comunidade.md) · RN-120 a RN-124

| Método | Rota | Mock | Descrição |
|---|---|---|---|
| POST | `/produtos/:slug/avise-me` ✓T | `POST /products/:slug/notify` | `{ email }` → `{ pessoas_esperando }` |
| POST | `/newsletter` ✓T | `POST /newsletter` | `{ email, consentimento: true, consentimento_texto }` → **201** ou **200** se já inscrito |
| GET | `/newsletter/descadastrar?token=` | — (novo) | Sem login (RN-122) |
| GET | `/changelog` | `GET /changelog` | Só publicadas |
| GET | `/admin/lista-espera` | `GET /admin/waitlist` | Por produto, com contagem |
| GET · POST · PATCH · DELETE | `/admin/changelog[/:id]` | — (novo) | |

---

## Orçamentos

Módulo 13 · feature [`orcamentos.md`](../features/orcamentos.md) · RN-130 a RN-132

| Método | Rota | Mock | Descrição |
|---|---|---|---|
| POST | `/orcamentos` ✓T | `POST /b2b/quotes` | **`multipart/form-data`** (anexo opcional) → **201** `{ numero, contato_email }` |
| GET | `/admin/orcamentos` | `GET /admin/quotes` | Paginada |
| PATCH | `/admin/orcamentos/:id` | `PATCH /admin/quotes/:id` | `{ status?, observacao_interna? }` |

---

## Infraestrutura

| Método | Rota | Descrição |
|---|---|---|
| GET | `/health` | Processo vivo. Sem banco. Fora de `/api/v1` |
| GET | `/ready` | Banco e armazenamento respondendo. Fora de `/api/v1` |
