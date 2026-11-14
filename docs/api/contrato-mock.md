# Contrato da API (rascunho v0)

> **Contrato do mock (MSW), em saída.** É o que o front usa hoje, até cada módulo migrar. A
> API real segue o contrato v1 em [`endpoints.md`](./endpoints.md) e
> [`conventions.md`](./conventions.md): envelope `{ success, message, data, error }`, campos
> em português `snake_case`, rotas `/api/v1`. A tabela de equivalência está em
> `endpoints.md` (coluna **Mock**). Não acrescente nada aqui: rota nova nasce no v1.

Fonte da verdade do MSW enquanto cada módulo não migra para o v1.

## Convenções

- Base: `/api`. JSON em camelCase.
- **Dinheiro sempre em centavos (inteiro)**, BRL: `4990` = R$ 49,90. Nunca float.
- Datas em ISO 8601 UTC (`2026-11-11T14:00:00Z`). O front formata em `pt-BR`, fuso `America/Sao_Paulo`.
- Erros no formato RFC 7807 (`application/problem+json`): `{ type, title, status, detail, errors? }`.
- IDs: `string`, ex.: `"prd_http-200"`, `"ord_0013"`. O número que o cliente vê é separado: `number: "0013"`.

## Tipos (TypeScript)

```ts
export type PaletteId = 'dark' | 'light' | 'build' | 'deep';
export type Filament = 'preto' | 'branco' | 'verde' | 'marinho';
export type CategoryId = 'decoracao' | 'personalizaveis' | 'chaveiros' | 'escritorio' | 'gamer' | 'utilidades'; // v0.3 (12/11)
export type ProductKind = 'placa' | 'chaveiro' | 'acessorio';  // como a loja desenha o produto
export type TierId = 'essencial' | 'padrao' | 'premium';       // v0.3: as 3 opções dos produtos específicos
export type Material = 'pla' | 'petg';
export type OrderStatus = 'aguardando_pagamento' | 'pago' | 'fila' | 'imprimindo' | 'enviado' | 'entregue' | 'atrasado' | 'cancelado';
export type PaymentMethod = 'pix' | 'cartao' | 'boleto';

export interface Palette {
  id: PaletteId; name: string;
  base: Filament; text: Filament; accent: Filament; highlight: Filament;
  allowedForDoor: boolean;            // Build Passing = false
}

export interface SizeOption { id: string; label: string; widthCm: number; heightCm: number; priceDeltaCents: number; maxCustomChars?: number; }
export interface MaterialOption { id: Material; label: string; hint: string; priceDeltaCents: number; }

export interface Personalization {
  enabled: boolean;
  label: string;                      // "Nome no terminal", "Última linha (opcional)"
  placeholder?: string;
  required: boolean;
  defaultMaxChars: number;            // tamanho pode sobrescrever via SizeOption.maxCustomChars
  pattern?: string;                   // regex de caracteres permitidos
  template?: string;                  // como o texto entra nas linhas, ex.: "{texto}@quarto:~$"
}

export interface ProductSummary {
  id: string; slug: string; title: string; category: CategoryId;
  basePriceCents: number;
  previewLines: string[]; defaultPalette: PaletteId; palettes: PaletteId[];
  badge?: string;                     // "Personalizável", "Novo"
  finish?: { id: string; name: string }; // acabamento fixo: lisa | texturizada | fibra-carbono | diamante (ausente em acessórios)
  kind: ProductKind;                     // v0.2
  art?: string;                          // ilustração do acessório (headset, notebook…), até haver fotos
  typeLabel?: string;                    // v0.3: "Suporte de headset", "Placa de porta"
  subcategory?: { id: string; name: string }; // v0.3: ex. decoração → porta | mesa
  tierCount?: number;                    // v0.3: 3 nos produtos específicos; basePriceCents = opção mais barata
}
export interface TierOption {            // v0.3
  id: TierId; label: string; description: string; sizeLabel: string;
  priceDeltaCents: number; recommended?: boolean; // a "padrao" é a recomendada
}

export interface ProductDetail extends ProductSummary {
  description: string;
  sizes: SizeOption[]; materials: MaterialOption[];
  personalization: Personalization;
  productionDays: number;
  photos: { url: string; alt: string }[];
  specs: { label: string; value: string }[];
  tiers?: TierOption[];               // v0.3: exatamente 3 nos produtos específicos
}

export interface CartItemInput {
  productId: string;
  paletteId?: PaletteId;              // obrigatório no catálogo; ausente quando há `build` (v0.1)
  sizeId: string; materialId: Material;
  customText?: string; quantity: number;
  tierId?: TierId;                    // v0.3: obrigatório se o produto tiver `tiers`
  build?: PlateBuild;                 // placa montada no "Monte sua placa" (v0.1)
}

export interface ShippingQuoteRequest { cep: string; items: CartItemInput[]; }
export interface ShippingOption { id: string; label: string; detail: string; priceCents: number; deliveryDays: number | null; }

export interface CreateOrderRequest {
  customer: { name: string; email: string; cpf: string; phone: string };
  address?: { cep: string; street: string; number: string; complement?: string; district: string; city: string; state: string };
  shippingOptionId: string;
  paymentMethod: PaymentMethod;
  items: CartItemInput[];
}

export interface OrderItem extends CartItemInput { title: string; unitPriceCents: number; previewLines: string[]; }
export interface OrderTimelineStep { status: OrderStatus; label: string; at?: string; current: boolean; }

export interface OrderDetail {
  id: string; number: string; status: OrderStatus; createdAt: string;
  customer: { name: string; email: string };
  items: OrderItem[];
  subtotalCents: number; shippingCents: number; discountCents: number; totalCents: number;
  paymentMethod: PaymentMethod; shippingLabel: string; estimatedShipDate?: string;
  timeline: OrderTimelineStep[];
  pix?: { qrCode: string; copyPaste: string; expiresAt: string };
}

export interface AdminOrderRow {
  id: string; number: string; customerName: string; productTitle: string;
  paletteId?: PaletteId;              // ausente em placa montada (v0.1)
  colors?: { base: Filament; text: Filament; accent: Filament }; // cores livres da placa montada (v0.1)
  finish?: { id: string; name: string };                         // acabamento = placa de impressão (v0.1)
  customText?: string; status: OrderStatus; dueDate: string;
}
// Lote = mesma paleta (ou mesmas cores livres) + mesmo acabamento (v0.1)
export interface ProductionBatch {
  paletteId?: PaletteId; colors?: { base: Filament; text: Filament; accent: Filament };
  finish?: { id: string; name: string };
  orderIds: string[]; pieces: number; estimatedMinutes?: number; estimatedGrams?: number;
}
```

## Endpoints

### Loja
| Método | Rota | Retorno |
|---|---|---|
| GET | `/api/palettes` | `Palette[]` |
| GET | `/api/products?category=&q=` | `ProductSummary[]` |
| GET | `/api/products/{slug}` | `ProductDetail` ou 404 |
| POST | `/api/shipping/quote` | `ShippingOption[]` (CEP inválido: 422) |
| POST | `/api/orders` | `201` + `OrderDetail` (validação: 422, com `errors` por campo) |
| GET | `/api/orders/{id}` | `OrderDetail` |

### Admin (autenticação fica para depois; no mock, aberto)
| Método | Rota | Retorno |
|---|---|---|
| GET | `/api/admin/orders?status=` | `AdminOrderRow[]` |
| GET | `/api/admin/orders/{id}` | `OrderDetail` |
| PATCH | `/api/admin/orders/{id}/status` `{ status }` | `204` |
| GET | `/api/admin/production/batches` | `ProductionBatch[]` (pedidos pagos ou na fila, agrupados por cores **e acabamento**, v0.1) |
| POST | `/api/admin/orders/{id}/svg` | `202` `{ jobId }`. No futuro, chama o gerador Python |

## Regras que o servidor também valida

- `customText`: obrigatório se `personalization.required`. Tamanho ≤ `maxCustomChars` do tamanho escolhido (ou `defaultMaxChars`), e respeita `pattern`.
- `paletteId` precisa estar em `product.palettes`. Placa de porta não aceita paleta com `allowedForDoor = false`.
- O preço é sempre recalculado no servidor. O valor que o front manda nunca vale.

## Proposta v0.1 · Monte sua placa (12/11/2026)

O cliente monta a placa do zero: formato, cores livres entre os filamentos, frase pronta e textura. Todas as opções vêm da API.

```ts
export interface PlateBuild {
  shapeId: string; textureId: string;
  baseColor: Filament; textColor: Filament;
  accentColor: Filament;              // "cor principal": borda + 1ª linha
  phraseId: string;
}
export interface PlateShape {
  id: string; name: string; widthCm: number; heightCm: number;
  aspectRatio: number;                // largura/altura: 2 = retangular, 1 = quadrado/círculo
  rounded: boolean;                   // true = círculo/elipse
  maxLines: number; maxCharsPerLine: number; priceDeltaCents: number;
}
export interface PlateTexture { id: string; name: string; hint: string; priceDeltaCents: number; }
export interface FilamentOption { id: Filament; name: string; }
export interface Phrase { id: string; lines: string[]; tag: string; }
export interface BuilderOptions {
  productId: string; basePriceCents: number; productionDays: number;
  shapes: PlateShape[]; textures: PlateTexture[]; filaments: FilamentOption[]; phrases: Phrase[];
  defaults: PlateBuild;
}
```

| Método | Rota | Retorno |
|---|---|---|
| GET | `/api/builder` | `BuilderOptions` |

No `POST /api/orders`, um item com `build` usa `productId = BuilderOptions.productId`, `sizeId = shapeId` e não manda `paletteId`. O servidor valida:
- ids de formato, textura e frase existentes, e cores entre `filaments`;
- `textColor ≠ baseColor`;
- a frase cabe no formato (`lines.length ≤ maxLines` e cada linha `≤ maxCharsPerLine`);
- preço = `basePriceCents + shape.priceDeltaCents + texture.priceDeltaCents` (recalculado no servidor).

Erros vêm em `errors["items[i].build"]`.

## v0.3 · Categorias e opções (12/11/2026)

- 6 categorias: Decoração (porta e mesa, via `subcategory`), Placas personalizáveis, Chaveiros personalizados, Escritório e produtividade, Setup gamer e Utilidades do dia a dia. Cada produto está em **uma** categoria.
- `kind` diz como desenhar: `placa`, `chaveiro` (placa pequena com argola) ou `acessorio` (ilustração `art`).
- **Produtos específicos têm exatamente 3 `tiers`:** `essencial` (menor e mais barato), `padrao` (recomendado, âncora de preço) e `premium`. `basePriceCents` é o preço do essencial; cada tier soma `priceDeltaCents`. O servidor recalcula e exige `tierId` válido.
- `GET /api/products?category=` filtra por categoria; o filtro por subcategoria é feito no front (`?tipo=` na URL).

## v0.4 · Cadastro de personalização no admin (12/11/2026)

O admin define **o que dá para imprimir hoje**. A loja só oferece o que estiver disponível.

```ts
export type Filament = string;            // antes: lista fixa; agora id de uma cor cadastrada
export interface FilamentColor {
  id: string; name: string;
  hex: string;                            // "#rrggbb", tom aproximado para a tela
  available: boolean;                     // false = sem estoque
  materials: Material[];                  // em quais materiais você tem a cor
}
// PlateShape (formatos do montador) e PlateTexture (acabamentos = placas de impressão) ganharam `available: boolean`.
// Palette ganhou `available: boolean` (false se qualquer cor dela estiver indisponível).
```

| Método | Rota | Retorno |
|---|---|---|
| GET | `/api/filaments` | `FilamentColor[]` (todas; a loja usa o hex para desenhar e filtra por `available`) |
| GET · POST | `/api/admin/{filaments\|shapes\|finishes}` | lista · `201` + item criado (`id` = slug do nome) |
| PATCH · DELETE | `/api/admin/{filaments\|shapes\|finishes}/{id}` | item atualizado · `204` |

- `GET /api/builder` devolve só cores, formatos e acabamentos **disponíveis**; se o padrão ficar indisponível, o servidor troca pelo primeiro disponível.
- `GET /api/palettes` calcula `available`. A loja esconde paletas indisponíveis em todos os produtos.
- **Excluir em uso → `409`:** cor usada por paleta, acabamento usado como acabamento fixo de produto. O caminho é marcar como indisponível.
- Validação (`422`, `errors` por campo): nome obrigatório e único; hex `#rrggbb`; pelo menos um material; formato com medidas de 1 a 30 cm, 1 a 6 linhas, 4 a 40 caracteres por linha.
- O front transforma cada cor em variável CSS `--fil-<id>` em tempo de execução; os `--fil-*` de `tokens.css` são só o valor inicial.

## v0.5 · Financeiro do admin (12/11/2026)

Estimativas para o dia a dia, **não contabilidade**. Tipos completos em `app/src/api/types.ts` (`CostSettings`, `SalesReport`, `FilamentPurchase`, `StockAdjustment`, `StockLine`, `StockReport`).

| Método | Rota | Retorno |
|---|---|---|
| GET | `/api/admin/reports/sales?from=AAAA-MM-DD&to=AAAA-MM-DD` | `SalesReport`: totais, comparação com o período anterior de mesmo tamanho, série diária, top 10 produtos, por categoria (`422` se from > to) |
| GET | `/api/admin/stock` | `StockReport`: por cor + material |
| GET · POST | `/api/admin/purchases` · `DELETE /api/admin/purchases/{id}` | compras de filamento |
| GET · POST | `/api/admin/stock-adjustments` | pesagens (saldo real em gramas numa data) |
| GET · PUT | `/api/admin/settings/costs` | `CostSettings` (`422` se taxas + impostos + margem ≥ 100%) |

**Regras de cálculo** (servidor e front usam a mesma fórmula, `src/lib/pricing.ts`):
- custo da peça = filamento (g × R$/kg) + energia (h × W × tarifa) + máquina (h × R$/h) + perda % sobre esses três + mão de obra (min × R$/h) + embalagem;
- preço = custo ÷ (1 − (taxas + impostos + margem)%), arredondado para cima em ,90;
- faturamento conta pedidos pagos ou além (não conta aguardando pagamento nem cancelado); lucro = faturamento − custo estimado − taxas − impostos;
- estoque = última pesagem (ou 0) + compras depois dela − consumo estimado das peças impressas depois dela. Consumo = gramas estimadas por peça × (1 + perda %), dividido entre as cores da paleta;
- "Comprar agora" quando o saldo não cobre os pedidos em aberto (pagos, na fila, atrasados); "em breve" quando dura menos que `lowStockDays`. Sugestão = pedidos em aberto + 30 dias de consumo − saldo, em kg.

## v0.6 · Minha conta e suporte (12/11/2026)

Tipos em `app/src/api/types.ts` (`Customer`, `Phone`, `SavedAddress`, `AuthSession`, `CodeSent`, `CodeVerified`, `CustomerOrderSummary`, `Ticket`…). Rotas `/api/me/*` exigem `Authorization: Bearer <token>`; sem sessão válida → `401`.

| Método | Rota | Retorno |
|---|---|---|
| POST | `/api/auth/register` `{ name, email, password }` | `201` + `AuthSession` (`422`: e-mail já usado, senha < 8) |
| POST | `/api/auth/login` `{ email, password }` | `AuthSession` · `401` dados errados · **`409` conta sem senha** (criada no checkout) |
| POST | `/api/auth/logout` | `204` |
| POST | `/api/auth/password/code` `{ email }` | `202` + `CodeSent` — **sempre 202**, não revela se o e-mail existe. Código de 6 dígitos, vale 10 min |
| POST | `/api/auth/password/verify` `{ email, code }` | `CodeVerified` (sessão + `hasPassword`) · `422` incorreto · `410` expirado · `429` após 5 tentativas |
| GET · PUT | `/api/me` | `Customer` · PUT troca nome, CPF, **lista de telefones** e **lista de endereços** (um principal em cada) |
| PUT | `/api/me/password` `{ password }` | `Customer` |
| GET | `/api/me/orders` | `CustomerOrderSummary[]` |
| GET · POST | `/api/me/tickets` · `GET /api/me/tickets/{id}` | chamados do cliente; POST com categoria, pedido opcional, texto (≥ 10), até 5 fotos, `prefersWhatsapp` + número |
| GET | `/api/admin/tickets?category=&status=` | `Ticket[]` |
| POST | `/api/admin/tickets/{id}/replies` `{ channel, text, status? }` | `channel = site` é resposta lida na conta; `whatsapp`/`telefone`/`email` registra o contato feito por fora |
| PATCH | `/api/admin/tickets/{id}` `{ status }` | `aberto` · `em_analise` · `respondido` · `resolvido` |

- **Compra sem cadastro:** `POST /api/orders` cria (ou completa) a conta pelo e-mail, sem senha, guardando telefone e endereço do pedido. No 1º acesso o cliente cria a senha pelo fluxo do código.
- **Só no mock:** `CodeSent.devCode` traz o código (não há e-mail). Senhas em texto puro no mock; **a API real guarda hash** (Argon2id), limita tentativas por IP/e-mail e envia o código por e-mail.
- **Fotos:** no mock vão como data URL no JSON (o front reduz para no máximo 1600 px). Na API real: upload separado (ex.: `POST /api/uploads` → URL) e o chamado guarda só as URLs.

## v0.7 e v0.8 (13/11/2026)

- **Profissões (v0.7):** `ProductSummary.professions?: string[]`; `GET /api/professions` → `{ id, name, count }[]`; `GET /api/products?profession=` filtra.
- **Material no montador (v0.7):** `PlateBuild.materialId` (`pla` | `petg`); `BuilderOptions.materials`. As três cores precisam existir no material escolhido (`FilamentColor.materials`); o acréscimo do material entra no preço.
- **Frase própria (v0.8):** `PlateBuild.phraseId = "custom"` + `customLines: string[]`. `BuilderOptions.customPhrase = { maxLines, maxChars }`; o limite por linha é o menor entre `maxChars` e `shape.maxCharsPerLine`, e o de linhas o menor entre `maxLines` e `shape.maxLines`. Só letras, números, espaço e pontuação comum (sem emoji). Mesma regra no front (`customPhraseError`) e no servidor.

## v0.9 · Personalidade da loja (13/11/2026)

Tipos novos em `src/api/types.ts`. Tudo opcional para o cliente atual: campo ausente = comportamento antigo.

- **Disponibilidade:** `ProductSummary.availability?: "disponivel" | "em_breve"` e `expectedLabel?: string` (ex.: "dezembro"). Pedido com item `em_breve` → **422**.
- **Na fila agora:** `GET /api/queue/public` → `PublicQueue { printing: { label, colors, city }[], queued, leadDays, updatedAt }`. Sem dado pessoal: só tipo de peça, cores e cidade. `leadDays` = prazo base + fila ÷ capacidade/dia.
- **Kits:** `GET /api/kits` → `Kit[]`; `GET /api/kits/:slug` → `Kit` (404 se não existe). `Kit { id, slug, title, tagline, description, items: KitItem[], palettes, defaultPalette, priceCents, fullPriceCents, productionDays }`. No carrinho e no pedido, `CartItemInput.kitId` faz o servidor cobrar o preço do kit (uma linha só).
- **Presente:** `CreateOrderRequest.gift?: { message?: string (≤ 200), wrap: boolean }`. `OrderDetail.gift` e `giftWrapCents` (somado ao total); `AdminOrderRow.gift: boolean`.
- **Changelog e newsletter:** `GET /api/changelog` → `ChangelogEntry { version, date, title, items }[]`. `POST /api/newsletter { email, consent: true }` → `201` (novo) ou `200` (já inscrito) com `{ coupon }`; sem `consent` → 422.
- **Me avise quando sair:** `POST /api/products/:slug/notify { email }` → `{ count }` (pessoas esperando). 422 se o produto não está `em_breve`. Admin: `GET /api/admin/waitlist` → `WaitlistSummary { slug, title, expectedLabel?, count }[]`.
- **Pedidos para empresas:** `POST /api/b2b/quotes` (`QuoteRequest`: company, cnpj?, contactName, email, phone, kind, quantity ≥ 1, neededBy? AAAA-MM-DD, message ≥ 10 caracteres, attachment?) → `Quote` com `number` e `status: "novo"`. Admin: `GET /api/admin/quotes`, `PATCH /api/admin/quotes/:id { status }` (`novo | em_contato | proposta_enviada | fechado | perdido`).
- **Só no front (sem API):** compartilhar a placa montada (a URL do montador guarda a placa: `f, m, x, b, t, a, p` + `l` repetido para a frase própria), "Ver na minha porta" (a foto não sai do navegador) e os easter eggs (Ctrl+K, Konami, console).
