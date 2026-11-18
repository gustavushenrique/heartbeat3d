# Checklist — módulo 4: admin de personalização

Para conferir depois de `docker compose up -d`, em `http://localhost:5173`, logado como admin.
Regras: RN-038, RN-040 a RN-049, RN-140, RN-141.

> **Pré-requisitos:** uma conta de admin (`cd api && make admin email=<seu e-mail>`). Deixe duas
> abas abertas: `/admin/personalizacao` numa e a loja (`/monte-sua-placa` ou um produto) na
> outra. Na aba da loja, **recarregue a página** para ver a mudança: a API revalida sempre, mas
> uma aba já aberta guarda o que leu por até um minuto.
>
> **Para desfazer tudo no fim:** `docker compose down -v && docker compose up -d` recria o banco
> com o seed (apaga também contas e dados do cliente), ou desfaça cada mudança pela própria tela.

---

## 1. Cores

- [ ] A aba Cores lista as cinco cores do seed com "Disponível" ou "Indisponível"; a vermelha
      vem indisponível.
- [ ] O card do Preto diz "Em uso nas paletas Dark Mode, Light Mode, Build Passing.".
- [ ] Desmarcar "Disponível na loja" no Preto mostra "Ao salvar, isto some da loja." antes de
      salvar. Salvar → aviso "Salvo: Preto." e o selo "Indisponível".
- [ ] Na loja (recarregada): o Preto some das cores do montador, e a Dark Mode some das páginas de
      produto (RN-038, RN-040). Voltar o Preto para disponível desfaz.
- [ ] Trocar o hex do Verde (ex.: `#00aa55`) e salvar: na loja, a prévia e as bolinhas de cor
      mudam de tom sem deploy.
- [ ] "Excluir" no Preto abre o diálogo "Não dá para excluir Preto", com onde ele é usado e sem
      botão de excluir. "Marcar como indisponível" salva na hora: aviso "Indisponível: Preto." e o
      selo no card (RN-041). Volte o Preto para disponível.
- [ ] "Adicionar cor" com tudo vazio e o hex `azul`: os erros aparecem todos de uma vez, no
      nome, no hex e nos materiais.
- [ ] Cor nova com o nome "Préto": "Já existe um item com esse nome" no campo do nome (RN-048).
- [ ] Cor nova "Azul-claro", `#4a90d9`, PLA: aparece na lista. "Excluir" abre "Excluir
      Azul-claro?" com "Cancelar" e "Excluir"; Esc ou Cancelar fecham sem excluir, e Excluir tira o
      card.

## 2. Formatos e acabamentos

- [ ] Formatos: o card mostra a prévia com a proporção e o texto "24×12" em cm.
- [ ] Marcar o Círculo como indisponível e salvar: some do montador da loja. Voltar desfaz.
- [ ] "Excluir" no Retangular: o diálogo diz que ele está em uso "como padrão do montador".
- [ ] Largura `0,5` cm: "De 1 a 30 cm" no campo.
- [ ] Acabamentos: o card do Texturizado mostra a textura na prévia; tentar excluir a
      Texturizada diz que está em uso (é o padrão do montador).
- [ ] Mudar o acréscimo da fibra de carbono para R$ 12,00: o montador da loja soma R$ 12,00.

## 3. Paletas

- [ ] A aba Paletas lista Dark Mode, Deep Blue, Light Mode e Build Passing, cada uma com a prévia
      nas suas cores e onde é usada (produtos e kits).
- [ ] "Excluir" na Dark Mode: o diálogo diz que ela está em uso em produtos e kits, só com
      "Entendi" (paleta não tem "indisponível"; RN-049).
- [ ] Paleta nova com base e texto Preto: "O texto precisa ser de outra cor que a base" (RN-042).
- [ ] Paleta nova "Sunset" (base Preto, texto Branco, borda e 1ª linha Verde): aparece na lista.
      `curl -s localhost:5173/api/v1/paletas` traz a `sunset` com `disponivel_em` `pla` e `petg`.
- [ ] Excluir a Sunset (sem uso) funciona.

## 4. Montador

- [ ] A aba Montador abre com R$ 79,90, 5 dias, frase própria de 2 linhas e 20 caracteres, e os
      padrões: Retangular, Texturizada, PLA, azul-marinho, branco, verde, "Home sweet / localhost".
- [ ] Trocar a cor do texto para azul-marinho (igual à base) e salvar: o erro aparece no campo,
      e nada é salvo.
- [ ] "Adicionar frase", grupo `humor`, linhas `Deploy na sexta` e `nunca mais`, salvar: aviso
      "Montador salvo.". Na loja, a frase aparece no montador.
- [ ] Mudar o preço base para R$ 89,90: o montador da loja mostra o preço novo.
- [ ] Remover a frase padrão da lista e salvar: erro em "Frase" ("Escolha uma das frases da
      lista").
- [ ] Desfazer as mudanças pela tela (ou com o `down -v`).

## 5. Auditoria e acesso

- [ ] Com o banco como dono (`docker compose exec postgres psql -U hb3d -d hb3d`):
      `SELECT entidade, acao, alteracoes FROM evento_auditoria ORDER BY criado_em DESC LIMIT 5;`
      mostra as escritas feitas acima, cada uma só com os campos que mudaram (RN-141).
- [ ] Salvar um card sem mudar nada (o botão fica desabilitado) não grava evento.
- [ ] Logado como cliente, `/admin/personalizacao` não abre (RN-014).
- [ ] `curl -i localhost:5173/api/v1/admin/cores` sem login: 401 `ERR_NAO_AUTENTICADO`.

## 6. Cache

- [ ] `curl -i localhost:5173/api/v1/cores` traz `ETag` e `Cache-Control: public, no-cache`.
      Repetir com `-H 'If-None-Match: <o ETag>'` responde 304.

---

## Verificado automaticamente (não precisa conferir à mão)

- `go test ./...` com Postgres real: CRUD de cores, formatos, acabamentos e paletas pela cadeia
  inteira; slug tirado do nome e recusado quando repete (RN-048); todos os campos errados de uma
  vez; item em uso recusado com a mensagem certa (RN-041, RN-049); exclusão lógica que tira o
  item da vitrine; montador com padrões conferidos (RN-043), frase nova com slug próprio e frase
  removida; auditoria só com o que mudou e nenhum evento quando nada muda; cliente e visitante
  recusados (RN-014); `DELETE` liberado ao `hb3d_app` só nas tabelas de ligação.
- `npm run test`: o simulador do admin altera o mesmo cadastro que o do catálogo lê; os testes
  salvam no admin e conferem no montador da loja (cor e formato que somem, frase nova que
  aparece), os erros por campo, o 409 de item em uso e o de nome repetido; axe-core nas rotas.
- Conferido por `curl` em 17/11/2026, direto na API: lista com `uso`, 401 sem login, 409
  `ERR_EM_USO` e `ERR_SLUG_EM_USO`, 422 com os três campos, paleta criada e oferecida na
  vitrine, ETag com 304, montador inválido (dois campos) e frase nova; dados de teste desfeitos e
  eventos de auditoria gravados.
