# Infraestrutura

> Onde e como o projeto roda: no computador de quem desenvolve e na produção. Stack:
> [`../base/stack.md`](../base/stack.md). Pendências de infra: bloco PT-0xx de
> [`../pendencias/tecnicas.md`](../pendencias/tecnicas.md).
>
> Valores de limite e de preço de terceiros mudam. Os marcados com **(conferir)** precisam
> ser confirmados na fonte antes de contratar ou criar o recurso.

---

## 1. Decisão

**Uma máquina virtual ARM na OCI, no plano Always Free, com Docker Compose, atrás do
Cloudflare (plano gratuito) por um túnel: nenhuma porta aberta na máquina. PostgreSQL em
container, com backup diário no Object Storage.** Sem painel e sem Kubernetes no começo.
As proteções do Cloudflare estão em [`cloudflare.md`](./cloudflare.md).

| Peça | Escolha |
|---|---|
| Máquina | OCI Compute `VM.Standard.A1.Flex` (ARM), 2 OCPU e 12 GB de RAM, na home region `sa-saopaulo-1` |
| Orquestração | Docker Compose, um arquivo por ambiente |
| Borda (DNS, HTTPS, DDoS, WAF, rate limit, bots) | **Cloudflare, plano gratuito** ([`cloudflare.md`](./cloudflare.md)) |
| Entrada na máquina | **Cloudflare Tunnel** (`cloudflared` no Compose): conexão de saída, nenhuma porta de entrada aberta |
| Proxy interno | Caddy: front estático, fallback de rotas, cabeçalhos de segurança, `/api/v1` para a API. Sem certificado próprio |
| Banco | PostgreSQL 18 em container, volume em Block Volume |
| Arquivos | OCI Object Storage, pela API compatível com S3 |
| Backup | `pg_dump` diário, **cifrado com `age` antes de sair da VM**, para o Object Storage, 14 dias de retenção |
| Imagens | GitHub Container Registry (ou OCIR), build `arm64` no GitHub Actions |
| E-mail | Provedor transacional externo (conferir), SPF, DKIM e DMARC no domínio |
| DNS | Cloudflare (o domínio segue registrado no registro.br; só os nameservers mudam) |

### Por que não MySQL HeatWave, mesmo sendo grátis e gerenciado

O HeatWave Always Free (1 instância, 50 GB) é a parte mais tentadora do plano, porque tira
do dono a manutenção do banco. Mas ele é **MySQL**, e o projeto decidiu **PostgreSQL** por
motivos que o MySQL não cobre:

| Usado no modelo | PostgreSQL | MySQL |
|---|---|---|
| Índice único parcial (`unique (slug) where excluido_em is null`), base da exclusão lógica | Sim | **Não.** Exige coluna gerada como gambiarra |
| `citext` para e-mail | Sim | Via collation, coluna a coluna |
| Busca sem acento e por trecho (`unaccent`, `pg_trgm`) | Sim | Full-text com outro comportamento |
| `CHECK` confiável, `text[]`, `jsonb`, `inet` | Sim | Parcial |
| sqlc e golang-migrate | Suporte completo | Suporte, com menos recursos no sqlc |
| Seus outros projetos (AGIIT) | Postgres | — |

Trocar para MySQL para ganhar o banco gerenciado custaria reescrever metade das convenções
do modelo. O custo de manter o Postgres em container (backup e atualização) é menor e está
coberto na §5.

### Por que não EasyPanel

**EasyPanel não é alternativa à OCI: é um painel que roda em cima de uma máquina**, inclusive
de uma máquina da OCI. A pergunta real tem duas partes: *onde* (máquina paga ou OCI grátis)
e *como gerenciar* (painel ou Compose).

| | Compose + Caddy | EasyPanel na mesma máquina |
|---|---|---|
| Deploy | `docker compose pull && up -d`, pelo GitHub Actions | Pela interface ou por webhook do Git |
| HTTPS | Cloudflare na borda | Automático (Traefik embutido) |
| Banco | Container declarado no Compose | Serviço do painel, com backup pela interface |
| O que fica versionado | Tudo: Compose, Caddyfile, scripts de backup | A configuração vive no painel, fora do repositório |
| Peças a mais para manter | Nenhuma | O painel, as atualizações dele e a licença (conferir plano e limites do gratuito) |
| Suporte a ARM | Sim | Conferir |
| Quando compensa | Um projeto, um dono que sabe Docker | Vários projetos na mesma máquina, ou quem quer clicar em vez de editar arquivo |

Para um projeto e um dono que já usa Docker no dia a dia, o painel acrescenta uma camada que
precisa de atualização e que guarda configuração fora do repositório. Se a máquina passar a
hospedar vários projetos (FitMax, AGIIT, a loja), o painel volta a fazer sentido, e a
migração é simples: ele roda os mesmos containers.

### Por que não Kubernetes (OKE), como no guia do FitMax

O guia de OCI do AGIIT/FitMax monta OKE com Argo CD, external-secrets e dois ambientes no
mesmo cluster. É o desenho certo para várias APIs, vários portais e réplicas. Para uma loja
com uma API, um front estático e tráfego de poucas dezenas de pedidos por mês, é muita peça
para manter sozinho. A máquina única dá conta com folga e o caminho para o OKE continua
aberto: as imagens são as mesmas.

### Plano B: máquina paga

O A1 da OCI às vezes não tem capacidade na região ("Out of capacity"), e conta só gratuita
pode ter máquina ociosa recuperada pela Oracle (conferir a política atual). Se o A1 não sair:

- converter a conta para **Pay As You Go** (os limites gratuitos continuam valendo, e é o que
  o guia do FitMax recomenda para evitar os dois problemas), ou
- uma VPS ARM pequena em outro provedor (conferir preços), com o **mesmo** Compose.

Nada no projeto depende de recurso exclusivo da OCI além do Object Storage, que tem API S3 e
troca por qualquer serviço compatível.

---

## 2. Limites do Always Free que importam aqui (conferir)

| Recurso | Limite | Uso previsto |
|---|---|---|
| Compute A1 (ARM) | 4 OCPU + 24 GB no total da conta | 2 OCPU / 12 GB para a loja; o resto livre |
| Block Volume | 200 GB no total, boot incluído | Boot 50 GB + volume de dados 50 GB |
| Object Storage | 20 GB | Fotos, anexos, backups (com retenção) |
| Tráfego de saída | 10 TB/mês | Sobra |
| Load Balancer flexível | 1, até 10 Mbps | Não usado: o tráfego chega pelo túnel do Cloudflare |
| Vault | Segredos em software | Opcional: segredos podem ficar num `.env` com permissão restrita na máquina |
| MySQL HeatWave | 1 instância, 50 GB | Não usado (§1) |

**Obrigatório:** alerta de orçamento de US$ 1 no compartment, com e-mail quando o gasto
real passar de US$ 0,01. É o que avisa se algum recurso pago foi criado por engano.

---

## 3. Ambiente local (desenvolvimento)

Um `compose.yaml` na raiz do repositório sobe tudo:

| Serviço | Imagem | Porta | Papel |
|---|---|---|---|
| `postgres` | `postgres:18` | 5432 | Banco, em UTC, volume em `/var/lib/postgresql` |
| `migracoes` | `migrate/migrate` | — | Aplica `api/db/migrations` como dono do banco e termina |
| `api` | build de `api/` com `air` | 8080 | API com hot reload. Sobe depois das migrações |
| `worker` | build de `api/` | — | Rotinas agendadas: hoje, a fila de e-mails |
| `mailpit` | `axllent/mailpit` | 8025 (tela), 1025 (SMTP) | Todo e-mail enviado aparece aqui |
| `armazenamento` | `versity/versitygw` | 9000 | Armazenamento S3 local (fotos, anexos). O bucket é uma pasta do volume, criada na subida |
| `app` | build de `app/` | 5173 | Vite com MSW, com proxy de `/api/v1` para a `api` |

```bash
docker compose up -d        # tudo
docker compose down -v      # derruba e apaga o banco
```

Desde o primeiro dia **front, API e banco sobem juntos**. A API começa só com `/health` e o
front continua no mock; cada módulo pronto apaga os mocks dele
([`../front/integracao-com-a-api.md`](../front/integracao-com-a-api.md)).

O front também roda fora do Compose (`cd app && npm run dev`), apontando o proxy para a API
do Compose. É o modo mais rápido para mexer só em tela.

Variáveis obrigatórias da API (a falta derruba o processo na subida): `DATABASE_URL`,
`JWT_SECRET` e `PASSWORD_PEPPER` (32+ caracteres), `SMTP_ADDR`, `SMTP_FROM`, `S3_ENDPOINT`,
`S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `APP_URL`, `TRUSTED_PROXIES`, `TURNSTILE_SECRET`
e, em produção, `TURNSTILE_HOSTNAMES`. **Trocar o pepper invalida todas as senhas.** As opcionais e os padrões estão em
[`../../api/README.md`](../../api/README.md#variáveis-de-ambiente).

O Compose já traz valores de desenvolvimento para todas elas. Para trocar algum, crie um `.env`
na raiz a partir do `.env.example`. O Postgres recebe também `HB3D_APP_PASSWORD`, lida pelo
script que cria o usuário da aplicação.

---

## 4. Produção

```
          Internet ──► Cloudflare (DNS, HTTPS, DDoS, WAF, bots, Access)
                          │ túnel (conexão de saída da VM)
       ┌──────────────────┴──── VM A1 (Ubuntu ARM) · nenhuma porta aberta ──┐
       │  cloudflared ──► Caddy ── hb3d.com.br ──► front estático           │
       │                        └─ hb3d.com.br/api/v1 ──► api:8080          │
       │                                     │                      │
       │  worker ────────────────────────────┤                      │
       │                                     ▼                      │
       │                              postgres:5432 (só rede interna)│
       └──────────────────────────────────────┬─────────────────────┘
                                              │ API S3
                              Object Storage: arquivos · backups
```

- **Um domínio só** para front e API (`/api/v1` no mesmo host): sem CORS, e os cookies
  `SameSite=Strict` funcionam sem exceção.
- O front é **estático**: o `npm run build` gera `dist/`, que o Caddy serve. Sem Node em
  produção. `VITE_USE_MOCKS=false` no build de produção, e só depois que todos os módulos
  migrarem; até lá, a produção não abre ao público.
- Postgres **sem porta exposta** para fora da máquina. Acesso administrativo por SSH pelo
  túnel do Cloudflare, protegido pelo Access ([`cloudflare.md`](./cloudflare.md) §9).
- A API recebe o IP real do visitante no `CF-Connecting-IP` e só confia nele porque nada
  alcança a VM fora do túnel (`TRUSTED_PROXIES` = rede interna do Compose).
- A API conecta como `hb3d_app` (sem DDL, sem `DELETE`); as migrações rodam como o dono,
  num container que termina ([`../base/stack.md`](../base/stack.md#banco)).

### Ambientes

| Ambiente | Onde | Para quê |
|---|---|---|
| Local | Compose no computador | Desenvolvimento |
| Homologação | Mesma VM, outro projeto Compose, outro banco, subdomínio `homolog.` | Conferir o módulo integrado antes de liberar |
| Produção | VM | Loja |

Homologação e produção **não compartilham banco nem bucket**.

### Deploy

1. Push na `main` → GitHub Actions roda os testes do `app/` e da `api/`.
2. Build das imagens `arm64` (runner ARM ou `buildx`; conferir disponibilidade e custo para
   repositório privado), com tag = SHA do commit, no registro.
3. Deploy por SSH **pelo túnel**: o GitHub Actions entra com `cloudflared access ssh` e um
   token de serviço do Access (não há porta 22 aberta). Na VM: `docker compose pull`,
   migrações (container `migracoes`), `docker compose up -d api worker`, troca do `dist/` do
   front.
4. Homologação recebe todo push; produção recebe por tag de versão.

Migração que remove ou renomeia coluna é feita em duas versões (expandir, depois contrair),
para a versão antiga da API continuar funcionando durante o deploy.

---

## 5. Operação

| Tarefa | Como | Frequência |
|---|---|---|
| Backup do banco | `pg_dump` comprimido e cifrado com `age` (chave pública na VM, privada fora dela, com o dono) para o Object Storage, por container agendado. O bucket privado sozinho não basta: uma chave S3 vazada entregaria CPF, e-mail e endereço de todos os clientes (PT-006) | Diário, 14 dias de retenção |
| Teste de restauração | Decifrar o último backup com a chave privada, restaurá-lo num banco descartável e rodar uma consulta de conferência. Confere também que a chave privada guardada ainda abre o arquivo | Mensal |
| Atualização do sistema | `unattended-upgrades` para segurança; reinício programado | Contínua |
| Atualização do Postgres | Versão menor: troca de imagem. Versão maior: `pg_dump` + restauração | Menor: mensal; maior: planejada |
| Monitoramento | Verificação externa de `/health` a cada minuto com alerta por e-mail (conferir serviço gratuito) | Contínua |
| Logs | `docker compose logs`, JSON, rotação pelo Docker (`max-size`) | — |
| Custo | Painel de custos da OCI + alerta de US$ 0,01 | Semanal no início |

### Segurança da máquina

- **Nenhuma porta de entrada aberta**: lista de segurança da OCI sem regra de entrada e
  `ufw default deny incoming`. Todo acesso chega pelo túnel do Cloudflare.
- SSH só por chave, sem senha, sem login de root, e só pelo túnel com o Access.
- Segredos num `.env` com permissão `600`, fora do repositório (inclui o token do túnel e a
  chave secreta do Turnstile). Opcional: OCI Vault.
- `fail2ban` deixa de ser necessário sem SSH exposto; fica como segunda camada, se quiser.

---

## 6. Subida, passo a passo

| Fase | O que | Pronto quando |
|---|---|---|
| 1 | Conta OCI, home region São Paulo, compartment `hb3d`, alerta de orçamento | Alerta visível no console |
| 2 | Rede (VCN, sub-rede pública, **regra temporária de SSH só para o seu IP**) e VM A1 com Ubuntu ARM | SSH entrando |
| 3 | Docker, firewall, atualizações automáticas | `docker run hello-world` |
| 4 | Buckets `hb3d-arquivos`, `hb3d-backups` (privados) e chave S3 de um usuário restrito a eles | Upload de teste com `aws s3 cp` |
| 5 | Zona no Cloudflare, nameservers trocados no registro.br, HTTPS e DNS ([`cloudflare.md`](./cloudflare.md) §12, passos 1 e 2) | Painel do Cloudflare "Ativo" |
| 6 | Compose de homologação com `cloudflared`, Caddy, Postgres e a API só com `/health`; Access na homologação e no SSH; **regra temporária de SSH removida** | `https://homolog.hb3d.com.br/health` responde; varredura de fora não acha porta aberta |
| 6b | WAF, rate limiting, bots e opções do Cloudflare ([`cloudflare.md`](./cloudflare.md) §12, passos 6 a 11) | Testes da tabela do §12 |
| 7 | Backup agendado e cifrado, e primeira restauração | Arquivo no bucket ilegível sem a chave; restauração conferida |
| 8 | Pipeline do GitHub Actions | Push na `main` atualiza a homologação |
| 9 | Produção | Só quando os módulos do lançamento estiverem integrados |

As fases 1 a 8 podem acontecer junto com o módulo 0 do
[cronograma do back-end](../cronograma-backend.md), ou logo depois dele. A produção espera
o lançamento.
