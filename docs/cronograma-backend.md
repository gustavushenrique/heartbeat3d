# Cronograma do back-end

> **Como trabalhar:** um módulo por vez, **de ponta a ponta**: back-end completo, integração
> completa com o front, mocks do módulo apagados, testes passando. Só então começa o
> próximo. Nada de back-end picado.
>
> Cada módulo aponta para a **feature** (entidades), as **regras** (RN), as **rotas** e o
> que muda no **front**. Este arquivo diz a ordem e o que é "pronto"; o detalhe vive nos
> documentos apontados.

## Visão geral

| # | Módulo | Feature | Rotas | Tamanho |
|---|---|---|---|---|
| 0 | Fundação | — | `/health`, `/ready` | M |
| 1 | **Acesso**: cadastro com código, login, esqueci a senha, sessão, papel admin | [acesso](features/acesso.md) | [Acesso](api/endpoints.md#acesso) | G |
| 2 | Dados do cliente: CPF, telefones, endereços | [clientes](features/clientes.md) | [Sessão](api/endpoints.md#sessão-e-dados-do-cliente) | P |
| 3 | Catálogo (vitrine): produtos, categorias, paletas, cores, montador, kits, profissões | [catálogo](features/catalogo-e-produtos.md), [personalização](features/personalizacao.md) | [Catálogo](api/endpoints.md#catálogo) | G |
| 4 | Admin: cores, formatos, acabamentos, paletas, montador | [personalização](features/personalizacao.md) | [Admin personalização](api/endpoints.md#admin-personalização) | M |
| 5 | **Admin: cadastro de produtos**, kits e profissões (telas novas) | [catálogo](features/catalogo-e-produtos.md) | [Admin produtos](api/endpoints.md#admin-produtos-kits-e-profissões) | G |
| 6 | Carrinho calculado no servidor e frete | [pedidos](features/pedidos.md) | [Carrinho e frete](api/endpoints.md#carrinho-frete-e-pedidos) | M |
| 7 | **Pedidos e cupons**: checkout, presente, conta automática, cadastro de cupons (telas novas) | [pedidos](features/pedidos.md), [cupons](features/cupons.md) | [Pedidos](api/endpoints.md#carrinho-frete-e-pedidos), [Admin cupons](api/endpoints.md#admin-cupons) | G |
| 8 | Pagamento (Mercado Pago): Pix, cartão, webhook, expiração, cancelamento, estorno | [pagamentos](features/pagamentos.md) | [Pagamentos](api/endpoints.md#pagamentos) | G |
| 9 | Admin: pedidos, produção, arquivo de impressão, fila pública | [produção](features/producao.md) | [Admin pedidos](api/endpoints.md#admin-pedidos-e-produção) | G |
| 10 | Suporte: chamados com fotos | [suporte](features/suporte.md) | [Suporte](api/endpoints.md#suporte) | M |
| 11 | Financeiro: faturamento, estoque, compras, pesagens, calculadora | [financeiro](features/financeiro.md) | [Admin financeiro](api/endpoints.md#admin-financeiro) | G |
| 12 | Comunidade: me avise, newsletter, changelog | [comunidade](features/comunidade.md) | [Comunidade](api/endpoints.md#comunidade) | P |
| 13 | Pedidos para empresas | [orçamentos](features/orcamentos.md) | [Orçamentos](api/endpoints.md#orçamentos) | P |
| 14 | Ir para produção | — | — | M |

**Tamanho:** P = poucas rotas e regras simples; M = médio; G = muitas regras ou integração
externa. Medida relativa, não estimativa de dias.

**Por que esta ordem:**
- Acesso primeiro: quase tudo depende de saber quem chama, inclusive o admin.
- Catálogo (3) antes do cadastro de produtos (5): a vitrine define o que o cadastro precisa
  preencher, e o seed põe no banco os 42 produtos de hoje.
- Personalização (4) antes de produtos (5): produto aponta para cor, acabamento e material.
- Cupons junto com pedidos (7): o cupom só existe aplicado a um pedido, e a reserva de uso
  nasce na criação dele (RN-069).
- Pagamento (8) separado: dependia da escolha do gateway (PN-060, decidida em 22/11: Mercado
  Pago). O pedido funciona como "aguardando pagamento" antes dele.
- Financeiro, comunidade e empresas leem o que os módulos anteriores gravam.

## Checklist de todo módulo

1. Contrato do módulo revisado em [`api/endpoints.md`](api/endpoints.md) e em
   `api/openapi.yaml`; regra nova
   numerada em [`regras/regras-de-negocio.md`](regras/regras-de-negocio.md).
2. Migração + repositório + serviço + handler, com testes em Postgres real.
3. Front integrado e **mocks do módulo apagados**
   ([`front/integracao-com-a-api.md`](front/integracao-com-a-api.md)).
4. `go test ./...`, `npm run build`, `npm run lint`, `npm run test` passando.
5. Checklist do módulo em [`validacao/`](validacao/) conferido no navegador, com front, API
   e banco locais.
6. Pendências novas em [`pendencias/`](pendencias/); tabela de migração do front atualizada.
7. Commit da fatia vertical, back e front juntos ([`base/commits.md`](base/commits.md)).

---

## 0. Fundação

O mínimo para o módulo 1 rodar de ponta a ponta.

- [x] `api/` com o layout de [`base/stack.md`](base/stack.md#layout-do-repositório), `go.mod`,
  `Makefile`, `sqlc.yaml`, `.air.toml`, `Dockerfile`.
- [x] Configuração tipada e validada no boot.
- [x] Envelope de resposta, tradutor de erros, validação com `data.campos` em português e
  caminho completo ([`api/conventions.md`](api/conventions.md)).
- [x] Middlewares: request id, log estruturado, recuperação de pânico, CORS do
  desenvolvimento, limite por IP, limite de tamanho do corpo.
- [x] `GET /health` e `GET /ready`.
- [x] Script de inicialização do banco (`api/db/init/01-papel-app.sql`): usuário `hb3d_app` e
  suas permissões. Migração inicial: extensões, `evento_auditoria` e `email_saida`.
- [x] Fila de e-mails `email_saida` com o worker enviando por claim-then-send (Mailpit), e
  armazenamento S3 (Versity Gateway), atrás de interfaces ([`features/emails.md`](features/emails.md)).
- [x] `api/openapi.yaml` com `/health` e `/ready`, validado no teste; geração de tipos no
  front configurada.
- [x] `compose.yaml` na raiz: postgres, migracoes, api, worker, mailpit, armazenamento, app
  ([`infra/infraestrutura.md`](infra/infraestrutura.md#3-ambiente-local-desenvolvimento)).
- [x] Front: handlers do MSW separados por módulo, cliente HTTP com os dois formatos, proxy do
  Vite (PT-030, PT-031). **Nenhum comportamento muda.**

**Pronto quando:** `docker compose up -d` sobe tudo, `/health` responde pelo proxy do front, e
os 108 testes do front continuam passando. **Concluído em 15/11/2026**; falta só a conferência
no navegador ([`validacao/modulo-00-fundacao.md`](validacao/modulo-00-fundacao.md)).

---

## 1. Acesso

**Telas:** `/conta/entrar`, `/conta/cadastro`, `/conta/codigo`, `/conta/esqueci`,
`/conta/nova-senha`, header, proteção do `/admin`. **Regras:** RN-001 a RN-016.

- [x] Cadastro em duas etapas, com código de 6 dígitos no e-mail; reenvio após 60 s.
- [x] Política de senha (8 a 128, maiúscula, minúscula, número, especial) e Argon2id com
  pepper.
- [x] Login por senha com bloqueio após 5 erros; respostas que não revelam se o e-mail existe.
- [x] Entrar com código ("esqueci minha senha" e conta sem senha), com troca de senha sem a
  atual nos 15 minutos seguintes.
- [x] JWT de 15 min + refresh rotativo em cookie + fingerprint; detecção de reuso.
- [x] Várias sessões por pessoa; troca de senha encerra as outras.
- [x] Papel `ADMIN`, comando `create-admin`, `/admin/*` protegido.
- [x] Turnstile no cadastro, no reenvio, no login e no pedir código, validado no back-end
  (RN-158), com as chaves de teste do Cloudflare no desenvolvimento.
- [x] Worker: limpeza de códigos usados, sessões vencidas e cadastros pendentes há 7 dias.

**Front:** tela de código também no cadastro; lista de requisitos da senha marcando ✓;
sessão em memória com refresh automático; `AdminLayout` exige admin; sai o `devCode`.

**Pronto quando:** criar conta recebendo o código no Mailpit, entrar, sair, recuperar a
senha, entrar no admin só como admin, e o roubo de refresh derrubar a sessão. Tudo pela
API real. **Concluído em 16/11/2026**; falta só a conferência no navegador
([`validacao/modulo-01-acesso.md`](validacao/modulo-01-acesso.md)).

---

## 2. Dados do cliente

**Telas:** `/conta/dados`, `/conta/enderecos`. **Regras:** RN-016, RN-020 a RN-023, RN-025.

- [x] Nome e CPF com dígito verificador.
- [x] Vários telefones (WhatsApp, principal) e vários endereços (principal), substituídos
  em lista, até 5 de cada.
- [x] Recurso de outro usuário responde 404 (teste com dois clientes).
- [x] Consulta de endereço pelo CEP no servidor, com cache e limite próprio (RN-025).

**Pronto quando:** editar dados, telefones e endereços pela API, e o endereço principal
aparecer no checkout (que ainda é mock no restante). **Concluído em 17/11/2026**; falta só a
conferência no navegador ([`validacao/modulo-02-clientes.md`](validacao/modulo-02-clientes.md)).

---

## 3. Catálogo (vitrine)

**Telas:** home, catálogo, categorias, profissões, produto, montador, kits, mega menu,
terminal (Ctrl+K). **Regras:** RN-030 a RN-038, RN-040, RN-050 a RN-053.

- [x] Migrações de categoria, produto e opções, materiais, cores, paletas, formatos,
  acabamentos, frases, configuração do montador, profissões e kits (`000005_catalogo`).
- [x] **Seed** a partir dos mocks (PT-020): `api/db/seed/*.json` e `cmd/seed`, que roda sozinho
  no Compose e só cria o que falta.
- [x] Listagem com filtros e busca sem acento; detalhe; só `ATIVO` e visível nas listas.
- [x] Paletas filtradas por disponibilidade das cores; kits com economia calculada; "a partir
  de" com o material mais barato (RN-054).
- [x] Cache HTTP nas listas que mudam pouco (`ETag`; desde o módulo 4, `no-cache`, sempre
  conferido).

**Pronto quando:** a loja inteira navega com dados do banco, inclusive o terminal (Ctrl+K)
e o montador, e os mocks de catálogo foram apagados. **Concluído em 17/11/2026**; falta só a
conferência no navegador ([`validacao/modulo-03-catalogo.md`](validacao/modulo-03-catalogo.md)).

---

## 4. Admin: personalização

**Tela:** `/admin/personalizacao`. **Regras:** RN-040 a RN-049.

- [x] CRUD de cores (hex, materiais, disponível), formatos, acabamentos e paletas (RN-049),
  com slug imutável tirado do nome (RN-048).
- [x] Configuração do montador (preço base, limites, padrões, materiais, frases), salva inteira.
- [x] Item em uso não é excluído (`ERR_EM_USO`, com onde e o que fazer).
- [x] Auditoria de toda escrita, só com o que mudou.
- [x] Vitrine revalidada a cada leitura (`Cache-Control: public, no-cache` + `ETag`).

**Pronto quando:** mudar o hex de uma cor no admin muda a vitrine e o montador sem deploy.
**Concluído em 17/11/2026**; falta só a conferência no navegador
([`validacao/modulo-04-personalizacao.md`](validacao/modulo-04-personalizacao.md)).

---

## 5. Admin: cadastro de produtos

**Telas novas:** `/admin/produtos`, `/admin/produtos/:id`, `/admin/kits`,
`/admin/profissoes`. **Regras:** RN-030 a RN-039, RN-050 a RN-053.

- [x] Lista com filtros por status, tipo, visibilidade, disponibilidade, categoria e busca, na
  URL.
- [x] Criar produto em rascunho, editar tudo (opções com preço próprio, materiais, paletas,
  profissões, ficha técnica, personalização, dados de produção, origem e licença do modelo
  3D), duplicar.
- [x] Publicar com conferência de RN-033; inativar; mostrar ou ocultar; em breve com
  previsão.
- [ ] Imagens com texto alternativo obrigatório: **saiu do módulo 5** e entra com o endereço
  público do armazenamento (PT-026).
- [x] Kits e profissões.
- [ ] Gerador do `catalogo.md` a partir do banco (PT-024): **saiu do módulo 5**, sem bloquear
  nada; o script de hoje continua lendo o `produtos.json`.

**Pronto quando:** lançar um chaveiro novo do zero, publicar, vê-lo na loja; inativar e ele
sumir; ocultar e ele sumir das listas. **Concluído em 18/11/2026**; falta só a conferência no
navegador ([`validacao/modulo-05-produtos.md`](validacao/modulo-05-produtos.md)).

---

## 6. Carrinho e frete

**Telas:** `/carrinho`, passo de frete do checkout. **Regras:** RN-042 a RN-046, RN-070,
RN-071, RN-072.

- [x] `POST /carrinho/calcular`: preço de cada item (produto, kit, placa montada) pelo
  servidor, com o item indisponível marcado em vez de recusado.
- [x] Integração com a transportadora (PN-062: Melhor Envio) e cotação com validade de 30 min,
  guardada em `cotacao_frete` e lida por `GET /frete/cotacao/:id`.
- [x] Frete grátis a partir de R$ 300,00 (RN-159) e retirada em Uberlândia (RN-161).

**Pronto quando:** o total do carrinho vem do servidor e o frete é cotado de verdade.

---

## 7. Pedidos e cupons

**Telas:** `/checkout`, `/pedido/:id`, `/conta`; **novas:** campo de cupom, destaque do cupom
no produto, `/admin/cupons`. **Regras:** RN-060 a RN-079, RN-165. Em duas entregas: **7.1
pedido** e **7.2 cupons**, as duas concluídas em 21/11/2026.

- [x] Criação do pedido com recálculo total, idempotência (chave e cotação), cópia dos itens e do
  endereço; conferência do texto no checkout (RN-165) e correção até a impressão (RN-075).
- [x] Presente (mensagem e embrulho), conta automática na compra sem cadastro.
- [x] Cadastro de cupons: código ou automático, percentual, valor fixo ou frete grátis,
  escopo por produto ou categoria, mínimo, limites, primeira compra, destaque no produto.
- [x] Cálculo do desconto como função pura; reserva de uso com a linha travada. A liberação
  fica pronta para o cancelamento e a expiração do pagamento (módulos 8 e 9).
- [x] E-mail de confirmação com link de acompanhamento; "meus pedidos".
- [x] RN-020: CPF travado depois do primeiro pedido pago (troca só pelo suporte). CPF do
  checkout que já está em outra conta: o pedido guarda o CPF, fica com a conta do e-mail (nova
  conta nasce sem CPF), e o admin vê a marca "CPF já cadastrado em outra conta".

**Pronto quando:** comprar com cupom digitado e com cupom de primeira compra automático, sem
login e logado, ver o pedido pelo link do e-mail, e o limite do cupom resistir a dois
checkouts simultâneos.

### 7.3 Banners da home

Entrega acrescentada e concluída em 21/11/2026, antes do pagamento: o módulo 8 espera PN-060 e PN-061, e a
Black Friday é em 27/11. Feature [`banners.md`](features/banners.md), regras RN-170 a RN-175.
**Telas novas:** o carrossel da home e `/admin/banners`.

- [x] Cadastro de banners com destino só interno, produto no visual, cupom anunciado, período,
  ordem e no máximo 6 ativos, conferido com trava.
- [x] `GET /banners` com os banners no ar já resolvidos: preço "a partir de" do servidor, cupom
  vigente, e sem os banners cujo produto, destino ou cupom saiu de cena.
- [x] O hero de hoje como primeiro banner, criado pelo seed.
- [x] Carrossel no DS: passagem a cada 6 s, pausa com o ponteiro ou o foco (sem botão na web,
  RN-174), setas e tracinhos dentro do banner, teclado, arraste no celular e movimento reduzido.
- [x] Imagem de fundo (RN-172), acrescentada em 21/11/2026: upload conferido no servidor, entrega
  pela API só com o banner no ar, faxina da imagem órfã no worker.

**Pronto quando:** cadastrar um banner de Black Friday com cupom e vê-lo na home no período,
desativar o cupom e o banner sair sozinho, e o sétimo banner ativo ser recusado.

---

## 8. Pagamento

**Telas:** pagamento em `/pedido/:id`, preço no Pix no produto, no carrinho e no checkout, estorno
no pedido do admin (provisório até o detalhe do módulo 9). **Regras:** RN-080 a RN-089. Gateway
Mercado Pago, API de Orders (PN-060 e PN-061 decididas em 22/11).

- [x] Passo 0 no sandbox: parcelas sem juros por valor e taxa devolvida no estorno do cartão
  (22/11). O estorno do Pix só se confere em produção (PT-065).
- [x] Desconto do Pix (RN-086) e escada de parcelas (RN-085) no domínio, no catálogo, no carrinho e
  no pedido; boleto fora; prazo de pagamento no pedido.
- [x] Cobrança Pix (QR na página do pedido) e cartão pelo Card Payment Brick (RN-084), trocado
  pelos Secure Fields num formulário da loja em 23/11 (PT-069).
- [x] Webhook assinado e idempotente → `PAGO`, cupom confirmado, fila; contestação registrada.
- [x] Expiração pelo worker (Pix 15 min, cartão 1 h) liberando o cupom.
- [x] Cancelamento pelo cliente até a fila, com estorno automático; estorno total, parcial e manual
  pelo admin (RN-083, RN-087, RN-088).
- [x] Taxa e líquido de cada pagamento e estorno gravados, para o módulo 11.

**Pronto quando:** no sandbox, um Pix, um cartão em 2x sem juros e um em 4x com juros viram "pago"
só pelo webhook, com a taxa gravada; um cancelamento antes da impressão devolve o dinheiro e libera
o cupom.

---

## 9. Admin: pedidos e produção

**Telas:** `/admin/pedidos`, `/admin/pedidos/:id`, faixa "Na fila agora", rastreio em
`/pedido/:id`. **Regras:** RN-077, RN-090 a RN-094, RN-162 a RN-164. Em três entregas (22/11):
**9.1** pedidos no admin, **9.2** envio e **9.3** produção.

**9.1 Pedidos no admin** (concluída em 22/11/2026)

- [x] Lista com filtros na URL, busca, contagens e paginação; detalhe com CPF, WhatsApp, pagamento,
  estornos e histórico; contadores no menu (PT-038).
- [x] Mudanças de status do admin com histórico e auditoria (RN-077); cancelamento pela loja com
  estorno, cupom de volta e e-mail com o motivo (RN-087, RN-088); estorno com tela (RN-083).
- [x] Atraso derivado da data prevista (pagamento + dias de produção em dias úteis), nova previsão
  com histórico e e-mail, e o cliente vendo os dois (RN-077, PN-056).
- [x] Mock da lista, do detalhe, do status e do SVG do admin apagado.

**9.2 Envio** (concluída em 23/11/2026)

- [x] Status `AGUARDANDO_POSTAGEM` e `AGUARDANDO_RETIRADA` (RN-077), com o e-mail de pronto para
  retirada (RN-164).
- [x] Configuração da loja com o remetente, que também vira a origem da cotação, e o cadastro de
  embalagens (RN-176, RN-177).
- [x] Gerar a etiqueta pelo Melhor Envio depois da impressão, com a caixa e o peso escolhidos pelo
  admin, retomando do passo que falhou e avisando a falta de saldo (RN-162, RN-177, RN-178).
- [x] Rastreio pelo worker de 3 em 3 horas: eventos gravados no pedido, na tela do cliente e
  status que anda sozinho na postagem e na entrega (RN-163; webhook depois, PT-064). A etiqueta
  paga que demora a ser gerada é terminada por uma rotina de 2 em 2 minutos.
- [x] Custo real da etiqueta gravado, para o resultado do módulo 11.

**9.3 Produção** (concluída em 25/12/2026, menos o arquivo de impressão)

- [x] Lotes derivados por cores, acabamento e material, cada item no seu lote (RN-090), com
  andamento por item: a primeira peça impressa leva o pedido a `IMPRIMINDO`, e a etiqueta e a
  retirada esperam tudo impresso (RN-179). Tela "Fila de impressão" no admin.
- [x] Fila pública sem dado pessoal, com a cidade (RN-092) e cache de 60 segundos.
- [x] Capacidade de 6 por dia e prazo base de 3 dias úteis, editáveis pelo admin (RN-091, PN-002
  provisório); o prazo base é o "[N] dias úteis" da home.
- [ ] Arquivo de impressão gerado pelo worker: adiado até o script ficar pronto (PT-023).
- [x] Contestação registrada e em destaque no detalhe do pedido (RN-089); o tratamento fica na
  PT-068.
- [x] Mock dos lotes e da fila pública apagado.

---

## 10. Suporte

**Telas:** `/conta/suporte/*`, `/admin/suporte`. **Regras:** RN-100 a RN-103.

- [ ] Chamado com até 5 fotos em `multipart`, conferidas pelo conteúdo.
- [ ] Resposta pelo site ou registro de contato por fora; status; e-mail ao cliente.
- [ ] Fotos por link temporário.

---

## 11. Financeiro

**Telas:** `/admin/faturamento`, `/admin/estoque`, `/admin/calculadora`. **Regras:** RN-110 a
RN-113.

- [ ] Faturamento por período a partir dos pedidos pagos.
- [ ] **Resultado por pedido e por período:** valor recebido, estornos, custo do produto
  (estimado pela calculadora), custo do envio (etiqueta real), custo da transação (taxa real,
  Pix e cartão separados) e o que sobra (decidido em 22/11).
- [ ] Estoque estimado com compras e pesagens; "dá para ~N peças".
- [ ] Configuração de custos da calculadora.

---

## 12. Comunidade

**Telas:** "Me avise", `/changelog`, rodapé; **nova:** `/admin/changelog`. **Regras:**
RN-120 a RN-124.

- [ ] Lista de espera e aviso ao liberar o produto.
- [ ] Newsletter com consentimento registrado e descadastro sem login.
- [ ] Changelog cadastrado no admin.

---

## 13. Pedidos para empresas

**Telas:** `/empresas`, `/admin/orcamentos`. **Regras:** RN-130 a RN-132.

- [ ] Pedido de orçamento com anexo; e-mail para o dono; status no admin.

---

## 14. Ir para produção

- [ ] Fases de [`infra/infraestrutura.md`](infra/infraestrutura.md#6-subida-passo-a-passo) e
  PT-00x.
- [ ] `VITE_USE_MOCKS=false` no build de produção; MSW e `app/mocks/` fora do bundle.
- [ ] Segurança final (PT-013, PT-014) e obrigatoriedades (PN-07x).
