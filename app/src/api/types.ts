// Tipos do contrato da API (docs/api/contrato-mock.md; a API real segue docs/api/endpoints.md).
// Mudou lá, muda aqui. Dinheiro sempre em centavos (inteiro); datas em ISO 8601 UTC.

export type PaletteId = 'dark' | 'light' | 'build' | 'deep';
/** id de uma cor cadastrada no admin (ex.: "preto", "vermelho"). v0.4: deixou de ser lista fixa. */
export type Filament = string;
export type CategoryId = 'decoracao' | 'personalizaveis' | 'chaveiros' | 'escritorio' | 'gamer' | 'utilidades';
/** Como o produto é desenhado na loja: placa (PlatePreview), chaveiro (placa pequena com argola) ou acessório (ilustração). */
export type ProductKind = 'placa' | 'chaveiro' | 'acessorio';
/** Opções dos produtos específicos: sempre 3 (mais barata/menor, intermediária, mais cara). */
export type TierId = 'essencial' | 'padrao' | 'premium';
export type Material = 'pla' | 'petg';
export type OrderStatus =
  | 'aguardando_pagamento'
  | 'pago'
  | 'fila'
  | 'imprimindo'
  | 'enviado'
  | 'entregue'
  | 'atrasado'
  | 'cancelado';
export type PaymentMethod = 'pix' | 'cartao' | 'boleto';

export interface Palette {
  id: PaletteId;
  name: string;
  base: Filament;
  text: Filament;
  accent: Filament;
  highlight: Filament;
  allowedForDoor: boolean; // Build Passing = false
  /** v0.4: false se alguma das cores da paleta estiver indisponível no admin. A loja esconde. */
  available: boolean;
}

export interface SizeOption {
  id: string;
  label: string;
  widthCm: number;
  heightCm: number;
  priceDeltaCents: number;
  maxCustomChars?: number;
}

export interface MaterialOption {
  id: Material;
  label: string;
  hint: string;
  priceDeltaCents: number;
}

export interface Personalization {
  enabled: boolean;
  label: string;
  placeholder?: string;
  required: boolean;
  defaultMaxChars: number;
  pattern?: string;
  template?: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  title: string;
  category: CategoryId;
  basePriceCents: number;
  previewLines: string[];
  defaultPalette: PaletteId;
  palettes: PaletteId[];
  badge?: string;
  /** Acabamento fixo do modelo (vem da placa de impressão). Ausente quando a face não aparece (acessórios). */
  finish?: { id: string; name: string };
  kind: ProductKind;
  /** Ilustração do acessório (ex.: "headset", "notebook"). Só para kind = acessorio. */
  art?: string;
  /** Tipo do produto, mostrado no card ("Suporte de headset"). */
  typeLabel?: string;
  /** Subdivisão dentro da categoria (ex.: decoração → porta | mesa). */
  subcategory?: { id: string; name: string };
  /** Quantas opções (tiers) o produto tem. Produtos específicos: 3. basePriceCents = a mais barata. */
  tierCount?: number;  /** v0.7: profissões do produto (classificação transversal: um chaveiro e uma placa de mesa podem ser da mesma profissão). */
  professions?: string[];
  /** v0.9: "em_breve" = ainda em desenvolvimento (cronograma); não vende, aceita "me avise". */
  availability?: Availability;
  /** v0.9: previsão em texto livre ("dezembro"). */
  expectedLabel?: string;
}

export type Availability = 'disponivel' | 'em_breve';

/** Uma das 3 opções do produto específico. A "padrao" é a recomendada (âncora de preço). */
export interface TierOption {
  id: TierId;
  label: string;
  /** O que muda nesta opção (tamanho, capacidade, recurso extra). */
  description: string;
  sizeLabel: string;
  priceDeltaCents: number;
  recommended?: boolean;
}

export interface ProductDetail extends ProductSummary {
  description: string;
  sizes: SizeOption[];
  materials: MaterialOption[];
  personalization: Personalization;
  productionDays: number;
  photos: { url: string; alt: string }[];
  specs: { label: string; value: string }[];
  tiers?: TierOption[];
}

export interface CartItemInput {
  productId: string;
  /** Obrigatório nos produtos do catálogo. Ausente quando o item é uma placa montada (`build`). */
  paletteId?: PaletteId;
  sizeId: string;
  materialId: Material;
  customText?: string;
  /** Opção escolhida (ProductDetail.tiers). Obrigatória quando o produto tem tiers. */
  tierId?: TierId;
  quantity: number;
  /** Placa montada no "Monte sua placa" (proposta v0.1). */
  build?: PlateBuild;
  /** v0.9: item é um kit curado (o kit inteiro numa linha, com uma paleta). */
  kitId?: string;
}

// ---------- Monte sua placa (proposta v0.1, 12/11/2026) ----------

/** Escolhas do cliente no montador. Cores livres entre os filamentos disponíveis. */
export interface PlateBuild {
  shapeId: string;
  /** v0.7: PLA ou PETG. As cores precisam existir nesse material (FilamentColor.materials). */
  materialId: Material;
  textureId: string;
  baseColor: Filament;
  textColor: Filament;
  /** "Cor principal": borda e 1ª linha. */
  accentColor: Filament;
  /** id de uma frase pronta, ou "custom" para a frase do cliente (v0.8). */
  phraseId: string;
  /** Frase própria (quando phraseId = "custom"): até customPhrase.maxLines linhas curtas. */
  customLines?: string[];
}

/** id reservado para a frase escrita pelo cliente. */
export const CUSTOM_PHRASE_ID = 'custom';

export interface PlateShape {
  id: string;
  name: string;
  widthCm: number;
  heightCm: number;
  /** largura / altura (2 = retangular 2:1, 1 = quadrado ou círculo). */
  aspectRatio: number;
  /** true = contorno arredondado (círculo/elipse). */
  rounded: boolean;
  maxLines: number;
  maxCharsPerLine: number;
  priceDeltaCents: number;
  /** v0.4: definido no admin. A loja só oferece formatos disponíveis. */
  available: boolean;
}

/** Acabamento = placa de impressão que você tem (lisa, texturizada…). */
export interface PlateTexture {
  id: string;
  name: string;
  hint: string;
  priceDeltaCents: number;
  /** v0.4: definido no admin. A loja só oferece acabamentos disponíveis. */
  available: boolean;
}

/** v0.4: cor de filamento cadastrada no admin. */
export interface FilamentColor {
  id: Filament;
  name: string;
  /** Tom aproximado para a tela (#rrggbb). */
  hex: string;
  /** false = sem estoque: some da personalização e das paletas. */
  available: boolean;
  /** Materiais em que você tem essa cor. */
  materials: Material[];
}

/** @deprecated use FilamentColor (v0.4) */
export type FilamentOption = FilamentColor;

export type FilamentColorInput = Omit<FilamentColor, 'id'> & { id?: string };
export type PlateShapeInput = Omit<PlateShape, 'id' | 'aspectRatio'> & { id?: string };
export type PlateTextureInput = Omit<PlateTexture, 'id'> & { id?: string };

export interface Phrase {
  id: string;
  lines: string[];
  /** Agrupador na tela, ex.: "porta", "humor". */
  tag: string;
}

export interface BuilderOptions {
  productId: string;
  basePriceCents: number;
  productionDays: number;
  shapes: PlateShape[];
  textures: PlateTexture[];
  filaments: FilamentColor[];
  materials: MaterialOption[];
  phrases: Phrase[];
  /** v0.8: frase própria curta. O limite por linha é o menor entre maxChars e o do formato. */
  customPhrase: { maxLines: number; maxChars: number };
  defaults: PlateBuild;
}

export interface ShippingQuoteRequest {
  cep: string;
  items: CartItemInput[];
}

export interface ShippingOption {
  id: string;
  label: string;
  detail: string;
  priceCents: number;
  deliveryDays: number | null;
}

export interface Address {
  cep: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
}

export interface CreateOrderRequest {
  customer: { name: string; email: string; cpf: string; phone: string };
  address?: Address;
  shippingOptionId: string;
  paymentMethod: PaymentMethod;
  items: CartItemInput[];
  /** v0.9: é presente. */
  gift?: GiftOptions;
}

/** v0.9: presente — cartão com mensagem, embrulho opcional, sem preço na embalagem. */
export interface GiftOptions {
  message?: string;
  wrap: boolean;
}

export interface OrderItem extends CartItemInput {
  title: string;
  unitPriceCents: number;
  previewLines: string[];
}

export interface OrderTimelineStep {
  status: OrderStatus;
  label: string;
  at?: string;
  current: boolean;
}

export interface OrderDetail {
  id: string;
  number: string;
  status: OrderStatus;
  createdAt: string;
  customer: { name: string; email: string };
  items: OrderItem[];
  subtotalCents: number;
  shippingCents: number;
  discountCents: number;
  totalCents: number;
  paymentMethod: PaymentMethod;
  shippingLabel: string;
  estimatedShipDate?: string;
  timeline: OrderTimelineStep[];
  pix?: { qrCode: string; copyPaste: string; expiresAt: string };
  /** v0.9 */
  gift?: GiftOptions;
  giftWrapCents?: number;
}

export interface AdminOrderRow {
  id: string;
  number: string;
  customerName: string;
  productTitle: string;
  /** Ausente em placa montada (cores livres). */
  paletteId?: PaletteId;
  /** Cores livres da placa montada (v0.1). */
  colors?: PlateColorsInput;
  /** Acabamento: define a placa de impressão do lote (v0.1). */
  finish?: { id: string; name: string };
  customText?: string;
  status: OrderStatus;
  dueDate: string;
  /** v0.9: pedido é presente (embalar sem preço, com cartão). */
  gift?: boolean;
}

export interface PlateColorsInput {
  base: Filament;
  text: Filament;
  accent: Filament;
}

/** Lote = mesma paleta (ou mesmas cores livres) + mesmo acabamento: sem trocar rolos nem placa de impressão. */
export interface ProductionBatch {
  paletteId?: PaletteId;
  colors?: PlateColorsInput;
  finish?: { id: string; name: string };
  orderIds: string[];
  pieces: number;
  estimatedMinutes?: number;
  estimatedGrams?: number;
}

/** RFC 7807 — application/problem+json (formato padrão do ASP.NET Core). */
export interface ProblemDetails {
  type?: string;
  title: string;
  status: number;
  detail?: string;
  errors?: Record<string, string[]>;
}

// ---------- v0.5 · Financeiro do admin: faturamento, estoque de filamento e calculadora ----------

/** Parâmetros de custo (padrões da calculadora e base do custo estimado nos relatórios). */
export interface CostSettings {
  /** Tarifa de energia, em centavos por kWh. */
  energyCentsPerKwh: number;
  /** Consumo médio da impressora imprimindo, em watts. */
  printerWatts: number;
  /** Desgaste/manutenção da máquina por hora (bico, placa, correias…), em centavos. */
  machineCentsPerHour: number;
  /** Valor da sua hora de trabalho, em centavos. */
  laborCentsPerHour: number;
  /** Minutos de trabalho manual por peça (preparar, tirar da placa, acabar, embalar). */
  laborMinutesPerPiece: number;
  packagingCents: number;
  /** Perda estimada: purga, falha, filamento com umidade (% sobre material + energia + máquina, e sobre o consumo de estoque). */
  lossPct: number;
  /** Taxas de venda: gateway, marketplace, cartão (% do preço). */
  feesPct: number;
  /** Impostos sobre a venda (% do preço). */
  taxPct: number;
  /** Margem de lucro desejada (% do preço). */
  marginPct: number;
  /** Preço do filamento usado quando a cor não tem compra registrada (centavos por kg). */
  defaultFilamentCentsPerKg: number;
  /** Abaixo de quantos dias de estoque a cor vira "comprar em breve". */
  lowStockDays: number;
}

export interface SalesReportPeriod {
  from: string;
  to: string;
}

export interface SalesTotals {
  revenueCents: number;
  orders: number;
  pieces: number;
  avgTicketCents: number;
  /** Custo estimado de produção (filamento + energia + máquina + perda + mão de obra + embalagem). */
  costCents: number;
  /** Taxas de venda + impostos estimados sobre o faturamento. */
  feesAndTaxCents: number;
  /** Faturamento − custo − taxas − impostos. */
  profitCents: number;
  /** Compras de filamento no período (saída de caixa). */
  purchasesCents: number;
}

export interface SalesReport {
  period: SalesReportPeriod;
  previous: SalesReportPeriod & { totals: SalesTotals };
  totals: SalesTotals;
  /** Um ponto por dia do período (dias sem venda vêm com zero). */
  series: { date: string; revenueCents: number; orders: number; pieces: number }[];
  topProducts: { productId: string; title: string; category: CategoryId; pieces: number; revenueCents: number; costCents: number; profitCents: number }[];
  byCategory: { category: CategoryId; pieces: number; revenueCents: number }[];
}

export interface FilamentPurchase {
  id: string;
  date: string;
  colorId: Filament;
  material: Material;
  spools: number;
  kgPerSpool: number;
  totalCents: number;
  supplier?: string;
}
export type FilamentPurchaseInput = Omit<FilamentPurchase, 'id'>;

/** Pesagem dos rolos: a estimativa de estoque recomeça deste valor na data informada. */
export interface StockAdjustment {
  id: string;
  date: string;
  colorId: Filament;
  material: Material;
  remainingG: number;
  note?: string;
}
export type StockAdjustmentInput = Omit<StockAdjustment, 'id'>;

export type StockStatus = 'ok' | 'em_breve' | 'comprar';

/** Estimativa por cor + material. Não é contabilidade: consumo = peças vendidas × gramas estimadas × (1 + perda). */
export interface StockLine {
  colorId: Filament;
  material: Material;
  purchasedG: number;
  /** Consumo estimado desde a última pesagem (ou desde a 1ª compra), já com a perda. */
  usedG: number;
  remainingG: number;
  /** Data da última pesagem, se houver. */
  adjustedAt?: string;
  avgCentsPerKg: number;
  stockValueCents: number;
  /** Consumo estimado dos últimos 30 dias. */
  usedLast30dG: number;
  /** Quanto os pedidos em aberto (pagos, na fila, imprimindo) ainda vão gastar. */
  pendingNeedG: number;
  daysLeft: number | null;
  /** Média de gramas desta cor (com a perda) por peça que a usa. */
  avgGramsPerPiece: number | null;
  /** Quantas peças ainda dá para imprimir com o que sobra depois dos pedidos em aberto (pela média). */
  piecesPossible: number | null;
  status: StockStatus;
  /** Sugestão de compra em kg (rolos de 1 kg), cobrindo pendentes + 30 dias. */
  suggestedBuyKg: number;
}

export interface StockReport {
  lines: StockLine[];
  totals: { purchasedG: number; usedG: number; remainingG: number; purchasedCents: number; stockValueCents: number; pendingNeedG: number };
}

// ---------- v0.6 · Minha conta: autenticação, dados do cliente, pedidos e suporte ----------

export interface Phone {
  id: string;
  number: string;
  label: string;
  whatsapp: boolean;
  primary: boolean;
}

export interface SavedAddress extends Address {
  id: string;
  /** "Casa", "Trabalho"… */
  label: string;
  recipient: string;
  primary: boolean;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  cpf?: string;
  phones: Phone[];
  addresses: SavedAddress[];
  /** false = conta criada automaticamente no checkout, ainda sem senha. */
  hasPassword: boolean;
  createdAt: string;
}

export type CustomerUpdate = Pick<Customer, 'name' | 'phones' | 'addresses'> & { cpf?: string };

export interface AuthSession {
  token: string;
  customer: Customer;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
}

/** Resposta de POST /api/auth/password/code. `devCode` só existe no mock (não há e-mail de verdade). */
export interface CodeSent {
  sentTo: string;
  expiresInSeconds: number;
  devCode?: string;
}

/** Código validado: o cliente já está logado e pode (ou precisa) criar uma senha. */
export interface CodeVerified extends AuthSession {
  hasPassword: boolean;
}

export interface CustomerOrderSummary {
  id: string;
  number: string;
  createdAt: string;
  status: OrderStatus;
  totalCents: number;
  items: { title: string; quantity: number }[];
}

export type TicketCategory =
  | 'pagamento_duplicado'
  | 'nao_recebi'
  | 'danificado'
  | 'nao_corresponde_fotos'
  | 'produto_errado'
  | 'texto_errado'
  | 'atraso'
  | 'outro';

export type TicketStatus = 'aberto' | 'em_analise' | 'respondido' | 'resolvido';
export type ContactChannel = 'site' | 'whatsapp' | 'telefone' | 'email';

export interface TicketAttachment {
  id: string;
  name: string;
  /** URL da imagem (no mock, data URL). Na API real: upload separado. */
  url: string;
}

export interface TicketMessage {
  id: string;
  from: 'cliente' | 'loja';
  /** "site" = resposta escrita na plataforma; outros = registro de contato feito por fora. */
  channel: ContactChannel;
  text: string;
  at: string;
}

export interface Ticket {
  id: string;
  number: string;
  createdAt: string;
  updatedAt: string;
  category: TicketCategory;
  status: TicketStatus;
  orderId?: string;
  orderNumber?: string;
  message: string;
  attachments: TicketAttachment[];
  /** Cliente pediu retorno pelo WhatsApp (a conversa segue fora da plataforma). */
  prefersWhatsapp: boolean;
  whatsappNumber?: string;
  messages: TicketMessage[];
  customer: { id: string; name: string; email: string };
}

export interface NewTicketRequest {
  category: TicketCategory;
  orderId?: string;
  message: string;
  attachments: { name: string; dataUrl: string }[];
  prefersWhatsapp: boolean;
  whatsappNumber?: string;
}

export interface TicketReplyRequest {
  channel: ContactChannel;
  text: string;
  status?: TicketStatus;
}

// ---------- v0.7 · Profissões (classificação transversal) ----------
export interface Profession {
  id: string;
  name: string;
  /** Quantos produtos do catálogo têm essa profissão. */
  count: number;
}

// ---------- v0.9 · Personalidade da loja ----------

/** "Na fila agora": vitrine pública da produção, sem dados pessoais. */
export interface PublicQueue {
  printing: { label: string; city: string }[];
  queued: number;
  /** Prazo atual estimado de produção, em dias úteis. */
  leadDays: number;
  updatedAt: string;
}

export interface KitItem {
  productId: string;
  slug: string;
  title: string;
  tierId?: TierId;
  tierLabel?: string;
  quantity: number;
  kind: ProductKind;
  art?: string;
  previewLines: string[];
  finish?: { id: string; name: string };
}

export interface Kit {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  items: KitItem[];
  defaultPalette: PaletteId;
  palettes: PaletteId[];
  /** Preço do kit (com desconto). */
  priceCents: number;
  /** Soma dos itens avulsos. */
  fullPriceCents: number;
  productionDays: number;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export interface NewsletterRequest {
  email: string;
  consent: boolean;
}

export interface NewsletterResponse {
  /** Cupom de boas-vindas (fictício no mock). */
  coupon: string;
}

export interface WaitlistResponse {
  /** Quantas pessoas já pediram aviso deste produto. */
  count: number;
}

export interface WaitlistSummary {
  slug: string;
  title: string;
  expectedLabel?: string;
  count: number;
}

export type QuoteKind = 'sala_reuniao' | 'brinde_time' | 'porta_escritorio' | 'evento' | 'outro';
export type QuoteStatus = 'novo' | 'em_contato' | 'proposta_enviada' | 'fechado' | 'perdido';

export interface QuoteRequest {
  company: string;
  cnpj?: string;
  contactName: string;
  email: string;
  phone: string;
  kind: QuoteKind;
  quantity: number;
  /** Data desejada (AAAA-MM-DD), opcional. */
  neededBy?: string;
  message: string;
  /** Referência visual (ex.: logo da própria empresa). No mock, data URL. */
  attachment?: { name: string; dataUrl: string };
}

export interface Quote extends Omit<QuoteRequest, 'attachment'> {
  id: string;
  number: string;
  createdAt: string;
  status: QuoteStatus;
  attachmentUrl?: string;
}
