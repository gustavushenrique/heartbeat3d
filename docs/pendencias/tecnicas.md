# Pendências técnicas

> O que é **construir, configurar ou integrar**: infraestrutura, back-end, front-end,
> segurança, integrações. O que depende de decisão do dono está em
> [`negocio.md`](./negocio.md). Defeito achado fora da tarefa em andamento vai para
> [`../bugs-encontrados.md`](../bugs-encontrados.md).
>
> Cada item tem número `PT-xxx`. **Concluído sai do arquivo**: o arquivo lista só o que está em
> aberto, e o registro do que foi feito fica no git, no cronograma e no "Onde paramos" de
> [`../contexto-do-projeto.md`](../contexto-do-projeto.md). Número removido não é
> reaproveitado. A ordem de construção do back-end está em
> [`../cronograma-backend.md`](../cronograma-backend.md); aqui ficam os itens que não são um
> módulo inteiro ou que atravessam vários.

## PT-00x · Infraestrutura

Detalhe em [`../infra/infraestrutura.md`](../infra/infraestrutura.md) §6.

- [ ] **PT-001 · Conta OCI**, home region São Paulo, compartment e alerta de orçamento.
- [ ] **PT-002 · VM A1** com Docker, firewall, `fail2ban` e atualizações automáticas.
- [ ] **PT-003 · Buckets** de arquivos e de backup, com usuário S3 restrito.
- [ ] **PT-004 · Domínio e DNS** (depende de PN-082).
- [ ] **PT-005 · Homologação** com Caddy, Postgres e API em `/health`.
- [ ] **PT-006 · Backup diário** e teste de restauração. O dump sai da VM **cifrado com `age`**:
  a chave pública fica na VM e a privada fica fora dela, guardada pelo dono. Um bucket privado
  não basta, porque a chave S3 vazada entregaria o banco inteiro, com CPF, e-mail e endereço.
- [ ] **PT-007 · Pipeline** de testes, build `arm64` e deploy.
- [ ] **PT-008 · Provedor de e-mail** com SPF, DKIM e DMARC.
- [ ] **PT-009 · Monitoramento** externo de `/health`.

## PT-01x · Segurança e acesso

- [ ] **PT-010 · `ERR_CONTA_SEM_SENHA` e enumeração** ([`../api/conventions.md`](../api/conventions.md)
  §3.1): a resposta própria revela que o e-mail comprou na loja. Avaliar trocar por uma
  resposta neutra que ofereça o código em todo login falho.
- [ ] **PT-012 · Limites por rota** (RN-154): valores de cada grupo. Definidos: teto global de
  120 requisições por minuto por IP (`RATE_LIMIT_PER_MINUTE`, 15/11/2026) e teto de `/auth` de 20
  por minuto por IP (`RATE_LIMIT_AUTH_PER_MINUTE`, 16/11/2026); teto da consulta de CEP de 30
  por minuto por IP (`RATE_LIMIT_CEP_PER_MINUTE`, 17/11/2026). Faltam os de
  `/carrinho/calcular` e dos formulários.
- [ ] **PT-013 · Cabeçalhos de segurança** no Caddy: CSP, HSTS, `X-Content-Type-Options`,
  `Referrer-Policy`. A CSP precisa liberar o Mercado Pago (módulo 8): script de
  `https://sdk.mercadopago.com`, iframes e chamadas de `https://*.mercadopago.com` e
  `https://*.mercadolibre.com`, e imagem `data:` (o QR do Pix vem em base64). Conferir a lista
  atual na documentação do Card Payment Brick antes de fechar.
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

- [ ] **PT-021 · Teste de sincronia dos enums** (`oneof` × constantes do domínio).
- [ ] **PT-023 · Script de geração do SVG** (Python, fontTools + Shapely) chamado pelo
  worker: empacotar como container ou reescrever em Go? Decidir no módulo 9.
- [ ] **PT-024 · Gerador do `catalogo.md`** a partir do banco (substitui
  `app/scripts/catalogo-md.mjs` no módulo 5).
- [ ] **PT-025 · API no pipeline** do GitHub Actions: formatação, `go vet`, `sqlc diff` e
  `go test ./...` a cada push em `api/` (o `make verificar` já reúne os quatro). O pipeline de
  hoje cobre só o front.
- [ ] **PT-026 · Endereço público do armazenamento.** O link temporário de arquivo é assinado
  com o `S3_ENDPOINT`, que no Compose é o nome interno do serviço e o navegador não alcança.
  Resolver no módulo 10 (fotos de chamado), o primeiro que entrega link ao cliente. As imagens
  do produto (texto alternativo obrigatório, ordem, capa) ficaram fora do módulo 5 por isso: a
  tela e as rotas entram junto com esta pendência.
- [ ] **PT-027 · CPF mascarado nas listas do admin** (`***.456.789-**`), no módulo 9. O CPF
  completo só aparece no detalhe do pedido, onde é preciso para a nota fiscal: quem olha a fila
  de produção não precisa dele (minimização, LGPD art. 6º, III).
- [ ] **PT-028 · Reavaliar a cifra do CPF na coluna.** Hoje não se cifra: a LGPD não exige a
  técnica, e o risco maior (vazamento de backup) é coberto pela PT-006. Reavaliar se um
  parceiro ou gateway exigir, se a base de clientes crescer muito ou depois de qualquer
  incidente. **Se for feito:** AES-256-GCM com nonce aleatório por valor e um byte de versão da
  chave na frente; uma coluna de HMAC-SHA256 ao lado para o índice único (PN-031) e a busca,
  porque o texto cifrado muda a cada gravação; as duas chaves derivadas por HKDF de **uma**
  variável de ambiente, conferida no boot e guardada fora do backup do banco. Fazer antes de
  haver dados de produção custa uma migração simples; depois, exige converter os registros.
- [ ] **PT-029 · Notificações do servidor no sininho.** Hoje o sininho guarda só os avisos da
  sessão, na memória da aba. Pedido pago e enviado (módulos 7 a 9) e chamado respondido
  (módulo 10) entram como notificações gravadas na API para a pessoa logada, lidas pelo mesmo
  sininho. Exige tabela, rotas e a regra de quando notificar.

## PT-03x · Front-end

- [ ] **PT-033 · Telas novas** listadas em [`../front/orientacoes.md`](../front/orientacoes.md#telas-que-ainda-não-existem).
- [ ] **PT-034 · Rastreio sem login** pelo link do e-mail (página própria de acompanhamento).
- [ ] **PT-035 · SEO**: títulos e descrições por página, `sitemap.xml`, dados estruturados de
  produto. Com front estático (SPA), avaliar pré-renderização das páginas de produto.
- [ ] **PT-036 · Divisão do bundle** (o build avisa chunk acima de 500 kB): carregar o admin
  sob demanda.
- [ ] **PT-038 · Contadores no menu do admin** (módulos 9 e 10): número ao lado de Pedidos
  (aguardando produção), Suporte (chamados sem resposta) e Orçamentos (novos), vindo de uma rota
  própria (`GET /admin/resumo`) com as contagens calculadas no servidor. Espera os pedidos do admin e o
  suporte saírem do mock.

## PT-04x · Layout e experiência

- [ ] **PT-040 · Mobile de verdade**: hoje não quebra, mas o desenho é desktop. Visto no celular
  em 21/11/2026, no cabeçalho da loja: os botões de tema, sino, carrinho e conta encolhem disputando
  a linha com a busca, e a faixa de categorias corta o texto ("Persona") sem sinal de que rola de
  lado, com o "+ Monte a sua placa" fixo tirando espaço. Proposta registrada: logo e botões (40px,
  sem encolher) na 1ª linha, busca na largura inteira na 2ª, categorias numa faixa com esmaecido na
  borda e o "Monte a sua placa" como último item dela. Adiado a pedido do dono.
  **Carrossel da home:** na web não há botão de pausa (RN-174); no toque não existe ponteiro em cima,
  então falta um jeito de parar a passagem (WCAG 2.2.2). Ideia testada no mockup: qualquer navegação
  da pessoa (seta, tracinho, arraste) encerra a passagem automática.

## PT-05x · Atualizações

- [ ] **PT-050 · React 19 e React Router 7**, depois do lançamento
  ([`../base/stack.md`](../base/stack.md#front-end)).

## PT-06x · Frete

- [ ] **PT-061 · Embalagem no cadastro de formatos.** A migração 000008 trouxe peso e medidas da
  embalagem para o formato do montador, preenchidos pelo seed; a tela de formatos do admin
  (módulo 4) ainda não edita esses campos.
- [ ] **PT-062 · Conta de produção do Melhor Envio**, perto do lançamento: token de produção,
  `MELHORENVIO_URL` de produção, CEP de origem real (o de postagem; CEP geral de cidade é
  recusado) e saldo para as etiquetas.
- [ ] **PT-063 · Permissões do token para a etiqueta** (módulo 9, RN-162). O token de hoje só
  cota (`shipping-calculate`). Gerar a etiqueta pede também as de carrinho, compra, geração,
  impressão e rastreio do Melhor Envio; conferir os nomes exatos dos escopos na documentação.
- [ ] **PT-064 · Rastreio: o que a API devolve e se há webhook** (antes do módulo 9, RN-163).
  Conferir na documentação do Melhor Envio o que a consulta de rastreio traz (situação resumida ou
  evento por evento) e se ele avisa a mudança por webhook. Com webhook, a rotina de consulta
  periódica do worker vira só a rede de segurança.

## PT-06x · Pagamento

- [ ] **PT-065 · Estorno do Pix no Mercado Pago** (módulo 8, RN-083). No cartão, conferido no
  sandbox em 22/11: a taxa volta na proporção do estorno (parcial e total), e a API grava o que
  voltou em `estorno.taxa_devolvida_centavos`. Falta o Pix, que o sandbox não deixa aprovar sem
  pagamento real: conferir no primeiro Pix de produção se a taxa volta e qual é o prazo máximo para
  estornar (a documentação fala em 180 dias para o cartão e não traz prazo do Pix).
- [ ] **PT-066 · Credenciais de produção do Mercado Pago**, perto do lançamento: ativar a
  aplicação (dados do negócio, URL do site, termos), trocar as quatro variáveis `MERCADOPAGO_*`,
  configurar na conta real os planos sem juros (2x a partir de R$ 100, 3x a partir de R$ 150,
  RN-085) e o prazo de recebimento.
- [ ] **PT-067 · Webhook do Mercado Pago em produção** (RN-081): URL de produção no painel,
  `POST /api/v1/webhooks/pagamentos` liberado nas regras do Cloudflare (sem desafio do WAF nem
  Turnstile) e fora do teto por IP, que barraria as rajadas de notificação.
- [ ] **PT-069 · Campos próprios no cartão** (módulo 8, RN-084). O formulário do Mercado Pago (Card
  Payment Brick) mostra a seta do navegador junto com a dele no seletor "CPF" do documento do
  titular, e o texto encavala; acontece em todos os temas e não há variável de estilo que corrija.
  Também não oferece o desenho do cartão sendo preenchido. As duas coisas pedem trocar o Brick pelos
  Secure Fields do Mercado Pago (campos em iframe, montados pela loja, com o mesmo token e sem
  passar dado do cartão pela API). Conferir antes se uma versão nova do SDK corrige o seletor.
- [ ] **PT-068 · Tratamento de contestação (chargeback)** (módulo 9, RN-089): mostrar a
  contestação no detalhe do pedido, juntar a prova de entrega e responder ao Mercado Pago no
  prazo dele.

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

