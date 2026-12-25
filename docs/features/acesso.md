# Acesso: cadastro, login e sessão

> **Regras:** RN-001 a RN-010 (cadastro, login e senha) · RN-011 a RN-016 (sessão e
> papéis). O texto vive em [`../regras/regras-de-negocio.md`](../regras/regras-de-negocio.md).
>
> **Telas:** `/conta/entrar`, `/conta/cadastro`, `/conta/esqueci`, `/conta/codigo`,
> `/conta/nova-senha`, o botão de conta no header e a proteção do `/admin`.
>
> **Rotas:** grupo `/auth` e `GET`/`PUT /sessao/senha` em
> [`../api/endpoints.md`](../api/endpoints.md#acesso). Módulo 1 do
> [cronograma](../cronograma-backend.md).

## Decisões de modelagem

**Cliente e admin são o mesmo `usuario`, com papel diferente.** O dono da loja também
compra, e um segundo login para o admin seria um segundo fluxo de senha, de código e de
sessão para manter. O papel decide o que cada um alcança (RN-014).

**Senha é opcional no registro.** A conta criada numa compra sem cadastro não tem senha
(RN-010). `senha_hash` nulo é estado válido, e o login responde de forma própria para ele.

**Várias sessões por pessoa** (RN-013), diferente do AGIIT, que permite uma. Num
e-commerce, a pessoa olha a loja no celular e fecha a compra no computador; derrubar a
sessão do celular ao entrar no computador seria punir o comportamento normal de compra.

**Fluxo de "esqueci minha senha" entra com código, depois oferece a troca.** As telas já
desenhadas fazem assim (`/conta/codigo` → "Você já está dentro. Quer trocar a senha
agora?"). Por isso o código abre a sessão (RN-009) em vez de devolver um token de
redefinição, e a troca de senha sem a atual vale só nos 15 minutos seguintes.

---

## `usuario`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `nome` | text | não | Nome completo (RN-020) |
| `email` | citext | não | Login. Único (RN-001) |
| `cpf` | text | sim | Só dígitos. Preenchido na primeira compra ou em "Meus dados" |
| `senha_hash` | text | sim | Argon2id sobre HMAC com pepper (RN-003). Nulo = conta sem senha (RN-010) |
| `papel` | text | não | `CLIENTE` ou `ADMIN` (RN-014) |
| `status` | text | não | Ver enum |
| `email_verificado_em` | timestamptz | sim | Nulo = não verificado |
| `tentativas_senha` | integer | não | Senhas erradas seguidas; zera no acerto (RN-008) |
| `senha_bloqueada_ate` | timestamptz | sim | Fim do bloqueio do login por senha |
| `origem` | text | não | `CADASTRO` ou `CHECKOUT` (como a conta nasceu) |
| `ultimo_login_em` | timestamptz | sim | |
| `criado_em` / `atualizado_em` / `excluido_em` | timestamptz | | |

**Enum `status`:** `PENDENTE_VERIFICACAO`, `ATIVO`, `BLOQUEADO`

**Índices**
- `unique (email) where excluido_em is null`
- `index (cpf) where cpf is not null` (primeira compra por CPF, RN-064)

**Notas**
- `PENDENTE_VERIFICACAO` que não verificou em 7 dias é apagado pelo worker: e-mail digitado
  errado não pode travar o cadastro de quem é dono dele. A aplicação não tem `DELETE` em
  `usuario`: quem apaga é a função `apagar_cadastros_pendentes_vencidos()`, que roda como o dono
  do banco e só alcança esse caso.
- Quem repete o cadastro antes de verificar recomeça: valem o último nome e a última senha, e o
  código anterior morre.
- O admin criado pelo `create-admin` nasce `ATIVO` e **sem senha**: entra pela primeira vez com
  código (RN-009, RN-015).
- `BLOQUEADO` é ação do admin (fraude, estorno abusivo). Não confundir com o bloqueio
  temporário do login por senha, que é `senha_bloqueada_ate`.

---

## `codigo_verificacao`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK |
| `usuario_id` | uuid | não | FK → `usuario` |
| `finalidade` | text | não | `CADASTRO`, `ACESSO` (esqueci a senha e conta sem senha) ou `TROCA_EMAIL` |
| `codigo_hash` | text | não | HMAC com o pepper (RN-005). Seis dígitos sem segredo se quebram em segundos a partir de um dump |
| `tentativas` | integer | não | No quinto erro o código morre |
| `expira_em` | timestamptz | não | 15 minutos depois do envio |
| `usado_em` / `invalidado_em` | timestamptz | sim | Consumido, ou substituído por um novo pedido |
| `criado_em` | timestamptz | não | Base dos 60 s do reenvio |

**Índices**
- `unique (usuario_id, finalidade) where usado_em is null and invalidado_em is null`

**Notas**
- A tentativa errada é gravada **antes** de o erro sair: a transação faz commit e o erro volta
  depois. Com rollback, a contagem de RN-005 nunca subiria.
- **Os 60 s do reenvio são contados em memória**, por e-mail, e não por `criado_em`: a espera
  precisa valer também para o e-mail que não tem conta, senão a resposta "cedo demais" contaria
  quem tem (RN-006). Com mais de uma instância da API, cada uma conta a sua (DT-01).
- O worker apaga o código um dia depois de usado, substituído ou vencido.

---

## `sessao`

| Campo | Tipo | Nulo | Descrição |
|---|---|---|---|
| `id` | uuid | não | PK. Vai no token de acesso como `sid` |
| `usuario_id` | uuid | não | FK → `usuario` |
| `refresh_hash` | text | não | Credencial de renovação atual |
| `refresh_anterior_hash` | text | sim | A que acabou de ser trocada; reaparecer é roubo, salvo na tolerância (RN-012) |
| `refresh_trocado_em` | timestamptz | sim | Hora da última troca; mede os 30 s de tolerância (RN-012). Nulo junto com `refresh_anterior_hash` |
| `fingerprint_hash` | text | não | Hash do cookie que amarra o token ao navegador (RN-011) |
| `aberta_por_codigo_em` | timestamptz | sim | Libera a troca de senha sem a atual por 15 min (RN-009) |
| `expira_em` | timestamptz | não | 30 dias depois do último uso |
| `revogada_em` | timestamptz | sim | |
| `motivo_revogacao` | text | sim | `LOGOUT`, `SENHA_ALTERADA`, `SENHA_REDEFINIDA`, `REUSO_DE_REFRESH`, `ADMIN` |
| `ip` / `user_agent` | inet / text | sim | Para o e-mail de aviso |
| `criado_em` / `ultimo_uso_em` | timestamptz | | |

**Índices**
- `unique (refresh_hash)`
- `index (refresh_anterior_hash) where refresh_anterior_hash is not null` (a busca do reuso)
- `index (usuario_id) where revogada_em is null`

**Notas**
- Nenhuma credencial em claro: refresh, fingerprint e código são hash.
- O token de acesso não é guardado. É um JWT com `sub` (usuário), `sid` (sessão) e `fgp`
  (hash do fingerprint). **O papel não vai no token** (RN-014).
- Cookies: `hb3d_refresh` (Path `/api/v1/auth`) e `hb3d_fgp` (Path `/api/v1`), ambos
  `HttpOnly`, `SameSite=Strict` e `Secure` fora do desenvolvimento; com o prefixo
  `__Secure-` na produção.
- **Duas abas e o refresh rotativo:** se duas abas renovassem ao mesmo tempo com o mesmo cookie,
  a segunda pareceria roubo. O front usa uma trava entre abas (`navigator.locks`), e a segunda
  renova com o cookie que a primeira acabou de receber. O servidor não tem tolerância.
- O worker apaga a sessão 30 dias depois de vencida ou revogada: até lá ela serve para
  reconhecer o reuso de um refresh antigo.
