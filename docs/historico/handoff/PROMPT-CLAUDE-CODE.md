# Prompt para o Claude Code

Cole o texto abaixo no Claude Code, rodando na pasta onde você extraiu este pacote.

---

Você vai criar o front-end de um e-commerce de plaquinhas nerd impressas em 3D. Por enquanto é só o front, com dados mockados; a API em .NET vem depois.

**Antes de escrever código, leia nesta ordem:**
1. `CLAUDE.md`: stack, convenções e regras. Copie para a raiz do projeto novo.
2. `docs/02-decisoes.md`: o que já foi decidido e o que está pendente.
3. `docs/03-contrato-api.md`: tipos e endpoints. Os mocks devem seguir esse contrato à risca.
4. `design-system/README.md`, `design-system/tokens.json`, `design-system/tokens.css` e o `README.md` de cada componente em `design-system/components/*/`.
5. As telas em `telas-referencia/*.dc.html`. São HTML com marcação de um editor de design: use como **referência visual e de comportamento** (layout, textos, estados, interações), não como código para copiar. O `canvas.json` mostra a ordem do fluxo.

Depois me apresente um plano curto, com a estrutura de pastas e a ordem das fases, e **espere meu ok** antes de começar.

**Escopo**, em fases. Ao fim de cada fase, rode `npm run build`, `npm run lint` e `npm run test`, mostre um resumo e pare para eu revisar:

**Fase 1 · Base**
- Projeto Vite + React + TS (strict) em `./loja-front`, com as dependências de `CLAUDE.md`.
- `src/styles/tokens.css` (cópia do design system), CSS global e as fontes Space Grotesk e JetBrains Mono.
- Tema claro/escuro: `data-theme` no `<html>`, padrão do sistema, toggle no header, preferência salva.
- `src/config/brand.ts` com o nome provisório "Placas Nerd".
- Tipos do contrato em `src/api/types.ts`. Cliente HTTP mínimo em `src/api/client.ts`, com tratamento de `problem+json`.
- MSW configurado e ligado por `VITE_USE_MOCKS`. Dados vêm de `mocks/produtos.json` e `mocks/pedidos.json` (valores fictícios).

**Fase 2 · Componentes do design system em TSX + CSS Modules**
`Button`, `Badge` (com ícones de status), `PlatePreview`, `PalettePicker`, `ProductCard` (com hover de elevação e reduced-motion), `PersonalizeField` (contador, erro e limite por tamanho), `CartSummary` (CTA aceita link ou botão), `OrdersTable`, `MarbleBackground`. A lista de paletas vem de `/api/palettes`, não fica fixa no código. Faça uma página `/dev/componentes` que mostre todos, com os estados.

**Fase 3 · Telas da loja**, seguindo as referências:
- `/` home e catálogo, com filtro por categoria na URL (`?categoria=`).
- `/produto/:slug` com preview ao vivo: paleta, tamanho, material e texto personalizado. Paletas com `allowedForDoor = false` não aparecem em placa de porta. Inclui a dica "Onde vai ficar?".
- `/carrinho`, com quantidade, remover, edição do texto e estado vazio (`cart.length === 0`).
- `/checkout`, com react-hook-form + zod (CPF, CEP, e-mail, WhatsApp), frete por CEP via `/api/shipping/quote` e pagamento Pix, cartão ou boleto. Envia `POST /api/orders` e redireciona.
- `/pedido/:id`, a confirmação, com a linha do tempo de status.
- `*` 404 com humor e vitrine de produtos.
- Layout da loja com `MarbleBackground`, header (com o contador do carrinho) e footer.

**Fase 4 · Admin**
- `/admin/pedidos`: indicadores por status, filtros, tabela e o painel "Próximo lote" agrupado por paleta (`/api/admin/production/batches`).
- Mudança de status (PATCH) com atualização otimista, e o botão "Gerar SVG" (POST, mostra que o job foi enfileirado).
- Layout do admin **sem** mármore, com menu lateral em `--marinho-fill`.

**Fase 5 · Qualidade**
- Testes: regras do carrinho (somar, remover, persistir), validação da personalização (limite por tamanho, regex), validação do checkout e um teste de fluxo (produto → carrinho → checkout → confirmação) com o MSW.
- Revisão de acessibilidade: foco, labels, contraste nos dois temas, status com ícone e texto.
- `README.md` do projeto: como rodar, como ligar ou desligar os mocks e como apontar para a API real.

**Restrições**
- Nada de hex nos componentes: só tokens.
- Nada de logo oficial de tecnologia, nem personagem conhecido. Nunca use o nome "Pedro".
- Não invente regra de negócio: o que não estiver nos docs vira `TODO(decisão):` no código e entra na lista de pendências que você me entrega no fim de cada fase.
- Mobile fica fora do escopo, mas nada pode quebrar em tela estreita.
- Não crie back-end nem banco: tudo atrás do MSW.
