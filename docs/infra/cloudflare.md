# Cloudflare: proteções do plano gratuito

> Tudo o que o plano gratuito do Cloudflare oferece para proteger o domínio `hb3d.com.br` e a
> máquina da loja, configurado **antes** das proteções do back-end e do front. É a primeira
> camada: segura volume, varredura e ataque grosso. O que exige conhecer a regra de negócio
> (limite por e-mail, cupom, permissão) fica no back-end (RN-150, RN-154).
>
> Contexto da infraestrutura: [`infraestrutura.md`](./infraestrutura.md). Pendências: PT-015 a
> PT-019 em [`../pendencias/tecnicas.md`](../pendencias/tecnicas.md).
>
> Limites conferidos na documentação oficial em 14/11/2026. Os marcados **(conferir)** não
> foram confirmados na fonte oficial ou mudam com frequência.

## Decisões (14/11/2026)

| Decisão | Escolha |
|---|---|
| Como a VM recebe tráfego | **Cloudflare Tunnel.** Nenhuma porta aberta na VM, nem 80/443 nem SSH |
| Tráfego de fora do Brasil | **Desafio** do Cloudflare na entrada do site (§5, regra 4) |
| Bot Fight Mode | **Ligado** desde a homologação, com teste do webhook de pagamento no módulo 8 (§7) |

## O que o plano gratuito oferece

| Proteção | Plano gratuito | Uso na loja |
|---|---|---|
| DDoS, camadas 3 a 7 | Ilimitado e automático | Sempre ligado (§3) |
| Free Managed Ruleset (WAF) | Sim | Ligado (§5) |
| Regras próprias de WAF | **5 regras**, sem regex; ações: bloquear, desafiar, pular (skip) | Distribuídas em §5 |
| Rate limiting | **1 regra**, contando por IP, janela de 10 s, bloqueio por 10 s; filtro só por caminho e por bot verificado | Login, cadastro e formulários (§6) |
| Bot Fight Mode | Sim; vale para o domínio inteiro e **não aceita exceção** por regra | §7 |
| Bloqueio de robôs de IA | Sim | `[DEFINIR · PN-087]` |
| Turnstile (verificação humana) | Gratuito, desafios ilimitados, até 20 widgets, 10 domínios por widget | Formulários públicos (§8) |
| Cloudflare Tunnel | Sim | Única entrada da VM (§2) |
| Zero Trust Access | Sim (limite de usuários do plano gratuito: conferir) | `/admin`, homologação e SSH (§9) |
| SSL/TLS, HSTS, DNSSEC | Sim | §4 |

---

## 1. Arquitetura

```
 Visitante ──HTTPS──► Cloudflare (DNS, proxy, DDoS, WAF, rate limit, bots, Access)
                          │
                          │  Cloudflare Tunnel (conexão de SAÍDA, iniciada pela VM)
                          ▼
              ┌──────────── VM A1 na OCI ─── nenhuma porta de entrada aberta ──┐
              │  cloudflared ──► caddy (front estático, cabeçalhos)            │
              │                  └──► api:8080 ──► postgres (rede interna)     │
              └────────────────────────────────────────────────────────────────┘
```

- **O domínio continua registrado no registro.br.** Só os **nameservers** passam a ser os do
  Cloudflare; todo o DNS fica no painel do Cloudflare.
- Todos os registros web (`hb3d.com.br`, `www`, `homolog`) com o **proxy ligado** (nuvem
  laranja). Registro sem proxy expõe o destino.
- **O IP da VM não aparece em lugar nenhum.** Como o túnel é uma conexão de saída da VM para o
  Cloudflare, a lista de segurança da OCI e o firewall da máquina **bloqueiam toda entrada**.
  Atacar a máquina sem passar pelo Cloudflare deixa de ser possível.
- O Caddy continua dentro da VM, sem certificado próprio: serve o front estático com
  fallback de rotas, aplica os cabeçalhos de segurança (PT-013) e encaminha `/api/v1` para a
  API. O HTTPS público é do Cloudflare.
- SSH também passa pelo túnel, protegido pelo Access (§9). Não existe porta 22 aberta.

## 2. Cloudflare Tunnel

| Item | Configuração |
|---|---|
| Container | `cloudflared` no Compose de cada ambiente, com o token do túnel num segredo (`.env` com permissão 600) |
| Rotas do túnel | `hb3d.com.br` e `www.hb3d.com.br` → `http://caddy:80`; `homolog.hb3d.com.br` → `http://caddy-homolog:80`; `ssh.hb3d.com.br` → `ssh://localhost:22` |
| Um túnel por ambiente | Homologação e produção com túneis separados: revogar um não derruba o outro |
| Firewall | Lista de segurança da OCI sem regra de entrada; `ufw default deny incoming` na VM |
| Saída | A VM precisa de saída para a porta 7844 do Cloudflare (conferir na documentação do túnel) e 443 |

**O IP real do visitante** chega à API no cabeçalho `CF-Connecting-IP`. A API só confia nesse
cabeçalho porque nada alcança a VM a não ser pelo túnel: `TRUSTED_PROXIES` aponta para a rede
interna do Compose. É esse IP que alimenta o limite por IP do back-end (RN-154) e a auditoria.

## 3. DDoS

- Proteção **automática e ilimitada**, camadas 3 a 7. Não há nada a ligar.
- **Under Attack Mode** (Segurança → Configurações): desafio para todo visitante. **Só durante
  um ataque em andamento**, porque também desafia o webhook de pagamento. Ao ligar, criar uma
  Configuration Rule que o desliga em `/api/v1/webhooks/*` (conferir disponibilidade no plano
  gratuito); se não houver, aceitar que os webhooks falhem durante o ataque e reprocessar
  depois (o gateway reenvia).

## 4. HTTPS e DNS

| Onde | Opção | Valor |
|---|---|---|
| SSL/TLS → Visão geral | Modo de criptografia | **Full (strict)** |
| SSL/TLS → Certificados de borda | Always Use HTTPS | Ligado |
| SSL/TLS → Certificados de borda | Versão mínima do TLS | **1.2** |
| SSL/TLS → Certificados de borda | TLS 1.3 | Ligado |
| SSL/TLS → Certificados de borda | Automatic HTTPS Rewrites | Ligado |
| SSL/TLS → Certificados de borda | HSTS | **Só depois de tudo estável em HTTPS:** `max-age` de 6 meses, incluindo subdomínios. Preload só depois de meses sem problema: desfazer é lento |
| DNS → Configurações | DNSSEC | Ligado; o registro DS é cadastrado no registro.br |
| DNS | CAA | Restringe quem emite certificado para o domínio. O Cloudflare acrescenta as autoridades que ele usa (conferir) |
| DNS | E-mail | SPF, DKIM e DMARC do provedor de e-mail (PT-008); DMARC começa em `p=none`, vai para `quarantine` e depois `reject` |
| E-mail | Email Routing (opcional) | `contato@hb3d.com.br` encaminhado para o seu e-mail, sem servidor de e-mail |

## 5. WAF

**Free Managed Ruleset:** ligado (Segurança → WAF → Regras gerenciadas). Cobre as
vulnerabilidades mais exploradas.

**As 5 regras próprias**, nesta ordem (a ordem importa: o skip vem antes):

| # | Nome | Expressão | Ação | Por quê |
|---|---|---|---|---|
| 1 | Webhook de pagamento | `http.request.uri.path eq "/api/v1/webhooks/pagamentos" and http.request.method eq "POST"` | **Skip** das demais regras próprias e do rate limiting | O gateway chama de servidores na nuvem, sem navegador. A segurança do webhook é a **assinatura**, conferida pelo back-end (RN-081) |
| 2 | Varreduras | `http.request.uri.path contains "/wp-" or http.request.uri.path contains "/.env" or http.request.uri.path contains "/.git" or http.request.uri.path contains "phpmyadmin" or http.request.uri.path.extension in {"php" "asp" "aspx" "jsp" "cgi"}` | **Bloquear** | A loja não tem nada disso. É o grosso do tráfego de robôs procurando falha conhecida |
| 3 | Métodos HTTP | `not http.request.method in {"GET" "HEAD" "POST" "PUT" "PATCH" "DELETE" "OPTIONS"}` | **Bloquear** | Corta `TRACE`, `CONNECT` e afins, que a API não usa |
| 4 | Fora do Brasil | `ip.src.country ne "BR" and not cf.client.bot` | **Desafio gerenciado** | Ver abaixo |
| 5 | Reserva para incidente | — | — | **Deixar vazia.** Durante um ataque, é onde entra o bloqueio do IP, da rede ou do país de origem, sem apagar outra regra |

**Por que a regra 4 vale para o site inteiro, e não só para login, checkout e admin.** O
desafio do Cloudflare é uma página que o navegador mostra; um `fetch` da API não consegue
exibi-la e recebe só um erro. Desafiando apenas as rotas da API sensíveis, quem está fora do
Brasil teria o checkout quebrado no meio da compra. Desafiando **a entrada do site**, a pessoa
resolve o desafio uma vez, ao abrir a loja (normalmente sem perceber), recebe o cookie de
liberação, e as chamadas seguintes da API passam. Quem chama a API direto, sem navegador e de
fora do Brasil, é barrado.
- `not cf.client.bot` deixa passar os buscadores verificados (Google, Bing), que rastreiam de
  fora do Brasil. Sem isso, a loja some da busca.
- **Tempo de liberação** (Segurança → Configurações → Challenge Passage): 30 minutos.

**Detecção de senha vazada não entra.** O campo `password_leaked` do plano gratuito procura a
senha nos nomes de campo comuns (`password`); o contrato da loja usa `senha`, e configurar outro
nome não é do plano gratuito. A verificação de senha fraca é do back-end (RN-002).

## 6. Rate limiting (a única regra do plano gratuito)

| Campo | Valor |
|---|---|
| Expressão | `starts_with(http.request.uri.path, "/api/v1/auth/") or http.request.uri.path in {"/api/v1/newsletter" "/api/v1/orcamentos" "/api/v1/carrinho/calcular"}` |
| Contagem | Por IP (único critério do plano gratuito) |
| Limite | **10 requisições em 10 segundos** |
| Ação | **Bloquear por 10 segundos** (resposta 429) |

- Uma pessoa faz uma ou duas chamadas dessas rotas a cada poucos segundos; 10 em 10 s só
  acontece com robô ou script.
- **O Cloudflare só enxerga IP e caminho.** Cinco senhas erradas para o mesmo e-mail vindas de
  IPs diferentes, reenvio de código antes de 60 s, cupom testado em sequência: tudo isso é
  limitado no **back-end** (RN-005, RN-008, RN-154), que conhece o e-mail, a conta e o cupom.
- O "me avise" (`/api/v1/produtos/:slug/avise-me`) fica com o limite do back-end: o plano
  gratuito não permite curinga no meio do caminho na mesma regra sem estourar o tamanho dela.

## 7. Bots

| Opção | Valor | Observação |
|---|---|---|
| Bot Fight Mode | **Ligado** | Desafia robôs de provedores de nuvem e navegadores automatizados |
| Bloqueio de robôs de IA | `[DEFINIR · PN-087]` | Bloquear impede cópia do catálogo para treinamento; liberar pode trazer visitas por buscas com IA |
| `robots.txt` gerenciado | Conforme PN-087 | |

**Risco conhecido:** o Bot Fight Mode vale para o domínio inteiro e **não aceita exceção por
regra**; a regra 1 (skip do webhook) não o desliga. Os webhooks do gateway de pagamento vêm de
servidores na nuvem e podem ser desafiados.
**Teste obrigatório no módulo 8:** pagamento de teste em homologação com o Bot Fight Mode
ligado. Se o webhook não chegar, **desligar o Bot Fight Mode** e compensar com o Turnstile
(§8), as regras 2 a 4 e os limites do back-end. Registrar o resultado aqui.

## 8. Turnstile

Verificação de que há uma pessoa do outro lado, normalmente invisível. Entra nos formulários
públicos que robôs costumam abusar:

| Formulário | Rota | Módulo |
|---|---|---|
| Cadastro e reenvio de código | `/auth/cadastro`, `/auth/cadastro/reenviar-codigo` | 1 |
| Login | `/auth/login` | 1 |
| Pedir código (esqueci a senha) | `/auth/codigo` | 1 |
| Newsletter | `/newsletter` | 12 |
| Me avise quando sair | `/produtos/:slug/avise-me` | 12 |
| Pedido de orçamento | `/orcamentos` | 13 |

**Regra (RN-158):** o token do Turnstile vai no corpo (`turnstile_token`) e é **validado pelo
back-end** na API do Cloudflare (`siteverify`), conferindo sucesso, domínio e ação, antes de
qualquer outra regra. Token ausente, inválido, vencido ou já usado responde 422
`ERR_VERIFICACAO_HUMANA`. Widget no front sem validação no back-end não protege nada: o robô
chama a API direto.

- Um widget para produção e outro para homologação. A chave secreta fica só no servidor
  (`TURNSTILE_SECRET`).
- **Desenvolvimento** usa as chaves de teste do Cloudflare, que sempre passam ou sempre falham.
  Elas funcionam em qualquer domínio, mas **precisam de internet**: o widget carrega o script
  do Cloudflare e a API chama o `siteverify`. Os testes automáticos não vão à rede: usam um
  verificador falso na API e um widget falso no front.

  | | Sempre passa | Sempre falha |
  |---|---|---|
  | Chave do site (`VITE_TURNSTILE_SITE_KEY`) | `1x00000000000000000000AA` | `2x00000000000000000000AB` |
  | Chave secreta (`TURNSTILE_SECRET`) | `1x0000000000000000000000000000000AA` | `2x0000000000000000000000000000000AA` |

- **Domínio e ação** só são conferidos quando `TURNSTILE_HOSTNAMES` está preenchida, porque as
  chaves de teste respondem com domínio fictício. A variável é **obrigatória em produção**: sem
  ela a API não sobe.
- **Cloudflare fora do ar:** a API responde 503 e a requisição não passa. Na dúvida, não entra.
- O checkout **não** leva Turnstile: o pagamento já é a barreira, e cada atrito ali custa venda.

## 9. Zero Trust Access

Uma tela de login do Cloudflare **antes** da tela de login da loja, para o que só o dono usa.

| Aplicação no Access | Protege | Quem entra |
|---|---|---|
| `hb3d.com.br/admin*` e `hb3d.com.br/api/v1/admin*` | Painel e API do admin | Só o seu e-mail |
| `homolog.hb3d.com.br` | Homologação inteira | Só o seu e-mail |
| `ssh.hb3d.com.br` | SSH pelo túnel (`cloudflared access ssh`) | Só o seu e-mail |

- Identidade: código de uso único por e-mail (já incluso), sem provedor externo.
- **Não substitui** o login e o papel `ADMIN` da loja (RN-014): é uma segunda porta. Quem passar
  pelo Access ainda precisa da sessão de admin.
- Opcional, depois: a API conferir o cabeçalho `Cf-Access-Jwt-Assertion` nas rotas de admin.

## 10. Outras opções

| Onde | Opção | Valor |
|---|---|---|
| Segurança → Configurações | Security Level | Médio |
| Segurança → Configurações | Browser Integrity Check | Ligado |
| Scrape Shield | Email Address Obfuscation | Ligado |
| Scrape Shield | Hotlink Protection | Ligado (impede outros sites de usarem as fotos dos produtos) |
| Cache → Cache Rules | `/api/*` | **Bypass**: resposta da API nunca em cache (dados de sessão, preço) |
| Cache → Cache Rules | `/assets/*` (arquivos com hash do Vite) | Cache longo |
| Cache → Cache Rules | `index.html` | Sem cache: o deploy aparece na hora |
| Notificações | Ataque DDoS, mudança de certificado, túnel caído | E-mail para você |

## 11. O que o Cloudflare **não** cobre

Fica para o back-end e o front, como previsto nas regras e nas pendências:

| Risco | Onde é tratado |
|---|---|
| Força bruta no login por e-mail, de IPs variados | Back-end: bloqueio por conta (RN-008) |
| Abuso de código, cupom, carrinho | Back-end: RN-005, RN-063, RN-069, RN-154 |
| Preço, desconto ou status forjado pelo cliente | Back-end recalcula tudo (RN-070, RN-150) |
| Acesso a dado de outro cliente | Back-end: posse conferida no repositório (RN-016) |
| SQL injection | SQL gerado pelo sqlc, nunca concatenado ([`../api/conventions.md`](../api/conventions.md) §9) |
| XSS | React escapa por padrão; CSP no Caddy (PT-013) |
| CSRF | Cookies `SameSite=Strict` + token no cabeçalho (RN-011) |
| Arquivo malicioso no upload | Back-end confere tipo pelo conteúdo e tamanho (RN-100) |
| Roubo de sessão | Refresh rotativo com detecção de reuso, fingerprint (RN-011, RN-012) |
| Dependência vulnerável | `govulncheck` e `npm audit` no pipeline (PT-014) |
| Perda de dados | Backup diário com restauração testada (PT-006) |

**O front precisa entender as respostas do Cloudflare**, que não seguem o envelope da API: o
429 do rate limiting e o 403 de bloqueio chegam como HTML. O cliente HTTP trata qualquer
resposta que não seja JSON como erro de rede, com mensagem própria ("Muitas tentativas.
Aguarde alguns segundos.") — previsto no módulo 0 ([`../front/integracao-com-a-api.md`](../front/integracao-com-a-api.md)).

## 12. Configuração, em ordem

Faz parte do bloco C do [cronograma geral](../cronograma-geral.md), antes da homologação.

| # | Passo | Como conferir |
|---|---|---|
| 1 | Criar a zona `hb3d.com.br` no Cloudflare (plano gratuito) e trocar os nameservers no registro.br | Painel do Cloudflare mostra "Ativo" |
| 2 | HTTPS e DNS (§4), exceto HSTS | `curl -I http://hb3d.com.br` redireciona para HTTPS |
| 3 | Túnel de homologação e Compose com `cloudflared` (§2) | `homolog.hb3d.com.br/health` responde |
| 4 | Fechar toda entrada na OCI e no `ufw` | Varredura de portas no IP da VM, de fora: nenhuma porta aberta |
| 5 | Access na homologação, no admin e no SSH (§9) | Janela anônima pede o código do Cloudflare |
| 6 | WAF gerenciado e as regras 1 a 4 (§5) | `curl https://hb3d.com.br/.env` → 403; acesso por VPN fora do Brasil → desafio |
| 7 | Rate limiting (§6) | 15 chamadas seguidas ao login → 429 a partir da 11ª |
| 8 | Bot Fight Mode e opções (§7, §10) | Navegação normal sem desafio no Brasil |
| 9 | Turnstile (§8) | Formulário sem token → `ERR_VERIFICACAO_HUMANA` |
| 10 | Teste do webhook com Bot Fight Mode (módulo 8) | Resultado registrado no §7 |
| 11 | Notificações (§10) | E-mail de teste recebido |
| 12 | Produção: túnel próprio, mesmas regras | Mesmos testes, no domínio principal |
| 13 | HSTS, depois de semanas estável | Cabeçalho `Strict-Transport-Security` presente |
