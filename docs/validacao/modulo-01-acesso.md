# Checklist — módulo 1: acesso

Para conferir depois de `docker compose up -d`, em `http://localhost:5173`, com o Mailpit
aberto em `http://localhost:8025`. Regras: RN-001 a RN-016.

> **Pré-requisitos:** banco limpo (`docker compose down -v && docker compose up -d`) e
> **internet**, porque o Turnstile de teste carrega o script do Cloudflare. O admin é criado na
> seção 5, depois de a conta existir.

---

## 1. Criar conta

- [ ] Senha fraca: a lista de requisitos marca ✓ em cada item conforme você digita
      (8+ caracteres, maiúscula, minúscula, número, especial), com ícone e texto.
- [ ] Enviar com senha fraca de propósito (pelo DevTools, sem a validação do front): o
      servidor recusa e a tela mostra o erro **no campo da senha**, listando o que falta.
- [ ] Senha válida → vai para a tela do código, com o e-mail na mensagem.
- [ ] O e-mail chega no Mailpit com o código de 6 dígitos e a validade (15 minutos).
- [ ] Código errado 5 vezes → o código morre e a tela oferece pedir outro.
- [ ] "Reenviar" antes de 60 s fica desabilitado, com a contagem.
- [ ] Código certo → entra logado, e o header mostra "Oi, {nome}".
- [ ] Cadastro com e-mail que já tem conta → **a mesma tela do código** (RN-006), e chega no
      Mailpit o e-mail "Você já tem conta", com o caminho do "esqueci minha senha". A senha
      antiga continua valendo.
- [ ] Fechar a aba na tela do código e entrar com a senha → volta para a tela do código
      (falta confirmar o e-mail).

## 2. Entrar e sair

- [ ] E-mail inexistente e senha errada mostram **a mesma mensagem**.
- [ ] 5 senhas erradas → a sexta, mesmo certa, é recusada com a mesma mensagem; entrar com
      código funciona e desfaz o bloqueio.
- [ ] DevTools → Application → Cookies: `hb3d_refresh` e `hb3d_fgp` existem, `HttpOnly`,
      `SameSite=Strict`. **Não** há token no `localStorage`.
- [ ] F5 na página: continua logado (o refresh renova a sessão).
- [ ] Esperar 15 minutos (ou encurtar o JWT no `.env`) e navegar: a sessão renova sozinha,
      sem voltar para o login.
- [ ] "Sair" → volta deslogado; F5 continua deslogado.

## 3. Esqueci minha senha e conta sem senha

- [ ] "Esqueci minha senha" com e-mail que **não** existe → mesma tela de "enviamos um
      código" (e nada chega no Mailpit).
- [ ] Com e-mail existente → código no Mailpit → "Você já está dentro. Quer trocar a senha
      agora?".
- [ ] Trocar a senha logo em seguida **não pede a senha atual**.
- [ ] Trocar a senha encerra a sessão aberta em outra janela anônima (ela cai no próximo
      clique).
- [ ] Conta criada numa compra (até o módulo 7, criada à mão no banco com `senha_hash`
      nulo): o login leva para a tela "Sua conta ainda não tem senha", que manda o código;
      depois do código, a tela pede para criar a senha.

      ```sql
      -- docker compose exec postgres psql -U hb3d -d hb3d
      INSERT INTO usuario (id, nome, email, status, origem)
      VALUES (gen_random_uuid(), 'Marina Lopes', 'marina@exemplo.com', 'ATIVO', 'CHECKOUT');
      ```
- [ ] Trocar a senha mais de 15 minutos depois de entrar com código: a tela passa a pedir a
      senha atual.

## 4. Várias sessões

- [ ] Entrar no navegador normal e numa janela anônima: as duas ficam logadas (RN-013).
- [ ] Sair numa delas não derruba a outra.
- [ ] Duas abas do mesmo navegador, logadas: F5 nas duas ao mesmo tempo → as duas continuam
      logadas (a renovação não é confundida com roubo).
- [ ] Sair numa aba → a outra aba do mesmo navegador também sai.

## 5. Admin

- [ ] `/admin` deslogado → vai para o login e volta para o admin depois de entrar.
- [ ] `/admin` como cliente → não entra (mensagem de sem permissão).
- [ ] Criar o admin: `cd api && make admin email=<seu e-mail da seção 1>` → "agora é admin".
- [ ] `/admin` como admin → entra, **sem novo login** (o papel não está no token).
- [ ] `make admin email=carla@exemplo.com nome="Carla Mendes"` (conta que não existe) → cria sem
      senha; entrar por "Esqueci minha senha" com o código e definir a senha.
- [ ] Tirar o papel de admin no banco com o admin logado: o próximo clique no admin já é
      recusado (o papel não está no token).

## 6. Turnstile

- [ ] Cadastro, login e pedir código mostram o widget (com a chave de teste que sempre passa,
      ele some sozinho).
- [ ] Trocar para a chave de teste que **sempre falha**: o servidor recusa com a mensagem de
      verificação humana, no formulário.
- [ ] Chamar `POST /api/v1/auth/login` por `curl` sem `turnstile_token`: 422
      `ERR_VERIFICACAO_HUMANA`.
- [ ] Na tela do código, "mande um código novo" só libera depois da contagem e também passa
      pelo widget.

> As chaves que sempre falham: `VITE_TURNSTILE_SITE_KEY=2x00000000000000000000AB` (o widget
> recusa) ou `TURNSTILE_SECRET=2x0000000000000000000000000000000AA` (o servidor recusa). Ponha
> no `.env` da raiz e rode `docker compose up -d`.

## 7. Segurança da sessão

- [ ] Copiar o `hb3d_refresh` antes de um refresh, deixar a renovação acontecer e reenviar o
      cookie antigo (por `curl`): a sessão é encerrada e chega o e-mail de aviso no Mailpit.
- [ ] Copiar o `Authorization` de uma requisição e repetir sem o cookie `hb3d_fgp`: 401.

---

## Verificado automaticamente (não precisa conferir à mão)

- `go test ./...` com Postgres real: política de senha, Argon2id com pepper, código (HMAC,
  tentativas gravadas antes do erro, expiração, reenvio), bloqueio, respostas iguais com e
  sem e-mail, rotação e reuso de refresh, papel lido do banco, permissões do `hb3d_app`.
- `npm run test`: telas de acesso contra um simulador da API v1 (cadastro em duas etapas, lista
  de requisitos, renovação do token, proteção do `/admin`), axe-core nas rotas.
- Conferido por `curl` em 16/11/2026, pelo proxy do front: cadastro, código no Mailpit, cookies,
  refresh, `create-admin`, reuso de refresh com o e-mail de aviso e token sem o cookie `hb3d_fgp`.
- `npm run build` e `npm run lint` limpos.
- Teste que confere que toda rota do Gin está no `openapi.yaml`.
