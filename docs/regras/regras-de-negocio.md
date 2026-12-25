# Regras de negócio

Catálogo único, numerado por bloco. **Regra nova ganha número antes de virar código, e o
código cita o número** (`// RN-071: ...`). Número removido não é reaproveitado.

Toda regra daqui é **aplicada pelo back-end**. O front repete uma regra só quando isso
ajuda quem está usando (avisar antes do envio), nunca no lugar do servidor (RN-150).

Onde aparece `[DEFINIR · PN-xxx]`, o valor ou o comportamento ainda depende de uma
decisão de negócio, registrada em [`../pendencias/negocio.md`](../pendencias/negocio.md).
Até a decisão, vale o que está escrito.

- `RN-00x` — Cadastro, login e senha
- `RN-01x` — Sessão e papéis
- `RN-02x` — Dados do cliente
- `RN-03x` — Catálogo e cadastro de produtos
- `RN-04x` — Personalização e montador
- `RN-05x` — Kits e profissões
- `RN-06x` — Cupons de desconto
- `RN-07x` — Pedido e checkout
- `RN-08x` — Pagamento
- `RN-09x` — Produção e fila
- `RN-10x` — Suporte
- `RN-11x` — Financeiro e estoque
- `RN-12x` — Comunidade: lista de espera, newsletter, changelog
- `RN-13x` — Pedidos para empresas
- `RN-14x` — Auditoria
- `RN-15x` — Transversais
- `RN-17x` — Banners da home

---

## Cadastro, login e senha

**RN-001** — E-mail de `usuario` é único entre registros não excluídos, sem diferenciar
maiúscula de minúscula, e sempre gravado sem espaços nas pontas.

**RN-002** — Senha válida tem **de 8 a 128 caracteres**, com pelo menos **uma letra
maiúscula, uma minúscula, um número e um caractere especial** (qualquer caractere que não
seja letra nem número). A regra é a mesma no cadastro, na redefinição e na troca. A
resposta de erro lista tudo o que falta, não só o primeiro item.

**RN-003** — Senha é guardada como **Argon2id sobre o HMAC-SHA256 da senha com o pepper**
do servidor. Parâmetros mínimos: memória 64 MiB, 3 iterações, paralelismo 2, salt de 16
bytes, hash de 32 bytes, no formato PHC. Hash com parâmetros abaixo do atual é refeito no
próximo login que acertar a senha.

**RN-004** — O cadastro tem duas etapas. Na primeira, o usuário nasce
`PENDENTE_VERIFICACAO` e recebe um código no e-mail. Na segunda, o código correto ativa o
usuário (`ATIVO`, `email_verificado_em` preenchido) e abre a sessão. Usuário pendente não
faz login por senha.

**RN-005** — Código de verificação: **6 dígitos** gerados com fonte criptográfica, válido
por **15 minutos**, de **uso único**, guardado como HMAC com o pepper. **Cinco** tentativas
erradas invalidam o código. Pedir um código novo invalida o anterior da mesma finalidade.
Reenvio só depois de **60 segundos**.

**RN-006** — Cadastro, pedido de código e "esqueci minha senha" respondem **igual**,
exista ou não o e-mail, inclusive no tempo de resposta e no limite de reenvio. Login com
e-mail inexistente confere a senha contra um hash fictício. No cadastro com um e-mail que
já tem conta, nada muda na conta, e o dono recebe um e-mail avisando da tentativa: só ele
fica sabendo.

**RN-007** — Falha de login devolve **uma mensagem só** para e-mail inexistente, senha
errada, usuário inativo ou login bloqueado.

**RN-008** — **Cinco** senhas erradas seguidas para o mesmo e-mail bloqueiam o login por
senha por **15 minutos**. O acerto zera a contagem. Entrar com código (RN-009) desfaz o
bloqueio.

**RN-009** — Quem tem acesso ao e-mail pode entrar com código: pede o código, informa os 6
dígitos e a sessão abre. É o caminho do "esqueci minha senha" e da conta criada numa compra
sem senha (RN-073). Depois de entrar assim, a pessoa pode definir uma senha nova sem
informar a atual por **15 minutos**.

**RN-010** — Conta criada numa compra (RN-073) nasce `ATIVO`, **sem senha** e com e-mail
não verificado. Login por senha nessa conta responde que ela ainda não tem senha, e o front
leva para o código. Entrar com código verifica o e-mail.

## Sessão e papéis

**RN-011** — A sessão vive no banco. O token de acesso (JWT, **15 minutos**) carrega o id da
sessão e o hash de um cookie de fingerprint. A cada requisição o servidor confere que a
sessão está ativa e que o cookie confere. Token válido de sessão encerrada não autoriza
nada.

**RN-012** — Renovação por **refresh token rotativo** em cookie `HttpOnly`, com validade de
**30 dias** a partir do último uso. Cada renovação troca o refresh; o anterior que reaparecer
indica roubo e encerra a sessão, com aviso por e-mail. **Exceção:** o anterior que reaparece
até **30 segundos** depois da troca, com o fingerprint do mesmo navegador, só é recusado: a
sessão continua e ninguém é avisado. É o caso da troca cuja resposta não chegou ao navegador
(recarga, aba fechada, rede que caiu); a pessoa entra de novo. O aviso diz quando o acesso foi
aberto, o navegador e o sistema em termos legíveis ("Chrome no macOS") e o endereço.

**RN-013** — Uma pessoa pode ter **várias sessões** ao mesmo tempo (celular e computador).
Sair encerra só a sessão atual. Trocar ou redefinir a senha encerra **todas as outras**.

**RN-014** — Dois papéis: `CLIENTE` e `ADMIN`. Toda rota `/admin/*` exige `ADMIN`. O papel é
lido do banco a cada requisição, não do token: rebaixar alguém vale na próxima requisição.

**RN-015** — Ninguém vira `ADMIN` pela interface. O primeiro admin é criado por comando no
servidor; os seguintes, pelo mesmo comando.

**RN-016** — Rotas `/sessao/*` só leem e alteram dados do próprio usuário. Id de outro
usuário no caminho, no corpo ou na query não muda isso: o recurso alheio responde 404.

## Dados do cliente

**RN-020** — Nome completo exige nome e sobrenome. CPF, quando informado, é validado pelo
dígito verificador e trafega só com dígitos. **Um CPF por conta:** CPF já usado em outra conta
é recusado (`ERR_CPF_EM_USO`). O cliente troca ou apaga o CPF à vontade até o primeiro pedido
pago; depois, só pelo suporte, porque a nota fiscal e o cupom de primeira compra (RN-064) se
apoiam nele. A trava depois do pedido pago entra com os pedidos (módulo 7).

**CPF no pedido** (PN-032): o pedido guarda o CPF informado no checkout (RN-075), e esse CPF
não precisa ser o da conta. Quando ele já está em outra conta, a compra segue sem erro nem aviso
na tela: o pedido fica com a conta do **e-mail do checkout** (a existente, ou uma nova criada
**sem CPF**), nunca com a conta dona do CPF, e o perfil de quem está logado não muda. O pedido
ganha uma marca interna, "CPF já cadastrado em outra conta", visível só no admin, que não
bloqueia nada. Recusar a compra perderia a venda e revelaria que o CPF tem conta; ligar o pedido
à conta dona do CPF poria endereço e itens de um terceiro dentro dela.

**RN-021** — Telefone com DDD, só dígitos, em um de dois formatos: **celular**, com 11
dígitos e o `9` depois do DDD, ou **fixo**, com 10 dígitos e o primeiro número depois do DDD
entre `2` e `5`. O DDD tem dois dígitos, nenhum deles zero. Cada telefone pode ser marcado
como WhatsApp. Cada pessoa guarda até **5 telefones**.

**RN-022** — Endereço exige CEP (8 dígitos), rua, número, bairro, cidade e UF válida.
Complemento é opcional. Cada pessoa guarda até **5 endereços**.

**RN-023** — Em telefones e em endereços, se a lista não está vazia, **exatamente um** é o
principal. Removido o principal, o primeiro restante assume. Se a lista chegar com mais de
um marcado, vale o primeiro marcado; o servidor corrige, não recusa. O endereço principal
preenche o checkout.

**RN-024** — Trocar o e-mail da conta exige código enviado ao **e-mail novo**. `[DEFINIR ·
PN-030]` se entra agora ou depois.

**RN-025** — A consulta de endereço pelo CEP é **ajuda de preenchimento, não validação**. Ela
é feita pelo servidor, que guarda a resposta do serviço externo por 24 horas. CEP não
encontrado ou serviço fora do ar **não impedem** salvar um endereço: a pessoa preenche à mão,
e o endereço é validado pelos campos, como chegaram (RN-022). Dizer se um CEP tem entrega é
do frete (`ERR_CEP_INVALIDO`).

## Catálogo e cadastro de produtos

**RN-030** — Todo produto tem um **status**: `RASCUNHO`, `ATIVO` ou `INATIVO`.
- `RASCUNHO`: só o admin vê. Nunca aparece na loja nem vende.
- `ATIVO`: pode aparecer e vender, conforme RN-031 e RN-032.
- `INATIVO`: fora de linha. Não aparece, não vende, não aceita "me avise". O link direto
  responde 404. Pedidos antigos continuam com a cópia do que foi comprado (RN-075).

**RN-031** — Produto `ATIVO` tem a marca **visível no site**. Oculto, ele não aparece em
listagem, busca, menu, categoria, profissão nem kit público, mas o link direto continua
funcionando e vendendo (link de campanha, pedido sob encomenda). `[DEFINIR · PN-020]`
confirmar esse comportamento do oculto.

**RN-032** — Produto `ATIVO` tem uma **disponibilidade**: `DISPONIVEL` ou `EM_BREVE`. Em
breve aparece com a previsão (`previsao_texto`, ex.: "dezembro"), não vende e aceita "me
avise quando sair" (RN-120). Passar de `EM_BREVE` para `DISPONIVEL` dispara o aviso
(RN-121).

**RN-033** — Para publicar (`RASCUNHO` → `ATIVO`), o produto precisa de: título, slug,
categoria, descrição, dias de produção, pelo menos uma opção ativa com preço maior que zero,
material, peso e medidas da embalagem (para o frete) de cada opção ativa, e pelo menos uma
paleta permitida, quando o produto tem cor escolhida pelo cliente. Toda opção ativa tem preço
maior que zero: o servidor nunca vende por R$ 0,00. A conferência vale também ao salvar um
produto já publicado, para a edição não esvaziar o que está à venda. `[DEFINIR · PN-026]` o
cadastro ainda não marca produto sem escolha de cor; até lá, toda publicação exige paleta.

**RN-034** — Slug é único, em minúsculas, só letras sem acento, números e hífen. Depois da
primeira publicação o slug não muda: o link já pode estar compartilhado. `[DEFINIR ·
PN-021]` se a troca deve ser permitida com redirecionamento.

**RN-035** — Produtos específicos (suportes, organizadores, abridor…) têm **no máximo 3
opções**: Essencial, Padrão e Premium, nesta ordem. A Padrão é a recomendada ("Mais
escolhido") e vem selecionada. Placas e chaveiros podem ter opções de tamanho em vez das
três.

**RN-036** — Todo produto do catálogo tem **acabamento fixo**, escolhido no cadastro; o
cliente não escolhe. Acessórios cuja face não aparece não têm acabamento.

**RN-037** — Material por produto: `PLA`, `PETG` ou ambos, com acréscimo de preço por
material. O abridor de garrafa e lata é **só PETG**. Não há pintura manual: as cores são
as do filamento.

**RN-038** — Paleta só é oferecida se **todas** as suas cores estiverem disponíveis no
material escolhido (RN-040). A paleta Build Passing não é permitida em placa de porta.

**RN-039** — Produto que já foi vendido não é excluído, só inativado. Exclusão (soft) só
para produto que nunca entrou em pedido.

**RN-054** — O preço **"a partir de"** da vitrine é o da opção ativa mais barata somado ao
**menor acréscimo** entre os materiais do produto, calculado pelo servidor. Sem o acréscimo, um
produto vendido só em PETG mostraria um preço que ninguém consegue pagar. A soma avulsa do kit
(RN-050) usa a mesma conta para cada peça. O número fica fora do bloco 03x, que está cheio.

## Personalização e montador

**RN-040** — Cor de filamento tem nome, hex aproximado, materiais em que existe e
disponibilidade. Cor indisponível some do montador e das paletas, mas continua nos pedidos
já feitos.

**RN-041** — Cor, formato ou acabamento em uso por produto ou pedido não é excluído, só
marcado indisponível.

**RN-042** — No montador: a cor do texto não pode ser igual à da base (bloqueia).
Contraste abaixo de 4,5:1 entre texto e base, ou borda igual à base, só geram aviso.

**RN-043** — As três cores escolhidas precisam existir no material escolhido (PLA ou PETG).

**RN-044** — Frase própria: até **2 linhas** de até **20 caracteres**, ou menos se o formato
pedir (o limite é o menor entre o geral e o do formato). Só letras, números, espaço e
pontuação comum; sem emoji. A mesma regra vale para o texto personalizado dos produtos do
catálogo, com o limite de cada produto.

**RN-045** — Frase que não cabe no formato bloqueia o pedido.

**RN-046** — O preço da placa montada é o preço base mais os acréscimos de formato,
material e acabamento, calculado pelo servidor.

**RN-047** — O texto personalizado aparece no admin para conferência antes da impressão.
`[DEFINIR · PN-012]` se há revisão obrigatória (palavrão, marca, personagem) e se o pedido
pode ser recusado por isso.

**RN-048** — O slug de cor, formato, acabamento, paleta, frase pronta, profissão e kit é gerado
do nome (na frase, do texto; no kit, do título) na criação e não muda depois. No kit, o slug
repetido ganha -2, -3 no fim. Renomear muda só o nome exibido. O slug é o que
identifica o item no CSS das prévias, no carrinho, no link da placa montada e nos pedidos.

**RN-049** — Paletas são cadastradas no admin (PN-022): nome, as quatro cores (base, texto,
destaque e 1ª linha) e se a paleta é permitida em placa de porta. A cor do texto não pode ser a
da base (RN-042). A disponibilidade continua derivada das cores (RN-038). Paleta usada por
produto ou kit não é excluída (`ERR_EM_USO`).

## Kits e profissões

**RN-050** — Kit tem de 2 a 6 itens, uma paleta para o kit inteiro e preço próprio,
menor que a soma avulsa. A economia mostrada é a diferença calculada pelo servidor.

**RN-051** — Kit com algum item `INATIVO`, `EM_BREVE` ou oculto não vende e sai da vitrine.

**RN-052** — Kit vai ao carrinho e ao pedido como **uma linha**, com o preço do kit. O
pedido guarda a composição do kit naquele momento.

**RN-053** — Profissão é uma classificação **transversal**: o produto continua na própria
categoria e pode ter várias profissões.

## Cupons de desconto

**RN-060** — Cupom tem: código (único, sem diferenciar maiúscula, só letras, números e
hífen), tipo (`PERCENTUAL`, `VALOR_FIXO` ou `FRETE_GRATIS`), valor, início e fim de
validade, ativo ou não, e as restrições opcionais de RN-061 a RN-065. O cupom `FRETE_GRATIS` zera
a **entrega mais barata** da cotação, como o frete grátis por valor (RN-159); as outras entregas
continuam cobradas.

**RN-061** — **Escopo:** o cupom vale para o pedido todo, para **produtos escolhidos** ou
para **categorias escolhidas**. Com escopo restrito, o desconto incide só sobre os itens
elegíveis. Categoria escolhida **inclui as subcategorias dela**. A placa do "Monte sua placa" não é
produto do catálogo: só entra em cupom do pedido todo.

**RN-062** — **Valor mínimo do pedido** (subtotal dos itens elegíveis, antes do frete).

**RN-063** — **Limite de usos:** total do cupom e por cliente, os dois opcionais. O total
encerra o cupom quando acaba ("as 200 primeiras pessoas": o 201º pedido é recusado); o por
cliente diz quantas vezes a mesma pessoa usa ("relâmpago de 80%": uma vez só). Sem limite, o
cupom vale quantas vezes for usado dentro da validade. Cliente é identificado pelo usuário **e**
pelo CPF do pedido, para que trocar de e-mail não renove o limite. A conferência é da API, com a
linha do cupom travada (RN-069).

**RN-064** — **Primeira compra:** cupom marcado assim só vale para quem não tem nenhum
pedido pago, conferido por usuário e por CPF. No carrinho, o desconto aparece para quem está logado;
para o visitante, aparece no checkout, quando ele informa o CPF. O pedido confere de novo.

**RN-065** — **Aplicação:** `CODIGO` (o cliente digita) ou `AUTOMATICA` (o servidor aplica
sozinho quando o pedido é elegível). **Automático só existe para primeira compra** (RN-064): todo
outro cupom é por código, divulgado pelo dono, com data de início e de fim. O cupom pode ser
**destacado na página dos produtos do escopo** ("Use o cupom PRIMEIRA10"), por um marcador no
cadastro.

**RN-066** — **Um cupom por pedido.** Se o cliente digitar um código e houver um automático
elegível, vale o de **maior desconto**, e a tela diz qual foi aplicado. Cupons nunca se acumulam
entre si, e toda a conferência é do servidor.

**RN-067** — Desconto percentual e de valor fixo incidem sobre os **itens**, nunca sobre o
frete nem sobre o embrulho de presente. O desconto nunca deixa item com valor negativo. O
arredondamento é por item, para baixo, em centavos. O cupom **acumula com o desconto do Pix**,
que é condição do pagamento à vista e não cupom (RN-086).

**RN-068** — Kit pode ou não aceitar cupom, por marcador no cadastro do cupom. Padrão:
não aceita, porque já tem desconto.

**RN-069** — O uso do cupom é **reservado** quando o pedido é criado e **confirmado** quando o
pagamento é aprovado. Pedido cancelado ou expirado libera a reserva. A conferência de limite
trava a linha do cupom, para que dois pedidos simultâneos não passem do limite. Cupom com uso
confirmado não é excluído nem tem código, tipo ou valor alterados; pode ser desativado ou
ter a validade encerrada.


## Pedido e checkout

**RN-070** — **O servidor recalcula tudo**: preço de cada item, acréscimos, kit, cupom,
frete, embrulho e total. Valor vindo do cliente é ignorado. O carrinho do front é só
estimativa.

**RN-071** — Item de produto `RASCUNHO`, `INATIVO` ou `EM_BREVE`, opção inativa, cor ou
paleta indisponível recusam o pedido, com a indicação do item.

**RN-072** — Dados obrigatórios: nome completo, e-mail, CPF válido, telefone, endereço
completo (quando a entrega não for retirada), opção de frete cotada há no máximo 30 minutos
e forma de pagamento.

**RN-159** — **Frete grátis a partir de R$ 300,00** no subtotal dos itens, já com o desconto do
cupom e sem o embrulho (como no valor mínimo do cupom, RN-062). O grátis vale para a opção de
entrega mais barata da cotação; as outras continuam cobradas, e a retirada já é gratuita.

**RN-160** — **A cotação de frete é do servidor.** Ele cota pelo CEP de destino e pelos itens
(peso e medidas da embalagem de cada opção ou formato, RN-033), guarda as opções com validade de
**30 minutos** (RN-072) e devolve um id. O pedido manda só o id da cotação e o da opção
escolhida; valor e prazo vindos do cliente são ignorados (RN-070). Cotação vencida, ou feita para
outros itens, é recusada com `ERR_COTACAO_EXPIRADA`, e a tela cota de novo. Antes de cotar, o
CEP de destino é conferido na consulta de CEP (RN-025), porque o agregador cota qualquer número de
8 dígitos: CEP que não existe é `ERR_CEP_INVALIDO`; com a consulta fora do ar, a cotação segue sem
conferir. Os serviços
oferecidos são os configurados no servidor: PAC, SEDEX e Jadlog .Package.

**RN-161** — **Retirada em Uberlândia/MG** é sempre oferecida na cotação, gratuita, sem prazo de
transporte e sem endereço de entrega (RN-072). O local é combinado com o cliente depois da
compra.

**RN-073** — Compra sem login com e-mail que **não** tem conta cria a conta automaticamente,
sem senha (RN-010). Com e-mail que **já** tem conta, o pedido entra nessa conta. Em nenhum
dos dois casos a resposta revela dados da conta.

**RN-074** — **Presente:** mensagem de até 200 caracteres e embrulho opcional, com valor
próprio somado ao total. `[DEFINIR · PN-050]` se a caixa vai sem preço e como fica a nota
fiscal.

**RN-075** — O item do pedido guarda **cópia** de título, opção, material, cores, acabamento,
texto, preço unitário e composição do kit no momento da compra. Mudar o produto depois não
muda o pedido. O cliente pode **corrigir o texto personalizado até a impressão começar**: em
`AGUARDANDO_PAGAMENTO`, `PAGO` e `NA_FILA`, pela página do pedido ou pelo link do e-mail de
confirmação. Em `IMPRIMINDO`
a correção trava (`ERR_TEXTO_TRAVADO`). A correção segue RN-044 e fica no histórico do pedido.
Vale também para o item que aceita texto e foi comprado sem ele, com o padrão da placa: o cliente
pode incluir um texto no mesmo prazo (decidido em 22/11/2026).

**RN-076** — Número do pedido sequencial e legível (`#0014`), sem buracos por
concorrência. O id interno é UUID.

**RN-077** — Status e transições permitidas:

| De | Para |
|---|---|
| `AGUARDANDO_PAGAMENTO` | `PAGO`, `CANCELADO` (expirado, RN-082, ou pelo cliente, RN-087) |
| `PAGO` | `NA_FILA`, `CANCELADO` (com estorno) |
| `NA_FILA` | `IMPRIMINDO` (pela primeira peça impressa, RN-179), `CANCELADO` (com estorno) |
| `IMPRIMINDO` | `AGUARDANDO_POSTAGEM` (entrega), `AGUARDANDO_RETIRADA` (retirada), as duas só com tudo impresso (RN-179) |
| `AGUARDANDO_POSTAGEM` | `ENVIADO` |
| `AGUARDANDO_RETIRADA` | `ENTREGUE` |
| `ENVIADO` | `ENTREGUE` |

Depois de `IMPRIMINDO` não há cancelamento: a peça personalizada já existe. Transição fora da
tabela é recusada.

**Atrasado** não é status: é marcação derivada. A **data prevista de envio** é calculada quando o
pagamento é confirmado: a data do pagamento mais os dias de produção do pedido, em dias úteis
(segunda a sexta, no fuso de Brasília). Passou dela e o pedido ainda não foi enviado
(`AGUARDANDO_POSTAGEM` conta como não enviado), ele está atrasado. O admin informa uma **nova
previsão**, com motivo opcional, que fica no histórico e vai por e-mail ao cliente; a marcação
passa a contar a partir dela. **O cliente vê** "Atrasado" e a nova previsão na página do pedido
(PN-056).

**RN-078** — O cliente acompanha o pedido logado ou pelo link com token enviado no e-mail de
confirmação. Sem um dos dois, o pedido responde 404.

**RN-079** — "Finalizar compra" é idempotente, para que clique repetido, rede lenta ou página
recarregada nunca gerem dois pedidos:

- O checkout manda uma **chave de idempotência**, criada no primeiro clique e reaproveitada em
  toda nova tentativa até o pedido dar certo. A mesma chave devolve o **mesmo pedido**, sem criar
  outro; dois envios simultâneos com a mesma chave também resultam num pedido só. A mesma chave
  com outro conteúdo é recusada (`ERR_IDEMPOTENCIA_CONFLITO`).
- **Uma cotação de frete vira no máximo um pedido.** Outro envio com a mesma cotação, mesmo com
  chave nova (outra aba), é recusado com `ERR_PEDIDO_DUPLICADO`, que traz o id do pedido já feito.
  Comprar de novo de propósito pede uma cotação nova.

**RN-165** — **Conferência do texto no checkout.** Pedido com texto personalizado (produto do
catálogo com texto ou placa com frase própria) só é criado com a confirmação explícita de que o
cliente conferiu o texto ("Conferi o texto e está como eu quero"). Sem ela, a API recusa com
`ERR_VALIDACAO` no campo da confirmação. Pedido sem texto personalizado não pede a confirmação.
Pago, todo pedido vai direto para a fila; a correção continua possível até a impressão (RN-075).

## Pagamento

**RN-080** — Formas: **Pix e cartão de crédito**, pelo **Mercado Pago** (Checkout Transparente,
API de Orders). Não há boleto. O pagamento acontece todo na loja: o Pix mostra o QR e o copia e
cola na página do pedido, e o cartão é digitado no formulário do gateway dentro da página (RN-084).
A forma de pagamento é escolhida no checkout e **não muda depois de criado o pedido**: o total
depende dela (RN-086). Quem quiser outra forma faz um pedido novo.

**RN-081** — **Só o gateway confirma o pagamento**: pelo aviso (webhook) com a assinatura
conferida ou pela consulta que o próprio servidor faz ao gateway. A volta do cliente para a loja
não confirma nada, e nada que venha do navegador muda o pedido para `PAGO`. O aviso só avisa: a
situação é sempre lida no gateway antes de mudar o pedido, e o mesmo aviso recebido duas vezes é
processado uma vez. **Rede de segurança:** como o aviso pode se perder (servidor fora do ar, falha
de rede), o worker consulta a cada minuto as cobranças pendentes ou aprovadas sem confirmação há
mais de 2 minutos, e consulta de novo antes de cancelar um pedido vencido (RN-082): pago, ele não é
cancelado. Aprovado o pagamento, o uso do cupom é confirmado (RN-069) e o pedido vai para a fila
(RN-165).

**RN-082** — **Pedido não pago expira.** O Pix vale **15 minutos**. O pedido no cartão fica aberto
**1 hora** sem pagamento aprovado; nesse tempo, cartão recusado pode ser tentado de novo, com o
mesmo ou outro cartão. Vencido o prazo, o pedido vira `CANCELADO` e a reserva do cupom é liberada
(RN-069).

**RN-083** — **Estorno sempre pelo gateway**, total ou parcial, pelo admin ou pelo cancelamento do
cliente (RN-087), com motivo, registro no pedido, auditoria (RN-140) e e-mail ao cliente. No Pix,
o valor volta para a conta que pagou; no cartão, para a fatura. A **soma dos estornos nunca passa
do valor pago**. No estorno parcial, a tela sugere o valor pago por item (preço menos a parte do
cupom e do desconto do Pix, pelo arredondamento da RN-067); o admin pode estornar menos, nunca
mais. Estorno recusado pelo gateway fica como falho, e o admin o resolve por fora e registra como
estorno manual, com o comprovante. O estorno não muda o status do pedido, a não ser no
cancelamento (RN-077).

**RN-084** — Nenhum dado de cartão passa pelo servidor da loja: o cartão é tokenizado no
navegador pelo componente do gateway. Número, validade e CVV são digitados nos campos do Mercado
Pago (Secure Fields, em iframe), dentro do formulário montado pela loja; o nome e o documento do
titular são campos da loja, que vão só para o Mercado Pago gerar o token. A bandeira, o ícone dela
e as parcelas com os juros vêm do Mercado Pago pelos primeiros dígitos do cartão (23/11/2026).

**RN-085** — **Parcelas no cartão**, contadas sobre o total do pedido:

| Total | Sem juros (a loja paga) | Com juros (o cliente paga) |
|---|---|---|
| Abaixo de R$ 100,00 | 1x | 2x a 5x |
| De R$ 100,00 a R$ 149,99 | 1x e 2x | 3x a 5x |
| A partir de R$ 150,00 | 1x a 3x | 4x e 5x |

O sem juros é a parcela mínima de R$ 50,00, até 3x. **O máximo é 5x.** Os juros do cliente são os
do gateway, mostrados pelo formulário antes de pagar. Parcela acima do máximo é recusada pelo
servidor. Os limites do sem juros são configurados também na conta do gateway, que é quem os
aplica no pagamento; a loja os repete para anunciar ("até 3x sem juros") e confere a cobrança.

**RN-086** — **Desconto do Pix: 3%** sobre os itens, já com o desconto do cupom, nunca sobre o
frete nem sobre o embrulho, com arredondamento por item para baixo, em centavos (RN-067). Acumula
com o cupom. O **preço no Pix** vem da API e aparece em destaque na página do produto, no carrinho e
no checkout.

**RN-087** — **Cancelamento pelo cliente**, na página do pedido, com confirmação:

- `AGUARDANDO_PAGAMENTO`: cancela, sem estorno.
- `PAGO` e `NA_FILA`: cancela com **estorno total automático** pelo gateway.
- A partir de `IMPRIMINDO`, não há botão: o cliente abre um chamado (RN-100), e o admin decide o
  estorno.

O pedido é travado na transação, para que o cancelamento e o início da impressão pelo admin nunca
passem os dois.

**RN-088** — **O que o estorno devolve:**

- **Cupom:** o uso volta só quando o pedido é **cancelado** (RN-069). Estorno sem cancelamento
  (peça danificada, atraso) mantém o cupom usado.
- **Frete:** volta inteiro quando o pedido é cancelado antes da postagem. Depois de postado, o
  estorno cobre os itens, e o frete só volta se o admin o incluir (extravio, por exemplo).

**RN-089** — **Contestação (chargeback)** avisada pelo gateway é registrada no pedido, uma vez
por contestação, e aparece em destaque no detalhe do pedido no admin, com a data e o identificador
dela no gateway. O tratamento (prova de entrega, resposta ao gateway) fica para depois (PT-068).

## Produção e fila

**RN-090** — Pedido pago entra em `NA_FILA`, e **cada item** é agrupado em **lotes** por cores,
acabamento e material (uma placa de impressão por lote: PLA e PETG não saem juntos). Um pedido com
itens de cores, acabamentos ou materiais diferentes tem itens em lotes diferentes, e só fica pronto
quando todos estiverem impressos; o detalhe do pedido no admin mostra quantos faltam (PN-013). O kit
entra como um item só, nas cores do kit. Um item com quantidade 3 conta 3 peças. O lote é derivado
na hora da consulta, a partir dos itens ainda não impressos dos pedidos `NA_FILA` e `IMPRIMINDO`, e
os lotes saem na ordem do pagamento mais antigo.

**RN-091** — Prazo exibido = dias de produção + prazo do frete. O **prazo atual** da fila é o
prazo base mais as peças na fila divididas pela capacidade por dia, arredondado para cima. Peças na
fila são as dos itens ainda não impressos de pedidos `PAGO`, `NA_FILA` e `IMPRIMINDO`. O **prazo
base** (em dias úteis) e a **capacidade** (peças por dia) são editáveis na configuração da loja;
começam em 3 dias e 6 peças, provisórios até os números reais (PN-002). O prazo base é o "[N] dias
úteis" da home.

**RN-092** — A fila pública ("Na fila agora") mostra só tipo de peça, cores e cidade, nunca
nome, e-mail ou endereço (PN-052). Ela lista os itens dos pedidos `IMPRIMINDO` e traz as peças na
fila e o prazo atual (RN-091); o servidor a guarda por 60 segundos, porque a home inteira a lê.

**RN-093** — O arquivo de impressão é gerado de forma assíncrona e fica disponível só para o
admin.

**RN-094** — O código de rastreio é gravado em `AGUARDANDO_POSTAGEM`, quando a etiqueta é gerada
(RN-162), e é obrigatório dali em diante. O cliente recebe o e-mail com o rastreio quando o
pedido muda para `ENVIADO`, isto é, quando a caixa é postada (RN-163): antes disso o código
ainda não mostra andamento.

**RN-162** — **A etiqueta de envio é gerada depois da impressão**, pelo admin, num botão do pedido
em `IMPRIMINDO`. Gerar compra a etiqueta no Melhor Envio, com o saldo pré-pago da conta (RN-178), no
serviço que o cliente escolheu (RN-160), com o remetente da configuração (RN-176) e a caixa e o
peso que o admin informa (RN-177), grava o código de rastreio e o custo real da etiqueta e leva o
pedido a `AGUARDANDO_POSTAGEM`. A compra tem passos no Melhor Envio (carrinho, pagamento,
geração); se um deles falhar, gerar de novo continua do passo em que parou, sem comprar outra
etiqueta. Antes da impressão o pedido ainda pode ser cancelado (RN-077), e etiqueta
comprada para pedido cancelado é custo perdido. Pedido de retirada não tem etiqueta: o admin o
leva de `IMPRIMINDO` a `AGUARDANDO_RETIRADA`. A diferença entre o frete cotado na compra e o
preço da etiqueta, dias depois, fica com a loja.

**RN-163** — **O andamento da entrega vem do Melhor Envio**, sem integração com cada
transportadora. Uma rotina do worker consulta, de 3 em 3 horas, os pedidos em
`AGUARDANDO_POSTAGEM` e `ENVIADO`. A consulta devolve a situação e as datas (geração, postagem,
entrega), sem as movimentações: cada data nova vira um evento de rastreio do pedido, que o
cliente vê na tela do pedido, junto do link para a página de rastreio do Melhor Envio, que tem o
caminho completo. O status anda sozinho: postado leva a `ENVIADO` (com o e-mail de RN-094),
entregue leva a `ENTREGUE`. O webhook do Melhor Envio exige um aplicativo OAuth e fica para
depois (PT-064).

**RN-164** — Ao entrar em `AGUARDANDO_RETIRADA`, o cliente recebe e-mail avisando que a peça
está pronta para retirada em Uberlândia/MG (RN-161), com o combinado do local pelo WhatsApp.

**RN-176** — **O remetente da etiqueta vem da configuração da loja**, editada no admin: nome,
CPF, telefone, e-mail e endereço completo de onde os pacotes saem. O CEP desse endereço é também
a origem da cotação do frete (RN-160), para o frete cobrado e a etiqueta saírem do mesmo lugar.
Sem o remetente completo, a etiqueta não é gerada e a cotação usa o CEP provisório até a
configuração ser salva. A loja começa como **pessoa física**: a etiqueta vai com declaração de
conteúdo (os itens, as quantidades e os valores do pedido), sem nota fiscal. A passagem para CNPJ
está em `[DEFINIR · PN-088]`.

**RN-177** — **A caixa e o peso da etiqueta são escolhidos pelo admin.** O admin cadastra as
**embalagens** que usa (nome, medidas internas e peso da caixa vazia). Ao gerar a etiqueta, ele
escolhe a embalagem e informa o peso do conteúdo, já contando plástico bolha e brindes; a tela
mostra, como referência, a soma dos pesos cadastrados dos itens. O peso da etiqueta é o peso
informado mais o da caixa vazia. A etiqueta guarda cópia da caixa e do peso usados (RN-075).

**RN-178** — **Sem saldo no Melhor Envio, a etiqueta não é comprada.** O pedido continua em
`IMPRIMINDO`, e a tela avisa para incluir saldo no painel do Melhor Envio e gerar de novo. A loja
não paga etiqueta por outro meio.

**RN-179** — **O andamento da impressão é por item.** O admin marca cada item como impresso na
fila de impressão. A primeira peça impressa leva o pedido de `NA_FILA` a `IMPRIMINDO`, com
histórico; a mudança manual de `NA_FILA` para `IMPRIMINDO` não existe. "Gerar etiqueta" (RN-162) e
"Pronto para retirada" (RN-164) só ficam disponíveis com todos os itens impressos. Enquanto o
pedido estiver em `IMPRIMINDO` e sem etiqueta, um item pode ser desmarcado; desmarcar todos não
volta o pedido para `NA_FILA`, porque a impressão já começou (RN-077).

## Suporte

**RN-100** — Chamado tem categoria (pagamento duplicado, não recebi, danificado, não
corresponde às fotos, produto errado, texto personalizado errado, atraso, outro), mensagem
de 10 a 2.000 caracteres, pedido opcional (do próprio cliente) e até **5 fotos** de até 5 MB
(JPEG, PNG ou WebP, conferidos pelo conteúdo, não pela extensão).

**RN-101** — "Prefiro WhatsApp" exige um número válido.

**RN-102** — O admin responde pelo site (o cliente lê na conta e recebe e-mail) ou registra
contato feito por WhatsApp, ligação ou e-mail. Status: `ABERTO`, `EM_ANALISE`,
`RESPONDIDO`, `RESOLVIDO`.

**RN-103** — Fotos do chamado são privadas: acesso só pelo dono do chamado e pelo admin, por
link temporário.

## Financeiro e estoque

**RN-110** — O financeiro é **estimativa**, não contabilidade. Faturamento soma pedidos
pagos no período, por data de pagamento, em `America/Sao_Paulo`.

**RN-111** — Lucro estimado = receita − custo de material − energia − máquina − mão de obra
− embalagem − taxas − impostos, com os parâmetros da configuração de custos.

**RN-112** — Estoque por cor e material = compras − consumo estimado (peças vendidas ×
gramas da opção × (1 + perda)), recomeçando da última pesagem.

**RN-113** — Status da cor: `OK`, `EM_BREVE` (abaixo dos dias de estoque configurados) e
`COMPRAR` (abaixo do mínimo). "Dá para ~N peças" usa a média de gramas por peça.

## Comunidade: lista de espera, newsletter, changelog

**RN-120** — "Me avise quando sair" só para produto `EM_BREVE` (RN-032). Um registro por
e-mail e produto; repetir não duplica.

**RN-121** — Quando o produto passa a `DISPONIVEL`, quem está na lista recebe um e-mail uma
vez. `[DEFINIR · PN-053]` se é automático ou disparado pelo admin.

**RN-122** — Newsletter exige **consentimento explícito**, guardado com data, IP e o texto
aceito. Todo e-mail tem link de descadastro, que funciona sem login.

**RN-123** — O cupom de boas-vindas da newsletter é um cupom comum (RN-060), configurado no
cadastro de cupons.

**RN-124** — Changelog é cadastrado pelo admin e só aparece quando publicado.

## Pedidos para empresas

**RN-130** — Pedido de orçamento exige empresa, contato, e-mail, telefone, tipo, quantidade
(≥ 1) e mensagem de pelo menos 10 caracteres. CNPJ, quando informado, é validado.

**RN-131** — Status: `NOVO`, `EM_CONTATO`, `PROPOSTA_ENVIADA`, `FECHADO`, `PERDIDO`. O
dono recebe e-mail a cada pedido novo.

**RN-132** — Anexo (logo, referência) segue as regras de arquivo de RN-100.

## Auditoria

**RN-140** — Toda escrita feita no admin (produto, cupom, preço, status de pedido, cores,
estorno, configuração) gera um evento de auditoria **na mesma transação**.

**RN-141** — O evento guarda quem, quando, o quê, a origem (`ADMIN`, `CLIENTE`, `SISTEMA`,
`WEBHOOK`) e só os campos que mudaram, com valor anterior e novo.

**RN-142** — A trilha é só de inclusão: o usuário do banco da aplicação não tem permissão de
alterar nem apagar eventos.

**RN-143** — Nunca entra na trilha: senha, hash, token, código, dados de cartão.

## Transversais

**RN-150** — **Toda validação e toda proteção existem no back-end.** O front valida para
responder rápido, nunca para decidir. Preço, desconto, estoque, permissão e status são
sempre do servidor.

**RN-151** — Dinheiro em **centavos inteiros**. Percentual em decimal com até 4 casas.

**RN-152** — Datas de calendário em `America/Sao_Paulo`; momentos em UTC.

**RN-153** — Exclusão é lógica (`excluido_em`) em tudo que participa de pedido ou
histórico. O que foi excluído não aparece na API.

**RN-154** — Limite de requisições por IP em todas as rotas, mais baixo nas rotas públicas
de autenticação, cupom e formulários. O Cloudflare faz uma primeira contagem por IP na borda
(`docs/infra/cloudflare.md` §6), mas não substitui o limite do back-end, que é o único que
conhece e-mail, conta e cupom.

**RN-155** — LGPD: o cliente pode pedir a exportação e a exclusão dos próprios dados.
Pedidos são mantidos pelo prazo legal fiscal, com os dados pessoais anonimizados.
`[DEFINIR · PN-070]` (etapa de obrigatoriedades).

**RN-156** — E-mail transacional (código, confirmação de pedido, envio, resposta de chamado,
aviso de disponibilidade) é **enfileirado na mesma transação** da operação que o origina e
enviado depois pelo worker. Falha no envio **não desfaz** a operação: o pedido existe mesmo
que o e-mail de confirmação atrase. O worker tenta até **5 vezes**, com espera crescente, e o
que esgotar as tentativas fica visível para o admin.

**RN-157** — E-mail nunca leva senha nem dado de cartão. Código e link de acesso têm
validade (RN-005, RN-078), e o e-mail diz qual.

**RN-158** — Formulários públicos que robôs costumam abusar (cadastro, reenvio de código,
login, pedir código, newsletter, "me avise" e pedido de orçamento) exigem o token do
**Turnstile**, validado pelo **back-end** na API do Cloudflare antes de qualquer outra regra:
sucesso, domínio e ação conferidos, token de uso único. Sem token válido, a requisição é
recusada. O checkout não leva Turnstile. Detalhe em `docs/infra/cloudflare.md` §8.

## Banners da home

**RN-170** — A home abre com um **carrossel de banners** cadastrados no admin, inclusive o
primeiro ("Seu quarto, versão 2.0."). Um banner aparece só quando está **ativo** e **dentro do
período** (`valido_de` a `valido_ate`, dias inteiros em `America/Sao_Paulo`, RN-152), na ordem
definida pelo admin. No máximo **6 banners ativos** ao mesmo tempo: o sétimo é recusado
(`ERR_LIMITE_DE_BANNERS`). Decidido em 21/11/2026.

**RN-171** — O botão do banner só leva a **página da própria loja**: catálogo, categoria,
produto, kits, kit ou montador. Não existe link externo: um banner não pode virar porta para
golpe nem levar o cliente para fora. O destino é conferido ao salvar, e o banner cujo destino
saiu da vitrine (produto inativo ou oculto, kit fora de venda, categoria apagada) **deixa de
aparecer** sozinho, sem esperar o admin.

**RN-172** — O banner pode mostrar a **prévia de um produto** da vitrine, com linhas próprias
opcionais e uma legenda. O preço exibido é o "a partir de" calculado pelo servidor (RN-054),
nunca digitado no banner. Produto que sai da vitrine tira o banner do ar (RN-171).
O banner também pode ter uma **imagem de fundo** (fundo `IMAGEM`), sozinha ou com o produto por
cima. A imagem é **JPEG, PNG ou WebP**, com até **2 MB** e no mínimo **1600×600 px**, conferidos
pelo servidor no conteúdo do arquivo (não pelo nome nem pelo tipo declarado). SVG não é aceito:
pode levar script. A imagem é decorativa: o título e o texto do banner dizem tudo, e um véu sobre
ela garante o contraste do texto. Ela só é entregue em público enquanto o banner está no ar; fora
disso, só o admin a vê. Decidido em 21/11/2026.

**RN-173** — O banner pode anunciar um **cupom por código**. O código e o desconto mostrados
vêm do cadastro do cupom, nunca de texto digitado no banner, e o banner sai do ar quando o cupom
deixa de valer (inativo, fora da validade ou excluído). Cupom automático não entra em banner: não
há código para o cliente digitar.

**RN-174** — O carrossel passa sozinho a cada **6 segundos**. Para enquanto o ponteiro ou o foco
estão nele, retomando de onde parou, e não passa sozinho quando o sistema do visitante pede menos
movimento. Os controles ficam dentro do banner: setas nas laterais e um tracinho por slide no centro
de baixo, que enche no tempo do slide. Na web não há botão de pausa; o jeito
de parar no celular, sem ponteiro, fica para o desenho mobile (PT-040). Decidido em 21/11/2026.

**RN-175** — Sem nenhum banner no ar, a home mostra uma faixa simples com o nome da loja e o
botão "Ver catálogo": a página nunca abre vazia.

