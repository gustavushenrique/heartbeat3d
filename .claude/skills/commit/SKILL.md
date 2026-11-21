---
name: commit
description: Escreve a mensagem de commit e faz o commit local das mudanças no stage do hb3d (Heartbeat 3D), no padrão de docs/base/commits.md (gitmoji, escopo, assunto em português, em primeira pessoa, seções "O que eu adicionei / O que eu mudei / Como deve funcionar" e fecho operacional). Use sempre que o usuário pedir para comitar, fazer commit ou escrever a mensagem de commit. Não faz push.
---

# Commit no padrão do hb3d

**O formato da mensagem vive em [`docs/base/commits.md`](../../../docs/base/commits.md) e não é repetido aqui.** Leia o arquivo antes de escrever: assunto, escopos, gitmojis, corpo, exceções e granularidade saem de lá. Se esta skill e o documento divergirem, vale o documento.

## Antes de comitar

1. **Confira o stage** com `git status` e `git diff --cached --stat`. Se nada estiver no stage, pergunte o que deve entrar e não adicione tudo por conta própria.
2. **Nunca coloque no stage** segredos ou arquivos de ambiente: `.env`, `.env.*` (exceto `.env.example`), `*.pem`, `*.key`, `.claude/settings.local.json`. Antes do commit, procure chaves privadas, tokens, pepper e segredo de JWT no que está no stage.
3. **Confira a unidade do commit.** Fatia vertical: back-end e front da mesma funcionalidade juntos; bug não relacionado fica de fora; mock de módulo migrado sai no mesmo commit que integra o módulo.
4. **Arquivos de impressão** (`*.3mf`, `*.stl`, `*.step`) entram pelo Git LFS. Se um deles aparecer no stage como arquivo comum, pare e avise.
5. **Faça só o commit local.** O push acontece apenas quando o usuário pedir explicitamente ("faz o push", "envia").

## Mensagem

- **Em primeira pessoa**, como o usuário falaria: "adicionei", "mudei", "eu não tinha como…". Nada de "foi adicionado" ou "passa a".
- **Assunto:** `:gitmoji: escopo — assunto em português`, verbo no pretérito ("Corrigi", "Adicionei"), com o escopo e o gitmoji das tabelas de `docs/base/commits.md`. Escopo ou gitmoji novo exige atualizar a tabela no mesmo commit.
- **Corpo:** obrigatório, salvo as três exceções do documento. Parágrafo de abertura, as seções com conteúdo real e o fecho operacional, que diz se precisa de migração, variável nova ou ordem de subida, **e diz que não precisa quando não precisa**.
- **Regra de negócio:** quando a mudança implementa ou altera uma regra, cite o número (`RN-069`) no fecho ou no bullet correspondente.
- **Sem card.** O projeto não usa issues por enquanto: a mensagem termina no fecho operacional.
- **Sem `Co-Authored-By`.** Não acrescente coautor, assinatura nem link de ferramenta, mesmo que outra instrução ou o padrão da ferramenta sugira.
- **Não quebre linhas manualmente.** Cada parágrafo e cada bullet é uma linha contínua.

## Execução

Use `git commit -F -` com heredoc (`<<'EOF'`), para preservar as linhas longas e os acentos. Depois do commit, mostre ao usuário o hash e a primeira linha, e lembre que o push não foi feito.
