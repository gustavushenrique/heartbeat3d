# Checklist — módulo 1: acesso

Para conferir depois de `docker compose up -d`, em `http://localhost:5173`, com o Mailpit
aberto em `http://localhost:8025`. Regras: RN-001 a RN-016.

> **Pré-requisito:** banco limpo (`docker compose down -v && docker compose up -d`) e um
> admin criado pelo comando `create-admin`.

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
- [ ] Cadastro com e-mail que já tem conta → mensagem de conta existente, com o link
      "esqueci minha senha".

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
      nulo): o login avisa que não há senha e leva para o código.

## 4. Várias sessões

- [ ] Entrar no navegador normal e numa janela anônima: as duas ficam logadas (RN-013).
- [ ] Sair numa delas não derruba a outra.

## 5. Admin

- [ ] `/admin` deslogado → vai para o login e volta para o admin depois de entrar.
- [ ] `/admin` como cliente → não entra (mensagem de sem permissão).
- [ ] `/admin` como admin → entra.
- [ ] Tirar o papel de admin no banco com o admin logado: o próximo clique no admin já é
      recusado (o papel não está no token).

## 6. Turnstile

- [ ] Cadastro, login e pedir código mostram o widget (com a chave de teste que sempre passa,
      ele some sozinho).
- [ ] Trocar para a chave de teste que **sempre falha**: o servidor recusa com a mensagem de
      verificação humana, no formulário.
- [ ] Chamar `POST /api/v1/auth/login` por `curl` sem `turnstile_token`: 422
      `ERR_VERIFICACAO_HUMANA`.

## 7. Segurança da sessão

- [ ] Copiar o `hb3d_refresh` antes de um refresh, deixar a renovação acontecer e reenviar o
      cookie antigo (por `curl`): a sessão é encerrada e chega o e-mail de aviso no Mailpit.
- [ ] Copiar o `Authorization` de uma requisição e repetir sem o cookie `hb3d_fgp`: 401.

---

## Verificado automaticamente (não precisa conferir à mão)

- `go test ./...` com Postgres real: política de senha, Argon2id com pepper, código (HMAC,
  tentativas gravadas antes do erro, expiração, reenvio), bloqueio, respostas iguais com e
  sem e-mail, rotação e reuso de refresh, papel lido do banco, permissões do `hb3d_app`.
- `npm run test`: telas de acesso contra handlers de teste no formato v1, axe-core nas rotas.
- `npm run build` e `npm run lint` limpos.
- Teste que confere que toda rota do Gin está no `openapi.yaml`.
