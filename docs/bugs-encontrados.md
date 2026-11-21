# Bugs encontrados

Registro de defeito achado **fora da tarefa em andamento**. Encontrou, anota aqui e segue o
que estava fazendo: não corrige de passagem. Correção não pedida entra no commit errado e
vira ruído no histórico; anotado, o bug vira trabalho visível, que alguém prioriza.

**Quando o bug bloqueia a tarefa em andamento**, a regra muda: aponte explicitamente e
espere decisão, sem contornar com gambiarra e sem corrigir por conta própria.

## Formato

Uma entrada por bug, mais recente no topo:

```
## AAAA-MM-DD — resumo em uma linha

**Onde:** caminho/do/arquivo.ext:linha
**Observado:** o que acontece, em comportamento, não em stack trace
**Impacto:** quem sente, com que frequência, e o que piora se ficar
```

## Ciclo de vida

A entrada **sai deste arquivo quando o bug é corrigido**, e o commit da correção descreve o
que foi consertado. Não há seção de resolvidos: o histórico do git já é esse registro.

---

## 2026-11-21 — O menu "⋯" da última linha de produtos é cortado pela tabela

**Onde:** app/src/features/admin/produtos/admin.module.css:351 (`.tableWrap { overflow-x: auto }`)
e o menu de `AdminProductsPage.tsx` (`AcoesDaLinha`)
**Observado:** o menu é absoluto dentro da tabela, e `overflow-x: auto` faz a tabela cortar também
na vertical. Nas linhas do meio o menu aparece inteiro porque há linhas abaixo; na última (ou com
um filtro que deixe uma linha só), a parte de baixo some. Achado ao montar a lista de cupons, que já
usa o `MenuDeAcoes` do design system (portal com posição fixa) e não tem o problema.
**Impacto:** só no admin, com poucas linhas na tela: "Inativar…" e "Excluir…" ficam fora de alcance
sem rolar a tabela. Correção provável: trocar o menu de produtos pelo `MenuDeAcoes`.

## 2026-11-18 — "Este ano" no faturamento compara com um período que não é o ano anterior

**Onde:** app/src/mocks/finance.ts:320 (o relatório do financeiro ainda é mock, módulo 11)
**Observado:** com "Este ano" (01/01/2026 a 18/11/2026), a comparação vai para 13/02/2025 a
31/12/2025: um período do mesmo tamanho logo antes. Quem olha o ano espera o mesmo trecho do ano
passado (01/01 a 18/11/2025); o mesmo vale para "Este mês" (o mês anterior até o mesmo dia).
**Impacto:** as variações dos indicadores do ano e do mês comparam com o período errado. Os atalhos
de 7, 30 e 90 dias não são afetados. A regra de comparação vira decisão do módulo 11, quando o
relatório sair do mock.

## 2026-11-17 — Dois testes da fila de e-mail falham de vez em quando

**Onde:** api/internal/repository/postgres/email_saida_test.go:201 (`TestDevolverEmailsPresos`) e
api/internal/email/email_test.go:170 (`TestDespachanteRecuperaEmailDeWorkerQueMorreu`)
**Observado:** numa rodada de `make verificar`, os dois falharam juntos; rodados de novo, sozinhos
ou na suíte inteira, passaram. Os dois envelhecem a linha com o `now()` do banco e comparam com um
corte calculado pelo `time.Now()` da máquina. Se o relógio da VM do Docker Desktop estiver
atrasado em relação ao da máquina (acontece depois de suspender o computador), o corte cai do lado
errado. Causa provável, não confirmada.
**Impacto:** só nos testes, e de forma intermitente: um `make verificar` vermelho sem defeito no
código. Passa a pesar quando a API entrar no pipeline (PT-025). Correção provável: calcular o corte
com o relógio do banco, ou envelhecer a linha a partir do mesmo `time.Now()` do teste.
