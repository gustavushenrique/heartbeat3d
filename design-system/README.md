# Placas Nerd

Design system da loja de plaquinhas nerd impressas em 3D. **"Placas Nerd" é um nome provisório**: quando a marca tiver nome, trocam o título, este README e a capa; tokens e componentes continuam.

## Ideia central

A loja é uma vitrine para o produto. A interface é neutra e precisa, e as cores fortes ficam para as placas. As quatro cores de filamento (azul-marinho, verde, branco e preto) são a paleta da marca e o resto é estrutura.

## Tom de voz (conteúdo)

- **Português do Brasil, direto e com humor técnico.** O humor fica nos títulos e nos estados vazios. Botões e erros são claros.
  - Hero: "Seu quarto, versão 2.0." · Carrinho vazio: "`cart.length === 0`. Bora resolver isso?"
  - Botões: "Adicionar ao carrinho", "Finalizar compra". Nunca "git push no carrinho".
- **Quem não programa precisa entender.** Uma piada técnica sempre vem com uma descrição normal do produto ao lado.
- **Nomes nos exemplos:** Lucas, Ana, Marina, Rafael.
- **Sem números inventados.** Preço, prazo e frete aparecem como `[PREÇO]`, `[N] dias` até termos dados reais.

## Fundamentos visuais

| Elemento | Regra |
|---|---|
| Fundo | `bg` (`#fafbfb`, quase branco) na página. Na loja (home, produto e checkout), `MarbleBackground` desenha veios de mármore suaves por trás. O admin fica liso. Cards e painéis em `surface` opaco, então o texto nunca fica sobre os veios. |
| Profundidade | Os cards de produto usam `shadow-card` e, no hover, sobem 6px com `shadow-card-hover`. Os outros painéis usam só a borda `line`. |
| Temas | **Claro e escuro desde o lançamento.** Toda cor vem de token. Hex fixo só em texto branco sobre `marinho-fill`. As telas trocam de tema com `data-theme="dark"` no contêiner. |
| Ação | Um botão primário (`verde`) por tela. O secundário é contornado em `line-strong`. **O verde fica reservado** para a ação principal, links e sucesso ("Enviado"). |
| Seleção | Uma opção escolhida (paleta, tamanho, frete, filtro) ganha borda `ink` de 2px e fundo `surface-sunken`. Nunca verde. |
| Marca | `marinho` em texto e detalhes: logo, títulos, numeração, badges "Pago" e "Personalizável". Fundo preenchido de marca com texto branco usa `marinho-fill`, que é igual nos dois temas. |
| Estados | `warn` e `danger` só indicam estado (pedido imprimindo ou atrasado, erro de campo), nunca decoração. |
| Placa | Renderizada com os tokens `fil-*`, que só existem dentro do preview e dos swatches. |
| Tipografia | Space Grotesk (sans) para interface e títulos. JetBrains Mono para rótulos, IDs, código e o texto das placas. As duas são Google Fonts sob licença OFL. |
| Grid | Desktop primeiro: contêiner de 1200px, catálogo em 4 colunas com gap `space-6`. Abaixo de 768px vira 2 colunas e o checkout empilha. |
| Raios | `radius-md` para controles e cards, `radius-lg` para a área de preview, `radius-pill` só para chips. |
| Foco | Anel `focus` de 2px com offset de 2px em todo controle. |

### As 4 paletas de produto

| Paleta | id | Base | Texto | Borda | 1ª linha (destaque) |
|---|---|---|---|---|---|
| Dark Mode | `dark` | preto | branco | verde | verde |
| Light Mode | `light` | branco | preto | verde | verde |
| Build Passing | `build` | verde | branco | preto | branco |
| Deep Blue | `deep` | azul-marinho | branco | verde | branco |

- Os nomes são neutros de propósito: nada de nome de time, marca ou personagem. Os ids antigos (`palmeiras`, `alviverde`, `verdao`, `marinho`) continuam aceitos como apelido.
- Em **Deep Blue** a 1ª linha sai em branco, porque verde sobre marinho fica em torno de 3,3:1 e perde leitura à distância. O verde fica na borda. **A testar impresso:** comparar na porta a 1ª linha verde com a branca antes de fixar a regra.
- **Build Passing** (branco sobre verde, cerca de 3,6:1) é a paleta menos legível de longe. Ofereça para placas de quarto e mesa, não para a porta de entrada. **A testar impresso** junto com o item acima.
- Sugestão por porta: madeira escura → Deep Blue ou Light Mode; porta branca ou clara → Dark Mode.
- **Os tokens `fil-*` são estimativas.** Antes de lançar, calibre com uma foto da amostra impressa em luz do dia.

O seletor mostra sempre as três cores da paleta como três quadrados, além do nome.

## Iconografia

- Ícones SVG de traço 1.75px na cor do texto (`currentColor`), com 20px na interface e 16px em tabelas.
- **Nunca usar logos oficiais** de linguagens ou ferramentas (Docker, Python, Git…). Os nomes aparecem só como texto.
- Sem emoji na interface.

## Telas que este sistema cobre

1. **Home e catálogo:** hero, chips de categoria (Porta, Profissão, Personalizada, Humor) e grade de `ProductCard`.
2. **Página de produto:** `PlatePreview` grande, `PalettePicker`, tamanho, `PersonalizeField` (só o campo de texto, sem editor visual) e um botão primário.
3. **Carrinho e checkout:** linhas de item mais `CartSummary`. O texto personalizado aparece na linha para o cliente conferir.
4. **Admin de pedidos e produção:** `OrdersTable` com status (Pago, Na fila, Imprimindo, Enviado, Atrasado). Só para desktop.

## Componentes

`Button` · `Badge` · `PlatePreview` · `PalettePicker` · `ProductCard` · `PersonalizeField` · `CartSummary` · `OrdersTable` · `MarbleBackground`. Todos ficam em `window.PN` (React 18).
