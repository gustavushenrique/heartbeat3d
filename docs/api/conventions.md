# API — Convenções de implementação

> **Contrato a construir, não descrição de código.** Quando o código divergir deste
> documento, o código está errado, até alguém mudar o documento de propósito.
>
> Modelo de dados: [`../base/conventions.md`](../base/conventions.md). Regras numeradas:
> [`../regras/regras-de-negocio.md`](../regras/regras-de-negocio.md). Rotas:
> [`endpoints.md`](./endpoints.md). Contrato antigo do mock, que o front usa até cada módulo
> migrar: [`contrato-mock.md`](./contrato-mock.md).

---

## 1. Envelope de resposta

Toda resposta, de sucesso ou de erro, tem o mesmo formato.

```json
{ "success": true, "message": "Pedido criado", "data": { "id": "019a…", "numero": "0014" }, "error": null }
```

```json
{ "success": false, "message": "Este cupom expirou em 30/11", "data": null, "error": "ERR_CUPOM_EXPIRADO" }
```

- `success` acompanha o status HTTP: `true` em 2xx, `false` em 4xx e 5xx.
- `message` é **sempre** português, para pessoa, começando com maiúscula. Nunca nome de
  coluna, nunca enum cru, nunca texto do driver.
- `error` é técnico: código `ERR_*` ou `null`. **O cliente decide comportamento pelo
  `error`**; a `message` é para exibir.
- `data` carrega o payload ou `null`. Exceção única: o 422 de validação, que detalha os
  campos em `data.campos` (§5).

**O envelope é inglês; o conteúdo é português.** `success`, `message`, `data` e `error` são
vocabulário de protocolo. Tudo dentro de `data` segue o modelo: `preco_centavos`,
`forma_pagamento`, `itens`. Quem "uniformizar" um dos lados quebra a correspondência entre
payload e coluna.

**Resposta `204` não existe.** Operação sem retorno responde `200` com `data: null`, para
que o cliente trate toda resposta do mesmo jeito.

---

## 2. Tipos no payload

| Tipo | Forma no JSON | Exemplo | Por quê |
|---|---|---|---|
| Dinheiro | **inteiro, em centavos**, campo terminado em `_centavos` | `"preco_centavos": 8490` | Exato, sem float, e é o formato dos gateways (RN-151) |
| Percentual | **string decimal**, até 4 casas | `"percentual": "15.0000"` | `number` em JSON é float binário; percentual tem arredondamento |
| Data de calendário | `AAAA-MM-DD` | `"valido_ate": "2026-12-25"` | Validade, previsão de envio |
| Data com hora | ISO 8601 em UTC, com `Z` | `"criado_em": "2026-11-13T14:30:00Z"` | O cliente converte para o fuso local |
| Enum | `SCREAMING_SNAKE` | `"status": "NA_FILA"` | É o valor gravado |
| CPF, CNPJ, CEP, telefone | **só dígitos** | `"cep": "38400000"` | Máscara é do front |
| Identificador | UUIDv7, string | `"id": "019a…"` | |
| Número legível | string com zeros | `"numero": "0014"` | Pedido, chamado, orçamento |
| Booleano | `true` / `false` | | |
| Ausência | `null` | `"complemento": null` | **Nunca omitir a chave**, nunca string vazia |

**Valor zero é `0`, não `null`.** `null` quer dizer "não se aplica" (sem embrulho no pedido
que não é presente); `0` quer dizer "custa zero" (frete grátis).

---

## 3. Erros → HTTP

Os códigos são português em `SCREAMING_SNAKE`. A coluna **RN** liga cada código a uma regra;
código sem RN é de infraestrutura (§3.3) ou é regra que ainda não foi escrita, e o lugar de
escrevê-la é o catálogo.

### 3.1 Acesso

| HTTP | `error` | Quando | RN |
|---|---|---|---|
| 401 | `ERR_CREDENCIAIS_INVALIDAS` | E-mail inexistente, senha errada, usuário bloqueado ou login por senha bloqueado: **uma mensagem só** | RN-007, RN-008 |
| 409 | `ERR_CONTA_SEM_SENHA` | Login por senha numa conta criada no checkout | RN-010 |
| 403 | `ERR_EMAIL_NAO_VERIFICADO` | Login de cadastro que não concluiu a verificação | RN-004 |
| 401 | `ERR_NAO_AUTENTICADO` | Token ou cookie ausente, inválido, ou fingerprint que não confere | RN-011 |
| 401 | `ERR_SESSAO_EXPIRADA` | Token de acesso vencido: o cliente renova e repete | RN-011 |
| 401 | `ERR_SESSAO_REVOGADA` | Logout, troca de senha, reuso de refresh | RN-012, RN-013 |
| 403 | `ERR_SEM_PERMISSAO` | Rota de admin sem papel `ADMIN` | RN-014 |
| 422 | `ERR_SENHA_FRACA` | Senha fora da política; `data.campos.senha` lista o que falta | RN-002 |
| 422 | `ERR_SENHA_ATUAL_INCORRETA` | Troca de senha com a atual errada (fora da janela de RN-009) | RN-009 |
| 422 | `ERR_CODIGO_INVALIDO` | Código errado | RN-005 |
| 422 | `ERR_CODIGO_EXPIRADO` | Código vencido, usado ou morto por tentativas | RN-005 |
| 429 | `ERR_REENVIO_CEDO_DEMAIS` | Novo código antes de 60 s, com `Retry-After` | RN-005 |
| 422 | `ERR_VERIFICACAO_HUMANA` | Token do Turnstile ausente, inválido, vencido ou já usado | RN-158 |

**Erro que aponta campo.** `ERR_SENHA_FRACA`, `ERR_SENHA_ATUAL_INCORRETA`, `ERR_CODIGO_INVALIDO`
e `ERR_CODIGO_EXPIRADO` trazem `data.campos`, como o `ERR_VALIDACAO`, para o formulário destacar
o campo certo.

**Não existe `ERR_EMAIL_EM_USO`.** Cadastro com e-mail que já tem conta responde igual ao de
e-mail novo, e o dono é avisado por e-mail (RN-006).

**Por que `ERR_CONTA_SEM_SENHA` não fere RN-007:** ele só aparece quando a senha não pôde
ser conferida porque não existe, e a conta foi criada pela própria pessoa ao comprar. A
alternativa, responder "senha incorreta" para quem nunca teve senha, prende o cliente num
erro sem saída. `[DEFINIR · PT-010]` reavaliar com o risco de enumeração (o atacante
descobre que aquele e-mail comprou na loja).

### 3.2 Domínio

| HTTP | `error` | Quando | RN |
|---|---|---|---|
| 404 | `ERR_PRODUTO_NAO_ENCONTRADO` | Inexistente, excluído, `RASCUNHO` ou `INATIVO` (na loja) | RN-030 |
| 404 | `ERR_KIT_NAO_ENCONTRADO` | | RN-051 |
| 404 | `ERR_PEDIDO_NAO_ENCONTRADO` | Inexistente **ou de outro cliente** | RN-016, RN-078 |
| 409 | `ERR_PEDIDO_DUPLICADO` | A cotação já virou pedido. `data.pedido_id` diz qual | RN-079 |
| 422 | `ERR_IDEMPOTENCIA_CONFLITO` | A mesma chave de idempotência com outro conteúdo | RN-079 |
| 409 | `ERR_TEXTO_TRAVADO` | Correção de texto depois de a impressão começar. `data.campos.texto` | RN-075 |
| 409 | `ERR_CPF_TRAVADO` | Troca do CPF depois do primeiro pedido pago. `data.campos.cpf` | RN-020 |
| 404 | `ERR_CHAMADO_NAO_ENCONTRADO` | Inexistente ou de outro cliente | RN-016 |
| 404 | `ERR_CUPOM_NAO_ENCONTRADO` | Só no admin | |
| 404 | `ERR_BANNER_NAO_ENCONTRADO` | Só no admin | |
| 404 | `ERR_IMAGEM_NAO_ENCONTRADA` | Imagem de banner inexistente; na rota pública, também a de banner fora do ar | RN-172 |
| 404 | `ERR_REGISTRO_NAO_ENCONTRADO` | Cor, formato, acabamento, profissão, orçamento… (admin) | |
| 409 | `ERR_CPF_EM_USO` | CPF já usado em outra conta. `data.campos.cpf` traz a mensagem | RN-020 |
| 409 | `ERR_SLUG_EM_USO` | Nome que gera um slug já usado. `data.campos.nome` traz a mensagem; no produto, `data.campos.slug`; no kit, `data.campos.titulo` | RN-034, RN-048 |
| 409 | `ERR_SLUG_IMUTAVEL` | Troca de slug depois de publicado | RN-034 |
| 409 | `ERR_EM_USO` | Excluir cor, formato, acabamento, paleta, profissão ou produto já usado, ou tirar do produto uma opção que está em kit. A mensagem diz onde e o que fazer | RN-039, RN-041, RN-049, RN-053 |
| 409 | `ERR_CODIGO_CUPOM_EM_USO` | Outro cupom já usa o código. `data.campos.codigo` | RN-060 |
| 409 | `ERR_CUPOM_COM_USO` | Alterar código, tipo ou valor de cupom já usado | RN-069 |
| 409 | `ERR_LIMITE_DE_BANNERS` | Ativar o sétimo banner | RN-170 |
| 422 | `ERR_PRODUTO_INCOMPLETO` | Publicar sem os campos de RN-033, ou salvar produto publicado que perderia algum; `data.campos` diz quais, pelo caminho (`opcoes[0].peso_embalado_g`) | RN-033 |
| 422 | `ERR_OPCOES_INVALIDAS` | Mais de 3 níveis, nível repetido, mais de uma recomendada | RN-035 |
| 422 | `ERR_ITEM_INDISPONIVEL` | Item de produto inativo, em breve, opção, cor ou paleta indisponível; `data.itens` diz quais | RN-071 |
| 422 | `ERR_PLACA_INVALIDA` | Montador: cor do texto igual à base, cor fora do material, frase que não cabe | RN-042 a RN-045 |
| 422 | `ERR_TEXTO_INVALIDO` | Texto personalizado ou frase própria fora da regra | RN-044 |
| 422 | `ERR_COTACAO_EXPIRADA` | Cotação de frete vencida ou de outros itens | RN-072, RN-160 |
| 404 | `ERR_COTACAO_NAO_ENCONTRADA` | Id de cotação que não existe (ou já apagada pelo worker) | RN-160 |
| 422 | `ERR_CEP_INVALIDO` | CEP inexistente ou sem entrega, no frete. `data.campos.cep` traz a mensagem | RN-022, RN-160 |
| 404 | `ERR_CEP_NAO_ENCONTRADO` | A consulta de CEP não achou o endereço. Não impede salvar | RN-025 |
| 422 | `ERR_DOCUMENTO_INVALIDO` | CPF ou CNPJ reprovado no dígito verificador | RN-020, RN-130 |
| 422 | `ERR_TRANSICAO_INVALIDA` | Status fora da tabela | RN-077 |
| 422 | `ERR_RASTREIO_OBRIGATORIO` | `ENVIADO` sem código de rastreio | RN-094 |
| 422 | `ERR_CUPOM_INVALIDO` | Código inexistente ou desativado: **mesma resposta** | RN-060 |
| 422 | `ERR_CUPOM_EXPIRADO` | Fora da validade | RN-060 |
| 422 | `ERR_CUPOM_VALOR_MINIMO` | Abaixo do mínimo; a `message` diz quanto falta | RN-062 |
| 422 | `ERR_CUPOM_ESGOTADO` | Limite total atingido | RN-063 |
| 422 | `ERR_CUPOM_LIMITE_CLIENTE` | Limite por cliente atingido | RN-063 |
| 422 | `ERR_CUPOM_PRIMEIRA_COMPRA` | Cliente já tem pedido pago | RN-064 |
| 422 | `ERR_CUPOM_SEM_ITENS_ELEGIVEIS` | Nenhum item do escopo no carrinho | RN-061, RN-068 |
| 422 | `ERR_CUPOM_PEDE_CPF` | Cupom de primeira compra ou com limite por pessoa, e falta saber quem compra (só no carrinho, como motivo) | RN-064 |
| — | `ERR_CUPOM_SUPERADO` | Não é erro de resposta: em `cupom_recusado.erro`, o código digitado vale, mas um automático maior venceu | RN-066 |
| 422 | `ERR_PRODUTO_NAO_EM_BREVE` | "Me avise" de produto que já está à venda | RN-120 |
| 422 | `ERR_CONSENTIMENTO_OBRIGATORIO` | Newsletter sem consentimento | RN-122 |
| 422 | `ERR_ARQUIVO_INVALIDO` | Tipo, tamanho ou quantidade de anexos | RN-100 |
| 422 | `ERR_ESTORNO_ACIMA_DO_PAGO` | A soma dos estornos passaria do valor pago; a `message` diz quanto ainda cabe | RN-083 |
| 409 | `ERR_PAGAMENTO_JA_INICIADO` | Nova cobrança com outra pendente: Pix já gerado (devolve o mesmo) ou cartão em análise | RN-082 |
| 409 | `ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO` | Cobrar pedido já pago, cancelado ou com o prazo vencido | RN-082 |
| 422 | `ERR_PARCELAS_INVALIDAS` | Parcelas fora de 1 a 5, ou parcelas no Pix | RN-085 |
| 422 | `ERR_CARTAO_INVALIDO` | O gateway recusou os dados do formulário do cartão (token vencido ou já usado); o formulário gera outro | RN-084 |
| 409 | `ERR_CANCELAMENTO_NAO_PERMITIDO` | Cancelar pedido a partir de `IMPRIMINDO` | RN-087 |
| 422 | `ERR_SEM_PAGAMENTO_APROVADO` | Estorno em pedido sem pagamento aprovado | RN-083 |
| 401 | `ERR_ASSINATURA_INVALIDA` | Webhook sem assinatura ou com assinatura que não confere | RN-081 |
| 422 | `ERR_VALIDACAO` | Falha de binding: **único erro que traz `data`** (§5) | |

**404 cobre "de outro cliente".** Responder 403 confirmaria que o id existe.

**A recusa do cupom não derruba o cálculo.** Em `POST /carrinho/calcular`, código recusado
volta em `data.cupom_recusado` (com o `error` e a `message`), dentro de uma resposta **200**
com o resto do cálculo, para a tela continuar mostrando o carrinho. Só na criação do pedido
o cupom recusado é 422, porque ali o cliente pediu explicitamente para pagar com ele.

### 3.3 Infraestrutura

| HTTP | `error` | Quando |
|---|---|---|
| 429 | `ERR_LIMITE_DE_REQUISICOES` | Teto por IP. Header `Retry-After` em segundos (RN-154) |
| 413 | `ERR_CORPO_GRANDE_DEMAIS` | Acima do limite da rota (1 MB em JSON; 2 MB na imagem de banner; 30 MB nos demais multipart) |
| 404 | `ERR_ROTA_NAO_ENCONTRADA` | Caminho ou método que a API não tem |
| 503 | `ERR_SERVICO_INDISPONIVEL` | Gateway, frete ou e-mail fora do ar, quando a operação depende deles |
| 500 | `ERR_INTERNO` | Qualquer erro não mapeado |

**Respostas da borda não têm envelope.** O Cloudflare responde antes da API em bloqueio do
WAF (403), rate limiting (429) e desafio, com HTML. O cliente trata resposta que não é JSON
como erro de rede, com mensagem própria ([`../infra/cloudflare.md`](../infra/cloudflare.md) §11).

`Retry-After` precisa estar em `Access-Control-Expose-Headers`. Sem isso o navegador o
esconde do JavaScript, e o problema só aparece no navegador, nunca no `curl`.

### 3.4 Avisos

Aviso não é erro. Contraste baixo no montador (RN-042) e cupom automático escolhido no lugar
do digitado (RN-066) voltam em `data.avisos[]` numa resposta de sucesso:

```json
{ "codigo": "CONTRASTE_BAIXO", "campos": ["cor_texto_id"], "mensagem": "O texto pode ficar difícil de ler sobre essa base" }
```

A lista está sempre presente nas rotas que podem avisar, vazia quando não há aviso.

---

## 4. Erros tipados

Sentinel errors em `internal/domain`, comparados com `errors.Is`. O texto do erro é técnico,
em inglês, para log; a mensagem humana é resolvida pelo handler a partir do código.

```go
var (
    ErrCupomExpirado      = errors.New("coupon expired")
    ErrCupomValorMinimo   = errors.New("coupon minimum not reached")
    ErrTransicaoInvalida  = errors.New("invalid order status transition")
)
```

- **Nunca propagar erro do pgx para cima.** O repositório traduz para domínio num lugar só
  (`repository/postgres/erros.go`): violação de unicidade de `slug` vira `ErrSlugEmUso`, e
  assim por diante. Sem tradução, o usuário recebe 500 numa situação que é 409.
- Erro sem mapeamento vira 500 `ERR_INTERNO` e é logado com a rota. Código novo entra na
  tabela da §3 **e** no tradutor, no mesmo commit.

---

## 5. Validação de entrada

Validação de forma no binding; regra de negócio no service. As duas respondem 422, mas só a
primeira sabe qual campo falhou.

```go
type CriarCupomRequest struct {
    Codigo     string `json:"codigo"      binding:"required,min=3,max=40,cupomcodigo"`
    Tipo       string `json:"tipo"        binding:"required,oneof=PERCENTUAL VALOR_FIXO FRETE_GRATIS"`
    Percentual string `json:"percentual"  binding:"required_if=Tipo PERCENTUAL,omitempty,percentual"`
}
```

```json
{
  "success": false,
  "message": "Dados inválidos",
  "data": { "campos": { "codigo": "Campo obrigatório", "itens[1].quantidade": "Mínimo 1" } },
  "error": "ERR_VALIDACAO"
}
```

- Chaves de `data.campos` são os **nomes públicos** (tag `json`) com o **caminho completo**:
  ponto entre objetos, `[i]` em listas. Sem registrar o resolvedor de nomes no boot, a
  resposta sai com `Codigo` em vez de `codigo` e o formulário deixa de destacar o campo,
  em silêncio.
- Toda mensagem de campo em português. Tag sem tradução vira "Valor inválido", nunca o
  texto em inglês do validador.
- JSON malformado, corpo vazio ou UUID inválido no caminho: 422 com `data: null`.
- **Campo desconhecido é ignorado**, e campo que o cliente não pode mandar (preço, total,
  status, papel) não existe no DTO. O servidor não precisa recusar `total_centavos` no
  corpo do pedido: ele simplesmente não lê (RN-070).

---

## 6. Autorização

| Grupo | Exige |
|---|---|
| Vitrine (`/produtos`, `/kits`, `/paletas`…) | Nada |
| `/auth/*` | Nada. `refresh` e `logout` usam os cookies da sessão, sem token de acesso |
| `/carrinho/calcular`, `/frete/cotacao`, `POST /pedidos` | Nada; com sessão, o pedido entra na conta |
| `GET /pedidos/:id` | Sessão do dono **ou** `?token=` do e-mail (RN-078) |
| `/sessao/*` | Sessão. Só dados do próprio usuário (RN-016) |
| `/admin/*` | Sessão + papel `ADMIN`, lido do banco a cada requisição (RN-014) |
| `/webhooks/*` | Assinatura do provedor, conferida antes de ler o corpo (RN-081) |

- **O papel é declarado no registro da rota** (`ExigeAdmin()` no grupo), não dentro do
  handler, que é a camada que alguém esquece.
- **A posse é conferida no repositório**: toda consulta de `/sessao/*` filtra por
  `usuario_id` da sessão. Um handler que esquece não abre brecha.
- Um teste por grupo garante que rota de admin sem papel responde 403 e que recurso de outro
  cliente responde 404, com dois clientes povoados.

---

## 7. Valores derivados vêm do servidor

| Campo | Regra | O que o cliente **não** calcula |
|---|---|---|
| `preco_a_partir_de_centavos` | menor preço entre opções ativas | "A partir de" no card |
| `paletas[].disponivel` | RN-038 | Se a paleta pode ser oferecida |
| Preço de cada item, desconto, frete, embrulho, total | RN-070 | Nada do carrinho é confiável |
| `economia_centavos` do kit | RN-050 | |
| `atrasado` do pedido | RN-077 | |
| `previsao_envio` e `prazo_atual_dias` | RN-091 | |
| `estoque[].pecas_possiveis` e `situacao` | RN-112, RN-113 | |

O front pode **estimar** para responder rápido (o carrinho já faz), desde que a tela troque
pela resposta do servidor assim que ela chega.

---

## 8. Coleções, filtros e paginação

Coleção é **sempre objeto**, nunca array nu:

```json
{ "success": true, "message": "Produtos listados", "data": { "itens": [] }, "error": null }
```

| Coleção | Paginada |
|---|---|
| Vitrine, kits, paletas, cores, profissões, categorias | Não |
| `/admin/produtos`, `/admin/cupons` | Não (centenas, no máximo) |
| `/admin/pedidos`, `/admin/chamados`, `/admin/orcamentos`, `/sessao/pedidos` | Sim |

Paginada: `?pagina=1&por_pagina=50` (máximo 100), e a resposta acrescenta `total`, `pagina` e
`por_pagina` ao lado de `itens`.

Filtros comuns: `busca` (texto livre, sem acento), `status` (repetível), `ordenar` (por
**whitelist** no servidor; fora dela, cai no padrão), `direcao` (`asc` | `desc`).

**`busca`** tem de 2 a 60 caracteres, conta depois de tirar os espaços sobrando, e é procurada
ao pé da letra: `%` e `_` são escapados no serviço. Fora do tamanho, `ERR_VALIDACAO` com
`data.campos.busca`.

**Leitura pública que muda pouco** (o catálogo) responde com `ETag` (hash do corpo) e
`Cache-Control: public, no-cache`, pelo middleware `CachePublico`: o navegador e a borda
guardam, mas conferem a cada uso, e o que o admin salva aparece na hora. Com `If-None-Match`
igual, 304 sem corpo. Só a resposta 200 ganha cache. Rota
autenticada nunca usa esse middleware: a resposta dela é de uma pessoa só.

---

## 9. Contexto e acesso a dados

- Rota nova se constrói na ordem `domain → repository → service → handler`.
- `ctx` vem de `c.Request.Context()` e é o primeiro parâmetro de toda função com I/O.
- **SQL é gerado pelo sqlc, nunca concatenado.** `fmt.Sprintf` montando SQL é proibido.
- **Transação no service**, com a auditoria dentro dela (RN-140). Operações que travam linha
  (`SELECT … FOR UPDATE`): reserva de cupom (RN-069), mudança de status do pedido (RN-077),
  confirmação de pagamento (RN-081).
- Duas armadilhas que compilam e falham só nos dados: `SUM` sobre zero linhas volta `NULL`
  (use `COALESCE`), e coluna calculada sem cast pode mudar de tipo no código gerado.
  Ao acrescentar coluna calculada, conferir o tipo gerado.

---

## 10. Log estruturado

`log/slog`, JSON em produção. Campos padrão vindos do middleware: `request_id`,
`usuario_id`, `ip`, `rota`, `status`, `duracao_ms`.

| Nível | Quando |
|---|---|
| `Debug` | Desenvolvimento. Desligado em produção |
| `Info` | Evento normal: login, pedido criado, pagamento aprovado |
| `Warn` | Anomalia que não bloqueia: reuso de refresh, webhook repetido, cupom recusado em massa |
| `Error` | Falha: 500, banco, gateway |

**Nunca entra em log:** senha, hash, pepper, segredo do JWT, tokens (nem em hash), código de
verificação, dados de cartão, CPF, telefone, endereço, texto de chamado, corpo de requisição
de `/auth`, `/pedidos`, `/sessao` e `/webhooks`. Logar o UUID, nunca o conteúdo.

---

## Checklist de revisão

- [ ] Rota declarada em [`endpoints.md`](./endpoints.md), com autorização e erros.
- [ ] Regra nova numerada no catálogo antes do código; o código cita o número.
- [ ] Código `ERR_*` novo na tabela da §3 **e** no tradutor.
- [ ] Dinheiro em centavos inteiros; percentual em string.
- [ ] Enum do `oneof` bate com as constantes do domínio e com o `CHECK`.
- [ ] Nenhum valor de preço, desconto ou status lido do corpo da requisição.
- [ ] Rota de `/sessao` filtra por `usuario_id` no repositório; teste com dois clientes.
- [ ] Rota de `/admin` com `ExigeAdmin()` no registro; teste de 403.
- [ ] Escrita do admin gera `evento_auditoria` na mesma transação.
- [ ] Erro do driver traduzido no repositório.
- [ ] Log sem credencial nem dado pessoal.
- [ ] Mock do módulo removido do front e teste do front passando contra o contrato novo
      ([`../front/integracao-com-a-api.md`](../front/integracao-com-a-api.md)).
