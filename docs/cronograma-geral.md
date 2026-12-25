# Cronograma geral de execução

> Todas as etapas do projeto, de agora até o lançamento, em ordem. **Sem prazos**: só a
> sequência e o que é "pronto" em cada etapa.
>
> **Princípio (decisão do dono, 14/11/2026): o sistema primeiro.** Banco, back-end, front,
> cadastros, produtos e impressões ficam prontos e funcionando **no ambiente local**, com
> todos os mocks apagados. Só então vêm o acabamento, a infraestrutura de produção, a marca e
> o lançamento.
>
> Este documento diz **a ordem**. O detalhe de cada etapa vive em outro lugar:
> [`cronograma-backend.md`](./cronograma-backend.md) (o que cada módulo entrega),
> [`negocio/cronograma-produtos.md`](./negocio/cronograma-produtos.md) (3 produtos por dia
> útil), [`pendencias/tecnicas.md`](./pendencias/tecnicas.md) (PT) e
> [`pendencias/negocio.md`](./pendencias/negocio.md) (PN).

## Visão geral

| Ordem | Etapa | Frente principal | Status |
|---|---|---|---|
| 0 | Preparação do repositório | Infra local | ✅ 14/11/2026 |
| **A** | **O sistema** | | |
| A1 | Fundação (módulo 0) | Banco, back, front | ✅ 15/11/2026 |
| A2 | Acesso (módulo 1) | Banco, back, front | ✅ 16/11/2026 |
| A3 | Dados do cliente (módulo 2) | Banco, back, front | ✅ 17/11/2026 |
| A4 | Catálogo (módulo 3) | Banco, back, front | ✅ 17/11/2026 |
| A5 | Personalização (módulo 4) | Banco, back, front | ✅ 17/11/2026 |
| A6 | Cadastro de produtos (módulo 5) + **os produtos cadastrados** | Back, front, produtos | 🟨 módulo 18/11/2026; faltam os produtos reais (PN-025) |
| A7 | Carrinho e frete (módulo 6) | Back, front, negócio | ✅ 20/11/2026 |
| A8 | Pedidos e cupons (módulo 7) | Back, front, negócio | ✅ 21/11/2026 |
| A9 | Pagamento (módulo 8) | Back, front, negócio | ✅ 22/11/2026 |
| A10 | Produção (módulo 9) | Back, front, impressão | ✅ 9.1 (pedidos no admin) 22/11/2026, 9.2 (envio) 23/11/2026, 9.3 (produção) 25/12/2026; o arquivo de impressão espera o script (PT-023) |
| A11 | Suporte (módulo 10) | Back, front | ⬜ |
| A12 | Financeiro (módulo 11) | Back, front, negócio | ⬜ |
| A13 | Comunidade (módulo 12) | Back, front | ⬜ |
| A14 | Pedidos para empresas (módulo 13) | Back, front | ⬜ |
| ★ | **Marco: sistema completo** | | ⬜ |
| B | Acabamento do sistema | Front, back, negócio | ⬜ |
| C | Infraestrutura (homologação e produção) | Infra | ⬜ |
| D | Marca e negócio para abrir | Negócio, marca | ⬜ |
| E | Lançamento | Todas | ⬜ |
| — | Depois do lançamento | Todas | — |

**Status:** ⬜ não começou · 🟨 em andamento · ✅ concluída. Atualize esta tabela e a seção
"Onde paramos" de [`contexto-do-projeto.md`](./contexto-do-projeto.md) ao fim de cada etapa.

**Trilha paralela durante todo o bloco A: produtos e impressões.** Enquanto o sistema é
construído, os produtos são testados e fichados na ordem do
[cronograma de produtos](./negocio/cronograma-produtos.md). Ela não espera o sistema, e o
sistema não espera ela, **até a etapa A6**, quando as fichas viram cadastro. Detalhe na
[seção própria](#trilha-paralela-produtos-e-impressões).

---

## Etapa 0 — Preparação do repositório

| Frente | Entrega |
|---|---|
| Repositório | Primeiro commit ([`base/commits.md`](./base/commits.md)); remoto privado no GitHub; modelos 3D no Git LFS |
| Qualidade | Pipeline que roda `npm run build`, `lint` e `test` do `app/` a cada push (o `checkout` sem baixar os arquivos do LFS) |

**Fora da sequência, assim que der:** registrar `hb3d.com.br` (PN-082) e criar `@hb3d`
(PN-084). Não é desenvolvimento, leva minutos, e protege o nome enquanto o sistema é feito.

**Pronto quando:** o código está no GitHub e o pipeline passa.

---

## Bloco A — O sistema

Cada etapa é **um módulo de ponta a ponta**: banco (migrações), back-end, front integrado,
mocks do módulo apagados, testes passando e checklist de [`validacao/`](./validacao/)
conferido no navegador. O que cada módulo entrega está em
[`cronograma-backend.md`](./cronograma-backend.md); aqui ficam a ordem e o que o **negócio e
os produtos** precisam entregar junto.

### A1 — Fundação (módulo 0)

| Frente | Entrega |
|---|---|
| Infra local | `compose.yaml` na raiz: Postgres, migrações, API, worker, Mailpit, armazenamento S3 (Versity Gateway), front |
| Banco | Script de inicialização com o usuário `hb3d_app`; migração inicial: extensões, auditoria, fila de e-mails |
| Back-end | Esqueleto da API: envelope, erros, validação, middlewares, `/health`, `/ready`, `openapi.yaml` |
| Front | Handlers do MSW separados por módulo, cliente HTTP com os dois formatos, proxy do Vite, geração de tipos (PT-030, PT-031) |

**Pronto quando:** `docker compose up -d` sobe tudo, o front fala com a API pelo proxy, e os
testes do front continuam passando sem mudança de comportamento.

### A2 — Acesso (módulo 1)

| Frente | Entrega |
|---|---|
| Banco | `usuario`, `codigo_verificacao`, `sessao` |
| Back-end | Cadastro com código, login, esqueci a senha, sessão com JWT e refresh, papel admin, `create-admin`; validação do Turnstile (RN-158), com as chaves de teste do Cloudflare |
| Front | Tela de código no cadastro, requisitos da senha, sessão em memória, proteção do `/admin`, widget do Turnstile |

**Pronto quando:** [`validacao/modulo-01-acesso.md`](./validacao/modulo-01-acesso.md) inteiro
conferido.

### A3 — Dados do cliente (módulo 2)

| Frente | Entrega |
|---|---|
| Banco | `telefone`, `endereco` |
| Back-end | `GET`/`PUT /sessao` com telefones e endereços |
| Front | `/conta/dados` e `/conta/enderecos` na API real |

### A4 — Catálogo (módulo 3)

| Frente | Entrega |
|---|---|
| Banco | Produto, opções, materiais, cores, paletas, formatos, acabamentos, frases, profissões, kits |
| Back-end | Vitrine: listagem, busca, detalhe, montador, kits; **seed** a partir dos mocks (`api/db/seed`, `cmd/seed`) |
| Front | Loja inteira, montador e terminal (Ctrl+K) lendo do banco |
| Produtos | Seguem na trilha paralela; o seed ainda usa as fichas de exemplo |

### A5 — Personalização (módulo 4)

| Frente | Entrega |
|---|---|
| Back-end | Cadastro de cores, formatos, acabamentos, paletas e montador, com auditoria |
| Front | `/admin/personalizacao` na API real |
| Produtos | **Cores reais:** cadastrar os filamentos que existem na bancada, com o hex calibrado por foto (PN-017) |

### A6 — Cadastro de produtos (módulo 5) + os produtos cadastrados

A etapa em que o sistema e a trilha de produtos se encontram.

| Frente | Entrega |
|---|---|
| Back-end | Cadastro de produtos, opções, kits, profissões; publicar, inativar, ocultar, em breve; imagens |
| Front | **Telas novas** `/admin/produtos`, `/admin/kits`, `/admin/profissoes` |
| Produtos | Cada produto testado na trilha paralela é **cadastrado pelo admin**, com ficha completa (PN-010, PN-011), modelo em [`modelos-3d/`](../modelos-3d/) com `ORIGEM.md` e licença conferida (PN-014), fotos (PN-016) |
| Negócio | Preços reais (PN-003), lista de kits (PN-024) e de profissões (PN-023) |

**Pronto quando:** os produtos testados até aqui estão publicados pelo admin; os que ainda
não foram testados estão em `EM_BREVE` ou `RASCUNHO`; o seed de exemplo foi substituído.

### A7 — Carrinho e frete (módulo 6)

| Frente | Entrega |
|---|---|
| Back-end | Preço calculado no servidor; cotação de frete na transportadora |
| Front | Carrinho e passo de frete com valores da API |
| Negócio | Transportadora e regras de frete (PN-062); peso e embalagem de cada opção, vindos das fichas |

### A8 — Pedidos e cupons (módulo 7)

| Frente | Entrega |
|---|---|
| Back-end | Checkout completo, conta automática, presente, cupons, e-mail de confirmação |
| Front | Campo de cupom, destaque do cupom no produto, `/admin/cupons` (telas novas) |
| Negócio | Cupons do lançamento (PN-043), regras de cupom (PN-040 a PN-042), presente (PN-050), embrulho (PN-005), prazo de correção do texto (PN-051) |

### A9 — Pagamento (módulo 8)

| Frente | Entrega |
|---|---|
| Back-end | Pix e cartão no sandbox do Mercado Pago; webhook; expiração; cancelamento; estorno |
| Front | QR do Pix, cartão no Card Payment Brick, preço no Pix, situação que atualiza sozinha, cancelar pedido |
| Negócio | Gateway, parcelamento e desconto do Pix (PN-060) e prazos (PN-061): decididos em 22/11 |

### A10 — Produção (módulo 9)

| Frente | Entrega |
|---|---|
| Back-end | Pedidos e status no admin, lotes, arquivo de impressão (PT-023), fila pública |
| Front | `/admin/pedidos` e "Na fila agora" na API real |
| Impressão | Fluxo real: pedido de teste → lote → arquivo → impressão → envio, com as [preferências de impressão](../modelos-3d/preferencias-impressao-3d.md) confirmadas (⏳ → ✅) |
| Negócio | Capacidade por dia (PN-002), pedido com cores diferentes (PN-013), cidade na fila (PN-052) |

### A11 — Suporte (módulo 10)

| Frente | Entrega |
|---|---|
| Back-end | Chamados com fotos, respostas, registro de contato por fora |
| Front | `/conta/suporte` e `/admin/suporte` na API real |

### A12 — Financeiro (módulo 11)

| Frente | Entrega |
|---|---|
| Back-end | Faturamento, estoque estimado, compras, pesagens, custos |
| Front | `/admin/faturamento`, `/admin/estoque`, `/admin/calculadora` na API real |
| Negócio | Parâmetros de custo reais (PN-001); gramas e minutos de cada opção vindos das fichas |

### A13 — Comunidade (módulo 12)

| Frente | Entrega |
|---|---|
| Back-end | Lista de espera, newsletter com consentimento, changelog; Turnstile no "me avise" e na newsletter |
| Front | "Me avise", rodapé, `/changelog`, `/admin/changelog` (tela nova) |
| Negócio | Aviso automático ou manual (PN-053), frequência da newsletter (PN-055) |

### A14 — Pedidos para empresas (módulo 13)

| Frente | Entrega |
|---|---|
| Back-end | Pedido de orçamento com anexo, painel no admin; Turnstile no formulário |
| Front | `/empresas` e `/admin/orcamentos` na API real |
| Negócio | Regras para empresas (PN-054) |

### ★ Marco: sistema completo

- Todos os módulos de 0 a 13 concluídos, com os checklists de [`validacao/`](./validacao/)
  conferidos.
- **Nenhum mock restante:** `app/src/mocks/` e `app/mocks/` vazios ou apagados,
  `VITE_USE_MOCKS=false`.
- Compra completa em ambiente local: cadastro → produto real → cupom → frete → pagamento de
  teste → pedido na fila → impressão → envio → chamado de suporte → faturamento.
- Produtos testados publicados; os demais em `EM_BREVE`.

---

## Trilha paralela: produtos e impressões

Corre durante todo o bloco A, no ritmo do [cronograma de produtos](./negocio/cronograma-produtos.md).

Para cada produto, na ordem do cronograma:

1. Modelo 3D: próprio, criado, MakerWorld ou remix, com **licença conferida** (PN-014).
2. Teste de impressão com as [preferências](../modelos-3d/preferencias-impressao-3d.md), na
   placa PEI do acabamento do produto.
3. Arquivo final em `modelos-3d/<slug>/` (LFS), com `ORIGEM.md`: origem, licença, parâmetros
   que funcionaram.
4. Ficha completa (PN-010): medidas, peso da peça e embalada, gramas, minutos, material,
   cores, opções (PN-011, PN-015).
5. Foto da peça real (PN-016).
6. **A partir da etapa A6:** cadastro no admin e publicação.

Antes de A6, as fichas ficam no cronograma de produtos e no `ORIGEM.md`; depois, o cadastro do
admin passa a ser a fonte.

---

## Bloco B — Acabamento do sistema

O que falta para o sistema ser uma loja que pode abrir, além dos módulos.

| Frente | Entrega |
|---|---|
| Front | **Mobile de verdade** (PT-040); SEO: títulos, `sitemap.xml`, dados de produto, pré-renderização das páginas de produto (PT-035); acompanhamento do pedido sem login (PT-034); admin carregado sob demanda (PT-036) |
| Front + negócio | **Páginas obrigatórias:** privacidade (LGPD), termos de uso, trocas e devoluções, prazos e envio, contato, dados da empresa no rodapé (PN-070 a PN-075) |
| Back-end | LGPD: exportar e apagar os próprios dados (RN-155) |
| Segurança | Cabeçalhos de segurança, verificação de dependências (PT-013, PT-014); decisão sobre `ERR_CONTA_SEM_SENHA` (PT-010) |
| Qualidade | [`bugs-encontrados.md`](./bugs-encontrados.md) sem item aberto |
| Conteúdo | Página Quem faz com texto e fotos (PN-081); frase de apoio da marca (PN-086) |

**Pronto quando:** nenhum `[DEFINIR]` visível na loja, e a loja funciona no celular.

---

## Bloco C — Infraestrutura

Detalhe em [`infra/infraestrutura.md`](./infra/infraestrutura.md) §6 e, para as proteções,
[`infra/cloudflare.md`](./infra/cloudflare.md) §12.

1. Conta OCI, home region São Paulo, compartment `hb3d`, alerta de orçamento (PT-001).
2. VM A1 com Docker, firewall e atualizações (PT-002).
3. Buckets de arquivos e de backup (PT-003).
4. **Cloudflare:** zona `hb3d.com.br`, nameservers trocados, HTTPS e DNSSEC (PT-004, PT-015).
5. **Homologação** pelo Cloudflare Tunnel, sem nenhuma porta aberta na VM (PT-005, PT-016), Access no
   `/admin`, na homologação e no SSH (PT-019), WAF, rate limiting e bots (PT-017), backup diário com restauração testada (PT-006),
   pipeline de deploy (PT-007).
6. Provedor de e-mail com SPF, DKIM e DMARC (PT-008); monitoramento de `/health` (PT-009).
7. **Compra de verdade em homologação**, com o gateway em modo de testes.
8. **Produção** (módulo 14): segredos, gateway em modo real, `VITE_USE_MOCKS=false` no build.

**Pronto quando:** homologação e produção no ar com HTTPS, backup restaurado com sucesso pelo
menos uma vez, e custo da OCI em US$ 0,00.

---

## Bloco D — Marca e negócio para abrir

| Item | Referência |
|---|---|
| Pedido de registro da marca no INPI (classes 20, 35, 40) | PN-083 |
| Domínio transferido do CPF para o CNPJ | PN-085 |
| Emissão de nota fiscal definida e testada | PN-063 |
| Estoque inicial de filamento nas cores do catálogo, conferido no estoque estimado | Módulo 11 |
| Embalagem e cartão de presente | PN-050 |
| Instagram com conteúdo antes da abertura: bastidores das impressões, produtos | PN-084 |

**O INPI leva meses** para analisar um pedido, e a data do pedido é o que garante a
prioridade. Se quiser, o pedido pode sair antes, em paralelo ao bloco A, sem atrasar o
sistema.

---

## Bloco E — Lançamento

1. **Lançamento fechado:** loja em produção, divulgada só para amigos, colegas e quem já
   comprou placas. Pedidos reais, poucos.
2. **Ajustes:** o que os primeiros pedidos mostrarem (prazo real, embalagem, frete, texto das
   telas). Novas pendências vão para [`pendencias/`](./pendencias/).
3. **Lançamento aberto:** divulgação no Instagram, cupom de lançamento (PN-043), newsletter.

**Pronto quando:** a primeira venda para um desconhecido foi entregue sem intervenção manual
fora do previsto.

---

## Depois do lançamento

- Atualização do React 19 e do React Router 7 (PT-050).
- Segunda instância da API, com Redis para os limites (DT-01), se o tráfego pedir.
- Painéis que ficaram de fora: trilha de auditoria, e-mails que falharam, paletas novas
  (PN-022).
- Novos produtos: entram pela trilha de produtos e pelo cadastro do admin, sem código.

---

## Como manter este documento

- Ao **começar** uma etapa: status 🟨 na visão geral.
- Ao **concluir**: status ✅, data na linha, e a seção "Onde paramos" de
  [`contexto-do-projeto.md`](./contexto-do-projeto.md) atualizada.
- Mudou a ordem? Mude aqui primeiro, com o motivo numa linha em
  [`negocio/decisoes.md`](./negocio/decisoes.md).
