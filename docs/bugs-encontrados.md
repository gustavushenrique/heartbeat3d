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
