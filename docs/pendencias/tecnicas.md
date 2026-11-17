# Pendências técnicas

> O que é **construir, configurar ou integrar**: infraestrutura, back-end, front-end,
> segurança, integrações. O que depende de decisão do dono está em
> [`negocio.md`](./negocio.md). Defeito achado fora da tarefa em andamento vai para
> [`../bugs-encontrados.md`](../bugs-encontrados.md).
>
> Cada item tem número `PT-xxx`. Ao concluir, risque e anote a data. A ordem de construção
> do back-end está em [`../cronograma-backend.md`](../cronograma-backend.md); aqui ficam os
> itens que não são um módulo inteiro ou que atravessam vários.

## PT-00x · Infraestrutura

Detalhe em [`../infra/infraestrutura.md`](../infra/infraestrutura.md) §6.

- [ ] **PT-001 · Conta OCI**, home region São Paulo, compartment e alerta de orçamento.
- [ ] **PT-002 · VM A1** com Docker, firewall, `fail2ban` e atualizações automáticas.
- [ ] **PT-003 · Buckets** de arquivos e de backup, com usuário S3 restrito.
- [ ] **PT-004 · Domínio e DNS** (depende de PN-082).
- [ ] **PT-005 · Homologação** com Caddy, Postgres e API em `/health`.
- [ ] **PT-006 · Backup diário** e teste de restauração.
- [ ] **PT-007 · Pipeline** de testes, build `arm64` e deploy.
- [ ] **PT-008 · Provedor de e-mail** com SPF, DKIM e DMARC.
- [ ] **PT-009 · Monitoramento** externo de `/health`.

## PT-01x · Segurança e acesso

- [ ] **PT-010 · `ERR_CONTA_SEM_SENHA` e enumeração** ([`../api/conventions.md`](../api/conventions.md)
  §3.1): a resposta própria revela que o e-mail comprou na loja. Avaliar trocar por uma
  resposta neutra que ofereça o código em todo login falho.
- [x] ~~**PT-011 · Comando `create-admin`** (RN-015).~~ Feito em 16/11/2026: `make admin email=... nome="..."`.
- [ ] **PT-012 · Limites por rota** (RN-154): valores de cada grupo. Definidos: teto global de
  120 requisições por minuto por IP (`RATE_LIMIT_PER_MINUTE`, 15/11/2026) e teto de `/auth` de 20
  por minuto por IP (`RATE_LIMIT_AUTH_PER_MINUTE`, 16/11/2026); teto da consulta de CEP de 30
  por minuto por IP (`RATE_LIMIT_CEP_PER_MINUTE`, 17/11/2026). Faltam os de
  `/carrinho/calcular` e dos formulários.
- [ ] **PT-013 · Cabeçalhos de segurança** no Caddy: CSP, HSTS, `X-Content-Type-Options`,
  `Referrer-Policy`. A CSP precisa liberar o script do gateway de pagamento (módulo 8).
- [ ] **PT-014 · Verificação de dependências** (`govulncheck`, `npm audit`) no pipeline.
- [ ] **PT-015 · Zona `hb3d.com.br` no Cloudflare**: nameservers trocados no registro.br,
  HTTPS, DNSSEC, CAA ([`../infra/cloudflare.md`](../infra/cloudflare.md) §4).
- [ ] **PT-016 · Cloudflare Tunnel** por ambiente e VM sem nenhuma porta de entrada (§2).
- [ ] **PT-017 · WAF, rate limiting e bots** no Cloudflare (§5 a §7), com o teste do webhook de
  pagamento com Bot Fight Mode no módulo 8.
- [ ] **PT-018 · Turnstile** nos formulários públicos, validado no back-end (RN-158, §8):
  módulo 1 feito em 16/11/2026 (cadastro, reenvio, login e pedir código); faltam os módulos 12
  e 13.
- [ ] **PT-019 · Zero Trust Access** no `/admin`, na homologação e no SSH (§9); deploy pelo
  túnel com token de serviço.

## PT-02x · Back-end transversal

- [ ] **PT-020 · Seed** do banco a partir de `app/mocks/*.json` (catálogo, cores, formatos,
  acabamentos, kits, profissões), para o banco nascer com o conteúdo de hoje.
- [ ] **PT-021 · Teste de sincronia dos enums** (`oneof` × constantes do domínio).
- [x] ~~**PT-022 · Teste de permissões do usuário `hb3d_app`** (sem DDL, sem `DELETE`,
  auditoria só de inclusão).~~ Feito em 15/11/2026: o teste falha se uma migração conceder
  mais do que o combinado.
- [ ] **PT-023 · Script de geração do SVG** (Python, fontTools + Shapely) chamado pelo
  worker: empacotar como container ou reescrever em Go? Decidir no módulo 9.
- [ ] **PT-024 · Gerador do `catalogo.md`** a partir do banco (substitui
  `app/scripts/catalogo-md.mjs` no módulo 5).

- [ ] **PT-025 · API no pipeline** do GitHub Actions: formatação, `go vet`, `sqlc diff` e
  `go test ./...` a cada push em `api/` (o `make verificar` já reúne os quatro). O pipeline de
  hoje cobre só o front.
- [ ] **PT-026 · Endereço público do armazenamento.** O link temporário de arquivo é assinado
  com o `S3_ENDPOINT`, que no Compose é o nome interno do serviço e o navegador não alcança.
  Resolver no módulo 10 (fotos de chamado), o primeiro que entrega link ao cliente.

## PT-03x · Front-end

- [x] ~~**PT-030 · Handlers do MSW por módulo**, cliente HTTP com os dois formatos e geração de
  tipos a partir do `api/openapi.yaml` (`npm run api:tipos`) (módulo 0, [`../front/integracao-com-a-api.md`](../front/integracao-com-a-api.md)).~~ Feito em 15/11/2026.
- [x] ~~**PT-031 · Proxy do Vite** para `/api/v1` e `/health`.~~ Feito em 15/11/2026.
- [x] ~~**PT-032 · Sessão em memória** com renovação automática pelo refresh (módulo 1).~~ Feito em 16/11/2026.
- [ ] **PT-033 · Telas novas** listadas em [`../front/orientacoes.md`](../front/orientacoes.md#telas-que-ainda-não-existem).
- [ ] **PT-034 · Rastreio sem login** pelo link do e-mail (página própria de acompanhamento).
- [ ] **PT-035 · SEO**: títulos e descrições por página, `sitemap.xml`, dados estruturados de
  produto. Com front estático (SPA), avaliar pré-renderização das páginas de produto.
- [ ] **PT-036 · Divisão do bundle** (o build avisa chunk acima de 500 kB): carregar o admin
  sob demanda.

## PT-04x · Layout e experiência

- [ ] **PT-040 · Mobile de verdade**: hoje não quebra, mas o desenho é desktop.

## PT-05x · Atualizações

- [ ] **PT-050 · React 19 e React Router 7**, depois do lançamento
  ([`../base/stack.md`](../base/stack.md#front-end)).

## Dívida técnica assumida

Escolhas feitas conscientemente, com o custo conhecido. Ficam aqui para não serem
redescobertas como "bug" (padrão do adois).

- **DT-01 · Limite de requisições em memória.** Com mais de uma instância da API, cada uma
  conta o próprio teto. Resolver exige Redis; entra com a segunda instância. Vale também para
  a espera de 60 s do reenvio de código (RN-005), contada em memória por e-mail, e para o
  cache da consulta de CEP (RN-025), que cada instância teria o seu.
- **DT-02 · Front estático sem pré-renderização.** Páginas de produto dependem de
  JavaScript para aparecer em buscador (PT-035).
- **DT-03 · Postgres em container, não gerenciado.** Backup, restauração e atualização são
  do dono ([`../infra/infraestrutura.md`](../infra/infraestrutura.md) §5).
- **DT-04 · Dois formatos de resposta no cliente HTTP** durante a migração (problem+json do
  mock e envelope da API). O ramo do mock sai quando o último módulo migrar.
- **DT-05 · Tipos do front em inglês** nos módulos ainda não migrados
  ([`../base/padroes-de-codigo.md`](../base/padroes-de-codigo.md)).

