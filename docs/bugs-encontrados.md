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

Nenhum bug aberto.
