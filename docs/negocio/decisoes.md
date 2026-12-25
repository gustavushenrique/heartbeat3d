# Decisões tomadas até agora

Registro das decisões feitas com o Gustavo em 11/11/2026. **Fato** = decidido ou informado por ele. **Hipótese** = precisa ser validada.

## Contexto do negócio (fatos)

- 5 a 10 h por semana disponíveis para o negócio, além do trabalho principal.
- Já tem CNPJ no Simples Nacional, com CNAE de comércio/indústria.
- Orçamento até a validação: R$ 1.500 a 3.000, sem contar impressora e filamento.
- Meta para 12 meses: renda extra pequena.
- Já vendeu algumas placas (de porta HTTP e de humor/profissão), por até R$ 40, para colegas e por indicação. **Hipótese:** esse preço está abaixo do sustentável; falta o cálculo de custo.
- Ainda não tem audiência online relevante.
- Bambu Lab A1 com AMS Lite. Já levantou tempo de impressão, gramas e custo/kg por peça (os números ainda não foram passados).
- **A loja não abre em 2026.** Agora o foco é design e front-end com mocks; a API (Go) vem depois.
- Loja própria: React no front, Go na API (era .NET / C#; trocado em 13/11/2026), PostgreSQL, hospedagem na OCI. Motivo: evitar mensalidade de plataforma. **Atenção:** o gateway de pagamento cobra taxa de qualquer jeito, e frete, nota fiscal e antifraude viram código que ele vai manter sozinho. Reavaliar perto do lançamento.
- Personalização no MVP: **só campo de texto**. O SVG de produção é gerado depois, pelo script Python que ele já tem (fontTools + Shapely). Sem editor visual.

## Monte sua placa (12/11/2026)

- **Fato:** o cliente pode montar a placa: escolhe o **formato** (retangular, quadrado, círculo; a lista vem da API), as **cores** da base, da fonte e a principal (borda + 1ª linha) entre os filamentos disponíveis, uma **frase** pronta e o **acabamento** (lisa, texturizada, fibra de carbono, diamante). A prévia muda ao vivo.
- **Atenção:** isso substitui a decisão anterior "personalização só por campo de texto, sem editor visual" **para este produto**. Os produtos do catálogo continuam com o campo de texto.
- Regras no front e no servidor: fonte ≠ base (bloqueia); contraste fonte/base abaixo de 4,5:1 só avisa; borda igual à base só avisa; frase que não cabe no formato bloqueia.
- **Hipótese:** preços, limites de linhas/caracteres por formato, lista de frases e acréscimo por textura são fictícios.
- **Fato (12/11):** **todas as placas** (catálogo e montador) são impressas **de cabeça para baixo**: o acabamento da placa de impressão sai na face da frente, e o texto e a borda ficam **rentes à superfície, sem relevo** (cor trocada nas primeiras camadas pelo AMS). Substitui o "texto e borda +1,2 mm" das especificações.
- **Fato:** 4 acabamentos, nesta ordem: **lisa, texturizada, fibra de carbono, diamante**. Vêm das placas de impressão PEI.
- **Fato (12/11):** nomes exibidos: "Diamante" (antes "Diamantada", que lembra lixa/disco de corte) e "Efeito fibra de carbono" (deixa claro que é visual, não o material).
- **Fato:** os produtos do catálogo têm **acabamento fixo**, informado no card e na página do produto (o cliente não escolhe). No montador, o cliente escolhe. **Hipótese:** o acabamento de cada produto no mock é fictício.
- **Fato:** impressora Bambu Lab **A1**. Os limites de área de impressão não importam agora: o objetivo desta etapa é o visual.
- **Fato:** o "Próximo lote" do admin agrupa também por **textura** (uma placa de impressão por lote), além das cores.
- **Pendente:** material (PLA/PETG) no montador (hoje fixo em PLA); se o cliente pode digitar uma frase própria.

## Categorias e linha de produtos (12/11/2026, revisão)

- **Fato:** 6 categorias: **Decoração** (placas de porta e de mesa), **Placas personalizáveis** (inclui o montador), **Chaveiros personalizados**, **Escritório e produtividade**, **Setup gamer** e **Utilidades do dia a dia**.
- **Fato:** placas e chaveiros podem ter muitas opções de frase. **Produtos específicos** (suportes, organizadores, abridor, porta-copos, porta-post-it…) têm **no máximo 3 opções**: **Essencial** (mais barata e menor), **Padrão** (intermediária, a que deve vender mais) e **Premium** (mais cara, poucos clientes). A Padrão vem selecionada e marcada como "Mais escolhido".
- **Fato:** entrou o **abridor de garrafa e lata**, com 3 opções. Itens que eram variações do mesmo tipo foram juntados nas 3 opções (ex.: suporte de controle de parede, de mesa e duplo).
- **Fato:** ordem de trabalho: 1) fichas de todos os produtos (feito: [catalogo.md](catalogo.md)); 2) telas; 3) modelos 3D, seguindo o [cronograma](cronograma-produtos.md) de 3 produtos por dia útil.
- **Fato:** modelos 3D podem ser próprios, criados do zero, prontos do MakerWorld ou remixados do MakerWorld com a marca. **Antes de vender, conferir a licença de cada modelo de terceiros** (uso comercial e obras derivadas).
- **Hipótese:** preços, medidas e descrições das 3 opções de cada produto são uma proposta, com valores de teste.

## Cadastro de personalização no admin (12/11/2026)

- **Fato:** o admin tem a página **Personalização**, com 3 cadastros: **Cores** (nome, hex aproximado, PLA/PETG, disponível), **Formatos** das placas personalizáveis (medidas, contorno redondo, limites de texto, acréscimo, disponível) e **Acabamentos** (as placas de impressão: descrição, acréscimo, disponível).
- **Fato:** a loja só oferece o que está disponível. Uma paleta some se qualquer cor dela ficar indisponível. Não dá para excluir cor usada em paleta nem acabamento fixo de produto: marca-se como indisponível.
- **Fato:** o hex de cada cor vem do cadastro e substitui os `fil-*` do design system em tempo de execução. Continua sendo estimativa até calibrar com foto.
- **Pendente:** cadastro de **paletas** pelo admin (hoje as 4 paletas são fixas; só a disponibilidade é calculada); cadastro de produtos e de frases do montador.

## Financeiro do admin (12/11/2026)

- **Fato:** 3 telas novas: **Faturamento** (por período, mais vendidos, por categoria, custo e lucro estimados), **Estoque e compras** de filamento e **Calculadora** de preço.
- **Fato:** é **estimativa para o dia a dia**, não contabilidade. Perde-se filamento em purga, falha e umidade; isso entra como uma **perda estimada em %**. Não há registro de cada impressão: o consumo vem das peças vendidas. Quando quiser, o dono **pesa os rolos** e o saldo recomeça do valor real.
- **Fato:** o objetivo do estoque é saber **quando comprar** cada cor e quanto falta para atender os pedidos em aberto.
- **Hipótese:** parâmetros de custo (tarifa, consumo da A1, valor da hora, embalagem, taxas, impostos, margem) e gramas/horas por peça são **valores de exemplo**. Ajustar na calculadora e com o teste de impressão de cada produto (cronograma).
- **Pendente:** histórico de vendas real vem dos pedidos da API; o mock gera 120 dias fictícios.

## Minha conta e suporte (12/11/2026)

- **Fato:** login com e-mail e senha; "esqueci minha senha" manda **código de 6 dígitos** por e-mail; com o código válido o cliente entra e pode (ou precisa) criar senha nova.
- **Fato:** **compra sem cadastro cria a conta automaticamente** ao finalizar o pedido, sem senha. No próximo acesso o cliente cria a senha pelo fluxo do código (o login já avisa e leva para lá).
- **Fato:** área logada com pedidos, dados pessoais, **vários telefones** (com marca de WhatsApp e principal) e **vários endereços** (o principal preenche o checkout).
- **Fato:** **suporte por chamados, não chat.** O cliente escolhe a categoria (pagamento duplicado, não recebi, danificado, não corresponde às fotos, produto errado, texto personalizado errado, atraso, outro), escreve, anexa até 5 fotos e pode marcar **"prefiro ser respondido pelo WhatsApp"**. O dono responde pelo admin (o cliente lê na conta) ou registra que falou por WhatsApp, ligação ou e-mail; a conversa nesses canais fica fora da plataforma.
- **Pendente:** envio real de e-mail (código, aviso de resposta); trocar e-mail da conta; login do admin (hoje aberto no mock).

## Decisões de 13/11/2026

- **Fato:** o montador oferece **PLA e PETG** (PETG com acréscimo); as cores mostradas dependem do material (cadastro de cores → "Tenho em"). **Sem pintura manual:** as cores são só as do filamento; acabamento manual só quando necessário.
- **Fato:** **abridor de garrafa e lata: 100% PETG**, sem peça de metal.
- **Fato:** no montador o cliente pode **escrever a própria frase, curta**: até 2 linhas de até 20 caracteres (o formato pode limitar mais; o círculo aceita 14), só letras, números e pontuação comum, sem emoji. O texto aparece no admin para conferência.
- **Fato:** **Profissões** viram um **menu próprio**, transversal às categorias: chaveiros, placas de porta e de mesa da mesma profissão (ex.: gerente de operações). O produto continua na sua categoria e ganha a marca de profissão (`professions`).
- **Fato:** a loja ganha **personalidade própria, não cara de marketplace**: faixa "Na fila agora", página "Quem faz", "Ver na minha porta" (foto local, não sai do navegador), link para compartilhar a placa montada, opção "É presente" no checkout, kits prontos, changelog com newsletter, "Me avise quando sair" para produtos em breve, terminal com Ctrl+K e easter eggs, e página de pedidos para empresas com orçamento no admin.
- **Fato:** **API em Go**, com **JWT** e senhas em **Argon2id**. Senha com no mínimo 8 caracteres, 1 maiúscula, 1 minúscula, 1 número e 1 caractere especial. O cadastro passa a **validar o e-mail com código de 6 dígitos** antes de ativar a conta.
- **Fato:** o back-end é feito **um módulo por vez, de ponta a ponta** (back-end completo + integração com o front + testes), na ordem de [cronograma-backend.md](../cronograma-backend.md). Começa por cadastro e login.
- **Fato:** repositório único com `app/` (front), `api/` (Go) e `docs/`. A documentação segue o padrão dos projetos AGIIT e immoo (base, features, regras numeradas, api), e as pendências se dividem em **técnicas** (PT) e **de negócio** (PN).
- **Fato:** a API segue o padrão dos outros projetos: envelope `{ success, message, data, error }`, códigos `ERR_*`, campos em português `snake_case`, rotas `/api/v1` em português. O front é adaptado módulo a módulo.
- **Fato:** **dinheiro em centavos inteiros** (não string decimal como no AGIIT); percentual em decimal.
- **Fato:** front, API e banco sobem juntos desde o início. Cada módulo pronto **apaga os mocks dele**; o resto continua no mock sem mudar nada.
- **Fato:** **cadastro de produtos no admin**: criar, editar, publicar, inativar (parar de vender), mostrar ou ocultar no site, marcar "em breve". **Cupons de desconto**: por código, automáticos (primeira compra), por produto ou categoria, com destaque na página do produto. Tudo validado no back-end.
- **Fato:** infraestrutura recomendada: VM ARM da OCI (Always Free) com Docker Compose e Caddy, Postgres em container com backup no Object Storage. MySQL HeatWave e EasyPanel avaliados e não adotados agora ([infraestrutura](../infra/infraestrutura.md)).
- **Fato (13/11):** a marca é **Heartbeat 3D**, forma curta **`hb3d`** (domínio `hb3d.com.br`, `@hb3d`). Sentido duplo: o sinal de "estou vivo" de um sistema e o batimento do coração, que fala de presente e de feito à mão. O nome inteiro sempre aparece junto da sigla. Busca no INPI em 13/11: "heartbeat" em vigor só nas classes 09, 16, 41 e 42, de terceiros; a classe 35 está extinta. O domínio será registrado no CPF e transferido para o CNPJ depois (PN-085).
- **Fato (14/11):** **o sistema primeiro.** Banco, back-end, front, cadastros, produtos e impressões ficam prontos no ambiente local antes de infraestrutura de produção, marca e lançamento. Ordem completa em [cronograma geral](../cronograma-geral.md), sem prazos.
- **Fato (14/11):** segurança em camadas, começando pelo **Cloudflare no plano gratuito**: DNS, HTTPS, DDoS, WAF, rate limiting, Bot Fight Mode, Turnstile e Access. A VM fica **sem nenhuma porta aberta**, atrás de um Cloudflare Tunnel; fora do Brasil, desafio na entrada do site. Depois vêm as proteções do back-end e do front ([cloudflare.md](../infra/cloudflare.md)).
- **Pendente:** ver [pendências](../pendencias/negocio.md) (revisão das 3 opções, valores reais e o resto).

## Decisões de 17/11/2026

- **Fato (PN-031):** **um CPF por conta.** CPF já usado em outra conta é recusado, com a mensagem
  "Este CPF já está em outra conta. Fale com o suporte." O cliente troca ou apaga o CPF à vontade
  **até o primeiro pedido pago**; depois, só pelo suporte (trava do módulo 7). O cupom de
  primeira compra continua conferido pelo CPF gravado nos pedidos pagos (RN-064). Padrão dos
  marketplaces grandes, por nota fiscal e abuso de cupom (RN-020).
- **Fato (PN-032):** **compra com CPF que já está em outra conta não perde a venda.** O pedido
  guarda o CPF e fica com a conta do e-mail do checkout (nova conta nasce sem CPF), nunca com a
  conta dona do CPF, e o admin vê uma marca no pedido para conferir. A tela não avisa nada, para
  não revelar que o CPF tem conta (RN-020).
- **Fato:** **o CPF não é cifrado na coluna.** A LGPD pede segurança proporcional, não essa
  técnica, e o vazamento mais provável é o de backup: o dump sai cifrado da VM (PT-006), as
  listas do admin mascaram o CPF (PT-027) e a cifra fica para reavaliar (PT-028).
- **Fato:** pendência resolvida **sai do arquivo de pendências**; a decisão fica registrada aqui.
- **Fato (módulo 3):** **o "a partir de" inclui o material mais barato** (RN-054): a opção mais
  barata somada ao menor acréscimo de material do produto.
- **Fato (módulo 3):** **peso, embalagem, filamento e tempo de impressão ficam opcionais** no banco
  até haver os valores reais (PN-025), e a publicação passa a exigi-los no módulo 5.
- **Fato (módulo 3):** enquanto os pedidos são mock (até o módulo 7), o mock **consulta o catálogo
  real** para validar e calcular o preço, em vez de aceitar o que o carrinho manda.
- **Fato (PN-022, módulo 4):** **o admin cria e edita paletas** (RN-049), com nome, as quatro cores
  e se vale para placa de porta.
- **Fato (módulo 4):** **o slug não muda depois de criado** (RN-048): renomear uma cor, um formato,
  um acabamento ou uma paleta muda só o nome exibido.
- **Fato (módulo 4):** **a vitrine sempre confere se mudou** (ETag, sem guardar por um minuto): o
  que o admin salva aparece na loja na hora.
- **Fato (módulo 3):** no ambiente local, o **seed do catálogo roda sozinho** no
  `docker compose up`, depois das migrações; ele só cria o que falta.

## Decisões de 20/11/2026 (módulo 6)

- **Fato (PN-062):** **o frete é cotado pelo Melhor Envio**, um agregador: uma conta, uma
  integração e várias transportadoras, sem contrato próprio. A etiqueta é paga com saldo
  pré-pago. O desenvolvimento usa o sandbox; a conta de produção entra perto do lançamento.
- **Fato (PN-062):** **serviços oferecidos: PAC, SEDEX e Jadlog .Package.** A Loggi saiu na
  mesma data: o sandbox do Melhor Envio não a oferece.
- **Fato (PN-062):** **frete grátis a partir de R$ 300,00** (RN-159), na opção de entrega mais
  barata, sobre o subtotal com desconto e sem o embrulho.
- **Fato:** **o CEP de destino é conferido antes de cotar** (RN-160), na consulta de CEP que a
  loja já usa: o Melhor Envio cota até CEP inexistente, e o erro só apareceria na etiqueta.
- **Fato:** **a retirada em Uberlândia/MG continua**, gratuita e sem endereço (RN-161).
- **Fato:** **CEP de origem provisório 38400-100** (Av. Floriano Peixoto, Centro de Uberlândia),
  configurável, até o
  endereço de postagem.
- **Fato:** **a etiqueta é gerada depois da impressão**, pelo admin, num botão do pedido
  (RN-162). Antes disso o pedido ainda pode ser cancelado, e etiqueta de pedido cancelado é custo
  perdido. Gerar grava o rastreio e leva o pedido a `AGUARDANDO_POSTAGEM`; a postagem o leva a
  `ENVIADO`.
- **Fato:** **dois status novos** (RN-077): `AGUARDANDO_POSTAGEM` (etiqueta gerada, falta levar
  ao ponto) e `AGUARDANDO_RETIRADA` (retirada em Uberlândia). Na retirada o cliente recebe e-mail
  de que a peça está pronta (RN-164).
- **Fato:** **o rastreio vem só do Melhor Envio** (RN-163), sem integração com Correios ou
  Jadlog: a loja consulta, grava os eventos e mostra o histórico no pedido, com o link de
  rastreio. O status anda sozinho na postagem e na entrega.
- **Hipótese (PN-025):** peso e medidas das embalagens são **provisórios**, por tipo de produto
  e por formato do montador.
- **Hipótese (PN-050):** **embrulho de presente a R$ 5,00**, provisório.

## Decisões de 20/11/2026 (módulo 7)

- **Fato (PN-040):** **vale sempre o cupom de maior desconto** (RN-066); cupons nunca se acumulam,
  e toda a conferência é do back-end.
- **Fato (PN-041):** **o cupom acumula com o desconto do Pix** (RN-067): o desconto do Pix é do
  pagamento à vista, não é cupom. Primeira compra no Pix leva os dois.
- **Fato (PN-042):** **cupom automático só de primeira compra** (RN-065). Os demais são por
  código, divulgados (influenciadores, promoções), com início e fim de validade.
- **Fato:** **limites de uso total e por pessoa**, os dois opcionais (RN-063): "as 200 primeiras"
  é total 200; "relâmpago de 80%" é 1 por pessoa; cupom comum não tem limite.
- **Fato (PN-051):** **o texto personalizado é conferido no checkout** (RN-165) e pode ser
  corrigido até a impressão começar (RN-075). Pago, o pedido vai direto para a fila, sem espera:
  um prazo de 24 horas atrasaria todo pedido personalizado em um dia.
- **Fato (PN-012):** por enquanto, **sem revisão obrigatória** do texto antes de imprimir.
- **Fato:** **pedido duplicado é barrado no servidor** (RN-079): a chave de idempotência devolve o
  mesmo pedido em todo clique repetido, e uma cotação de frete vira no máximo um pedido.

## Decisões de 22/11/2026 (módulo 8, pagamento)

- **Fato (PN-060):** **gateway Mercado Pago**, Checkout Transparente com a API de Orders (RN-080).
  O dono não quer dado de cartão passando pela API da loja e quer o pagamento todo no front: o
  cartão é digitado no formulário do Mercado Pago dentro do checkout (RN-084). O Asaas cobra menos
  no cartão, mas só tokeniza no servidor ou leva o cliente para a página dele; o Pagar.me depende
  de aprovação da conta.
- **Fato (PN-060):** **sem boleto**, só Pix e cartão. Boleto deixa pedido parado esperando
  compensar e segura o cupom.
- **Fato (PN-060):** **desconto do Pix de 3%** (RN-086). Era 5%, mas com 5% o Pix custava à loja
  mais que o cartão à vista. Com 3%, o Pix (~3,96% com a taxa) empata com o cartão à vista e o
  dinheiro entra na hora.
- **Fato (PN-060):** **parcelas pela parcela mínima de R$ 50 sem juros**, até 3x, e até 5x com
  juros do cliente (RN-085). Um degrau único ("3x sem juros a partir de R$ 100") dava a parcela
  mais cara para a loja sem ganho de ticket e deixava quem compra pouco sem opção. Os mínimos do
  Mercado Pago (2x a partir de R$ 100, 3x a partir de R$ 150) coincidem com a regra e foram
  conferidos no sandbox em 22/11.
- **Fato (PN-061):** **Pix vale 15 minutos**; **pedido no cartão fica aberto 1 hora** (RN-082).
- **Fato:** a forma de pagamento **não muda depois do pedido**; o cliente **cancela sozinho até a
  impressão**, com estorno automático (RN-087); o cupom só volta no cancelamento e o frete só volta
  antes da postagem (RN-088); chargeback é só registrado por enquanto (RN-089).
- **Fato:** o painel financeiro (módulo 11) mostra, por pedido e por período, **custo do produto,
  custo do envio, custo da transação (Pix e cartão separados) e o que sobra**. A taxa real de cada
  pagamento é gravada desde o módulo 8, e o custo real da etiqueta desde o módulo 9.
- **Taxas da conta em 22/11** (Checkout, recebimento na hora): Pix 0,99%; cartão à vista 4,98%
  (3,98% recebendo em 30 dias); parcelado vendedor 2,99% mais 4,52% no 2x e 6,61% no 3x. Servem de
  referência; o valor que conta é o que o Mercado Pago informa em cada pagamento.

## Decisões de 22/11/2026 (módulo 9, pedidos e produção)

- **Fato (PN-056):** o pedido nasce em "aguardando pagamento" no Pix e no cartão. **O cliente vê
  "Atrasado"** na página do pedido, com a nova previsão de envio que o admin informa (RN-077).
- **Fato (PN-052):** a fila pública **mostra a cidade** de quem comprou, nunca nome, e-mail ou
  endereço (RN-092).
- **Fato (PN-013):** **o lote é por item**: cada peça entra no lote das suas cores e acabamento,
  e o pedido fica pronto quando todos os itens forem impressos (RN-090).
- **Fato:** **sem CSV** na lista de pedidos do admin: tudo em tela.
- **Fato (PN-002, provisório):** capacidade de **6 peças por dia**, editável no admin, até o número
  real.
- **Fato:** o **SVG de impressão fica fora do módulo 9**: o script ainda não está pronto (PT-023).
- **Fato:** o **rastreio é consultado de 3 em 3 horas** (RN-163); o webhook do Melhor Envio exige
  um aplicativo OAuth e fica para depois (PT-064).
- **Fato:** o **remetente fica numa tela de configuração do admin**, e o CEP dele vira a origem da
  cotação (RN-176). A loja começa como **pessoa física**, com declaração de conteúdo; o CNPJ vem
  depois (PN-088).
- **Fato:** **o admin escolhe a caixa** num cadastro de embalagens e **informa o peso** do
  conteúdo, com plástico bolha e brindes; a tela só mostra a soma dos pesos dos itens como
  referência, sem acréscimo automático (RN-177).
- **Fato:** **sem saldo no Melhor Envio, a tela avisa** para incluir saldo no painel deles; a loja
  não paga etiqueta de outro jeito (RN-178).

## Decisões de 25/12/2026 (entrega 9.3, produção)

- **Fato:** a fila de impressão é **uma tela própria do admin**, "Fila de impressão", com os lotes;
  a lista de pedidos ganha o atalho "Próximo lote".
- **Fato:** **o status anda pelos itens**: a primeira peça marcada como impressa leva o pedido a
  "Imprimindo", e a etiqueta e a retirada só aparecem com tudo impresso. O botão "Iniciar
  impressão" deixou de existir (RN-179).
- **Fato:** **o lote é cores + acabamento + material**: PLA e PETG não saem na mesma placa de
  impressão (RN-090).
- **Fato (PN-002, provisório):** o **prazo base também é editável** na configuração, começando em 3
  dias úteis, ao lado das 6 peças por dia; é o "[N] dias úteis" da home (RN-091).

## Design

- **Opção de cor A: marinho + verde.** A marca é feita das cores do filamento.
- **Verde (`verde`) só para:** ação principal, links e status "Enviado". Seleção usa borda `ink` + fundo `surface-sunken`.
- **Marinho:** `marinho` para texto e detalhes; `marinho-fill` (igual nos dois temas) para fundos preenchidos com texto branco.
- **Fundo:** `#fafbfb`. Na loja (home, produto, carrinho, checkout, confirmação, 404), veios de mármore em SVG vetorial (`MarbleBackground`). O admin fica liso.
- **Cards de produto:** `shadow-card` em repouso. No hover/foco, sobem 6px, ganham `shadow-card-hover`, e a placa cresce 4% e inclina -1°, em 200ms. Respeitar `prefers-reduced-motion`.
- **Temas: claro e escuro desde o lançamento.** Toda cor vem de token.
- **Desktop primeiro**, com contêiner de 1200px. **Mobile fica por último**, mas o layout não pode quebrar em tela estreita (flex-wrap, grids `auto-fill`).
- **Tipografia:** Space Grotesk (interface) e JetBrains Mono (rótulos, IDs, código e o texto das placas), ambas Google Fonts sob licença OFL.
- **Ícones:** SVG de traço 1.75px, em `currentColor`. Nada de emoji, nem de logo oficial de tecnologia.

## Paletas de produto (nomes aprovados)

| Paleta | id | Base | Texto | Borda | 1ª linha |
|---|---|---|---|---|---|
| Dark Mode | `dark` | preto | branco | verde | verde |
| Light Mode | `light` | branco | preto | verde | verde |
| Build Passing | `build` | verde | branco | preto | branco |
| Deep Blue | `deep` | marinho | branco | verde | branco |

- Nada de nome de time: os nomes antigos foram descartados por risco de marca registrada.
- **A testar impresso:** primeira linha da Deep Blue em branco vs. verde, e a Build Passing fora da placa de porta (está fora da página de produto da placa de porta).
- Sugestão exibida ao cliente: madeira escura → Deep Blue ou Light Mode; porta clara → Dark Mode.
- As cores `fil-*` são **estimativas**. Vão ser calibradas a partir da foto de uma amostra impressa.

## Telas desenhadas (pasta `telas-referencia/`)

Home e catálogo · Produto · Carrinho (com estado vazio) · Checkout · Pedido confirmado · 404 · Admin (pedidos + próximo lote por paleta). Todas no claro e no escuro.

## Pendências

- ~~Nome da marca. "Placas Nerd" é provisório: deixar num único arquivo de configuração.~~ Decidido: Heartbeat 3D (13/11).
- Preços, frete, prazos e política de trocas para personalizados. Hoje aparecem como `[PREÇO]`, `[N] dias` e `[DEFINIR]`; os mocks usam valores fictícios.
- Calibração das cores `fil-*`.
- Layout mobile (por último).
- Telas institucionais: prazos e envio, trocas, contato, pedidos para empresas.
