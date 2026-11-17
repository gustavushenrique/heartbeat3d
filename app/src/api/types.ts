// Tipos do contrato da API (docs/api/contrato-mock.md; a API real segue docs/api/endpoints.md).
// Mudou lá, muda aqui. Dinheiro sempre em centavos (inteiro); datas em ISO 8601 UTC.

// O catálogo (módulo 3) saiu daqui: os tipos dele vêm do contrato v1 (src/api/endpoints.ts).
// Ficam só os tipos dos módulos que ainda são mock. Paleta, cor e material são o slug do
// catálogo; produto e opção, o id.

/** Slug de uma cor de filamento do catálogo ("preto", "vermelho"). */
export type Filament = string;
/** Slug de uma paleta do catálogo ("dark", "deep"). */
export type PaletteId = string;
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

export interface CartItemInput {
  productId: string;
  /** Obrigatório nos produtos do catálogo. Ausente quando o item é uma placa montada (`build`). */
  paletteId?: PaletteId;
  /** Opção do produto (tamanho ou nível), pelo id do catálogo. Vazio na placa montada e no kit. */
  optionId: string;
  materialId: Material;
  customText?: string;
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
  topProducts: { productId: string; title: string; category: string; pieces: number; revenueCents: number; costCents: number; profitCents: number }[];
  byCategory: { category: string; pieces: number; revenueCents: number }[];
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

// ---------- v0.9 · Personalidade da loja ----------

/** "Na fila agora": vitrine pública da produção, sem dados pessoais. */
export interface PublicQueue {
  printing: { label: string; city: string }[];
  queued: number;
  /** Prazo atual estimado de produção, em dias úteis. */
  leadDays: number;
  updatedAt: string;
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
