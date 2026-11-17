# Checklist — módulo 2: dados do cliente

Para conferir depois de `docker compose up -d`, em `http://localhost:5173`, logado com uma conta
criada pela loja. Regras: RN-016, RN-020 a RN-023, RN-025.

> **Pré-requisitos:** uma conta ativa (seção 1 de [`modulo-01-acesso.md`](./modulo-01-acesso.md))
> e **internet**, para a consulta de CEP chegar ao ViaCEP.

---

## 1. Meus dados (`/conta/dados`)

- [ ] Conta nova abre com nome e e-mail preenchidos, sem CPF e com "Nenhum telefone ainda".
- [ ] Trocar o nome e salvar → "Dados salvos.", e o header passa a mostrar o primeiro nome novo.
- [ ] Nome sem sobrenome → erro **no campo do nome**.
- [ ] CPF válido (`529.982.247-25`) salva; depois do F5 continua lá, com a máscara.
- [ ] CPF com dígito errado (`529.982.247-24`) ou repetido (`111.111.111-11`) → erro **no campo
      do CPF**.
- [ ] Apagar o CPF e salvar → fica vazio depois do F5.
- [ ] Numa segunda conta, salvar o mesmo CPF da primeira → "Este CPF já está em outra conta.
      Fale com o suporte." **no campo do CPF**, e nada do formulário é gravado (RN-020). Apagar o
      CPF na primeira conta libera o número para a segunda.

## 2. Telefones

- [ ] Adicionar um celular (`(34) 99123-4567`) e um fixo (`(34) 3211-0000`) e salvar: os dois
      aparecem depois do F5.
- [ ] O primeiro telefone adicionado nasce como principal.
- [ ] Celular sem o 9 (`(34) 8912-34567`) ou fixo começando com 6 → erro **no campo daquele
      telefone**, e não nos outros.
- [ ] Marcar outro como principal desmarca o anterior; depois de salvar, só um é principal.
- [ ] Remover o principal e salvar → o primeiro que sobrou vira principal.
- [ ] Com 5 telefones, o botão "Adicionar telefone" some e aparece "Você pode guardar até 5
      telefones."

## 3. Endereços (`/conta/enderecos`)

- [ ] "Adicionar endereço" abre um endereço com "Quem recebe" já com o seu nome.
- [ ] Digitar um CEP de rua (`01001-000`) → rua, bairro, cidade e UF se preenchem sozinhos.
- [ ] Preencher o número **antes** do CEP: a consulta não apaga o número nem o complemento.
- [ ] CEP único de cidade (ex.: `38990-000`) → preenche só cidade e UF.
- [ ] CEP que não existe (`99999-999`) → aviso "Não achamos este CEP. Preencha o endereço à mão.",
      e **dá para salvar** preenchendo à mão.
- [ ] Parar o acesso à internet e digitar um CEP ainda não consultado → "Não deu para buscar o
      endereço agora. Preencha à mão.", e dá para salvar.
- [ ] Salvar sem rua, sem bairro ou sem UF → erro no campo que falta.
- [ ] Dois endereços: marcar o segundo como principal e salvar → depois do F5, só ele é o
      principal.
- [ ] Com 5 endereços, o botão "Adicionar endereço" some.

## 4. O perfil no resto da loja

- [ ] Pôr um produto no carrinho e ir ao checkout, logado: nome, e-mail, CPF, telefone (o de
      WhatsApp principal) e o CEP do endereço principal vêm preenchidos.
- [ ] Trocar o endereço principal em "Endereços" e voltar ao checkout: vem o CEP novo.
- [ ] No carrinho, calcular o frete com `38400-000` mostra "Entrega em Centro · Uberlândia/MG"
      embaixo do campo; editar o CEP tira a linha. No checkout, a linha aparece junto das opções
      de frete. CEP que não existe não mostra a linha.
- [ ] Em "Suporte → Pedir ajuda", marcar "Prefiro ser respondido pelo WhatsApp": aparece o seu
      número de WhatsApp.
- [ ] Salvar em "Meus dados" **não apaga** os endereços, e salvar em "Endereços" não apaga os
      telefones.

## 5. Cada um vê só o que é seu (RN-016)

- [ ] Em outra janela (anônima), entrar com uma segunda conta: ela não mostra telefone nem
      endereço da primeira.
- [ ] `GET /api/v1/sessao` por `curl`, sem `Authorization`: 401 `ERR_NAO_AUTENTICADO`.

---

## Verificado automaticamente (não precisa conferir à mão)

- `go test ./...` com Postgres real: CPF pelo dígito verificador; formato do telefone e do CEP;
  as 27 UFs iguais no código e no banco; listas substituídas com exclusão lógica; principal
  corrigido pelo servidor; teto de 5; **dois clientes**, em que um manda o id do telefone e do
  endereço do outro e recebe 404 sem nada ser gravado; consulta de CEP (achado, não achado,
  serviço fora do ar, cache de 24 horas, limite próprio); endereço salvo com o serviço de CEP
  fora do ar.
- `npm run test`: telas contra um simulador da API v1 (máscaras, erro no campo com caminho
  completo, teto de 5, preenchimento pelo CEP, CEP não achado e serviço fora do ar, checkout
  preenchido pelo perfil), axe-core nas rotas.
- Conferido por `curl` em 17/11/2026, pelo proxy do front: consulta real ao ViaCEP, perfil novo,
  gravação e leitura, validação com caminho completo, CPF inválido e acesso sem token.
