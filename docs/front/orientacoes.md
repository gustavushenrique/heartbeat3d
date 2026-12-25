# Orientações do front-end

> Regras de interface e de código do `app/`. Como rodar: [`../../app/README.md`](../../app/README.md).
> Stack e versões: [`../base/stack.md`](../base/stack.md#front-end). Troca do mock pela API
> real: [`integracao-com-a-api.md`](./integracao-com-a-api.md).

## Papel do front

**O front cadastra, mostra e avisa. Quem decide é o servidor** (RN-150). Preço, desconto,
cupom, estoque, permissão, status e prazo vêm da API. O front pode validar antes do envio
para responder rápido (senha, CPF, frase do montador), mas toda regra que ele aplica
também existe no back-end, com o mesmo número de RN, e a resposta do servidor sempre
prevalece.

## Design system

- `src/styles/tokens.css` é cópia de `design-system/tokens.css`. **Nunca hex no
  componente**, sempre `var(--token)`. Exceções: texto branco sobre `--marinho-fill` e as
  cores de filamento, que já são tokens `--fil-*` vindos da API.
- `design-system/components/bundle.js` é protótipo de referência: cada componente foi
  reescrito em TSX com CSS Module em `src/components/ds/`. Não importar o bundle.
- Verde (`--verde`) só para ação principal, links e status "Enviado". Seleção = borda
  `--ink` 2px + fundo `--surface-sunken`.
- Tema claro e escuro por `data-theme` no `<html>`; o padrão segue o sistema, a escolha fica
  no `localStorage` com `try/catch`, e há um botão no header.
- `MarbleBackground` só no layout da loja, nunca no admin.
- CSS Modules com `localsConvention: 'camelCaseOnly'`: classe em camelCase (`a-xs` quebra).

## Layout

Desktop primeiro (contêiner de 1200px), sem quebrar em tela estreita: `flex-wrap` e grid
`repeat(auto-fill, minmax(264px, 1fr))`. O mobile de verdade é etapa própria
(PT-040 em [`../pendencias/tecnicas.md`](../pendencias/tecnicas.md)).

## Acessibilidade

- `<button>` e `<a>` de verdade, `<label>` em todo campo, anel de foco visível (2px).
- Contraste de 4,5:1 no texto e 3:1 em borda de controle, nos dois temas
  (`npm run a11y:contraste`).
- Status nunca só por cor: sempre ícone e texto.
- `prefers-reduced-motion` respeitado em toda animação.
- **Avisos** só por `notify` (`src/components/Toast/`), com o código HTTP que o caso representa:
  salvar 200, criar 201, entrar em fila 202, erro da API pelo status dela
  (`notifyFromProblem`). Erro de formulário aparece no campo, e o aviso só resume. Regras e
  exemplos no [`README` do front](../../app/README.md#notificações).
- `npm run test` roda o axe-core em todas as rotas; rota nova entra em
  `src/test/a11y.test.tsx`.

## Conteúdo

- Português do Brasil. Humor técnico em títulos e estados vazios; botões e erros claros.
- **Mensagem de erro da API é exibida como veio** (`message` do envelope): ela já é escrita
  para pessoa. O front só cria texto próprio para erro de rede.
- Nomes em exemplos e mocks: Ana, Lucas, Marina, Rafael, Carla, Bruno. **Nunca "Pedro".**
- Nada de logo oficial de tecnologia nem personagem protegido. Tecnologia aparece só como
  texto. **Exceção (23/11/2026):** o ícone da bandeira do cartão (Visa, Mastercard…) que o
  Mercado Pago devolve aparece dentro do formulário do cartão, como em qualquer checkout. Só lá, e
  só a imagem servida pelo gateway: a loja não guarda nem desenha logo de bandeira.
- O nome da marca vive só em `src/config/brand.ts`.
- Regra de negócio ainda não decidida aparece como `[DEFINIR]` na tela e
  `TODO(decisão): …` no código, com a pendência registrada em
  [`../pendencias/negocio.md`](../pendencias/negocio.md). Não inventar regra.

## Dados

- Toda chamada passa por `src/api/` (funções tipadas). Componente não chama `fetch`.
- Estado de servidor no TanStack Query. Carrinho no Zustand persistido (`pn-cart`).
- **Sessão em memória** a partir do módulo 1: o `access_token` não vai para o
  `localStorage` (hoje vai, no mock). O refresh é cookie `HttpOnly` que o JavaScript não lê.
- Dinheiro em centavos, formatado com `Intl.NumberFormat('pt-BR', { style: 'currency',
  currency: 'BRL' })` em `src/lib/format.ts`.
- Datas: `AAAA-MM-DD` é quebrada à mão, nunca `new Date("2026-11-15")`, que o JavaScript lê
  como UTC e mostra o dia anterior no Brasil.

## Telas que ainda não existem

Entram com o módulo do back-end que precisa delas, desenhadas no padrão das existentes:

| Tela | Módulo |
|---|---|
| Código de verificação do cadastro (reaproveita `/conta/codigo`) | 1 |
| Lista de requisitos da senha marcando ✓ ao digitar | 1 |
| `/admin/produtos` (lista) e `/admin/produtos/:id` (edição) | 5 |
| `/admin/kits`, `/admin/profissoes` | 5 |
| Campo de cupom no carrinho e no checkout, destaque do cupom no produto | 7 |
| `/admin/cupons` | 7 |
| Pagamento de verdade: QR do Pix, cartão tokenizado | 8 |
| `/admin/changelog` | 12 |
