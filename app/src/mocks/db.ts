// "Banco" em memória do MSW. Valores FICTÍCIOS (ver _aviso em mocks/*.json).
import produtosJson from '../../mocks/produtos.json';
import pedidosJson from '../../mocks/pedidos.json';
import montagemJson from '../../mocks/montagem.json';
import personalizacaoJson from '../../mocks/personalizacao.json';
import profissoesJson from '../../mocks/profissoes.json';
import { CUSTOM_PHRASE_ID } from '@/api/types';
import type {
  AdminOrderRow,
  BuilderOptions,
  FilamentColor,
  PlateShape,
  PlateTexture,
  PlateBuild,
  OrderDetail,
  OrderItem,
  OrderStatus,
  OrderTimelineStep,
  Palette,
  ProductDetail,
  ProductSummary,
  ShippingOption,
} from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { cleanLines, customPhraseError } from '@/features/builder/builder';
import { resetFinance } from './finance';

// ---------- Cadastro do admin: cores, formatos e acabamentos (v0.4) ----------
type ShapeSeed = Omit<PlateShape, 'aspectRatio'>;
const seed = () => ({
  filaments: personalizacaoJson.filaments.map((f) => ({ ...f, materials: [...f.materials] })) as FilamentColor[],
  shapes: personalizacaoJson.shapes.map((s) => ({ ...s })) as ShapeSeed[],
  finishes: personalizacaoJson.finishes.map((t) => ({ ...t })) as PlateTexture[],
});
export const registry = seed();

/** Proporção calculada pelas medidas (largura / altura). */
export const withAspect = (s: ShapeSeed): PlateShape => ({ ...s, aspectRatio: Math.round((s.widthCm / s.heightCm) * 100) / 100 });
export const allShapes = () => registry.shapes.map(withAspect);

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Paletas aprovadas em docs/negocio/decisoes.md. O front sempre lê de /api/palettes.
const basePalettes: Omit<Palette, 'available'>[] = [
  { id: 'dark', name: 'Dark Mode', base: 'preto', text: 'branco', accent: 'verde', highlight: 'verde', allowedForDoor: true },
  { id: 'light', name: 'Light Mode', base: 'branco', text: 'preto', accent: 'verde', highlight: 'verde', allowedForDoor: true },
  { id: 'build', name: 'Build Passing', base: 'verde', text: 'branco', accent: 'preto', highlight: 'branco', allowedForDoor: false },
  { id: 'deep', name: 'Deep Blue', base: 'marinho', text: 'branco', accent: 'verde', highlight: 'branco', allowedForDoor: true },
];

/** Paleta só fica disponível se todas as cores dela estiverem disponíveis no cadastro. */
export function listPalettes(): Palette[] {
  const ok = new Set(registry.filaments.filter((f) => f.available).map((f) => f.id));
  return basePalettes.map((p) => ({ ...p, available: [p.base, p.text, p.accent, p.highlight].every((c) => ok.has(c)) }));
}

/** Quem usa cada cor (para avisar antes de desativar ou excluir). */
export const palettesUsing = (colorId: string) => basePalettes.filter((p) => [p.base, p.text, p.accent, p.highlight].includes(colorId)).map((p) => p.name);

type RawProduct = ProductSummary & Partial<Omit<ProductDetail, keyof ProductSummary>>;
const rawProducts = produtosJson.products as RawProduct[];

export function toSummary(p: RawProduct): ProductSummary {
  const { id, slug, title, category, kind, basePriceCents, previewLines, defaultPalette, palettes: pal } = p;
  const optional = { badge: p.badge, finish: p.finish, art: p.art, typeLabel: p.typeLabel, subcategory: p.subcategory, tierCount: p.tierCount, professions: p.professions, availability: p.availability, expectedLabel: p.expectedLabel };
  const extras = Object.fromEntries(Object.entries(optional).filter(([, v]) => v !== undefined));
  return { id, slug, title, category, kind, basePriceCents, previewLines, defaultPalette, palettes: pal, ...extras };
}

export const productSummaries: ProductSummary[] = rawProducts.map(toSummary);

function isDetail(p: RawProduct): p is ProductDetail {
  return !!(p.description && p.sizes && p.materials && p.personalization && p.productionDays !== undefined && p.specs && p.photos);
}

// 12/11: todos os produtos do catálogo têm ficha completa (valores fictícios, ver mocks/produtos.json).
export function findProductDetail(slug: string): ProductDetail | undefined {
  const p = rawProducts.find((x) => x.slug === slug);
  return p && isDetail(p) ? p : undefined;
}

export const findProductByTitle = (title: string) => rawProducts.find((p) => p.title === title);
export const findProductById = (id: string) => rawProducts.find((p) => p.id === id);

// "Monte sua placa": frases e padrões do montagem.json; cores, formatos e acabamentos do cadastro (só os disponíveis).
// TODO(decisão): frases, limites por formato e preços reais.
const { _aviso: _a, ...builderData } = montagemJson;
void _a;
export function getBuilderOptions(): BuilderOptions {
  const filaments = registry.filaments.filter((f) => f.available);
  const shapes = allShapes().filter((s) => s.available);
  const textures = registry.finishes.filter((t) => t.available);
  const d = builderData.defaults as PlateBuild;
  const pick = <T extends { id: string }>(list: T[], id: string) => (list.some((x) => x.id === id) ? id : (list[0]?.id ?? id));
  // padrão de cores dentro do material padrão
  const inMaterial = filaments.filter((f) => f.materials.includes(d.materialId));
  const base = pick(inMaterial, d.baseColor);
  const text = inMaterial.some((f) => f.id === d.textColor && f.id !== base) ? d.textColor : (inMaterial.find((f) => f.id !== base)?.id ?? d.textColor);
  return {
    ...(builderData as unknown as Omit<BuilderOptions, 'filaments' | 'shapes' | 'textures'>),
    filaments,
    shapes,
    textures,
    defaults: { ...d, baseColor: base, textColor: text, accentColor: pick(inMaterial, d.accentColor), shapeId: pick(shapes, d.shapeId), textureId: pick(textures, d.textureId) },
  };
}
export const BUILDER_TITLE = 'Placa montada';

/** Valida as escolhas e devolve preço + linhas, ou a lista de erros. */
export function priceBuild(b: PlateBuild): { unitPriceCents: number; lines: string[] } | { errors: string[] } {
  const o = getBuilderOptions();
  const shape = o.shapes.find((s) => s.id === b.shapeId);
  const texture = o.textures.find((t) => t.id === b.textureId);
  const custom = b.phraseId === CUSTOM_PHRASE_ID;
  const phrase = custom ? { id: CUSTOM_PHRASE_ID, tag: 'custom', lines: cleanLines(b.customLines) } : o.phrases.find((p) => p.id === b.phraseId);
  const material = o.materials.find((m) => m.id === b.materialId);
  const colors = new Set(o.filaments.filter((f) => f.materials.includes(b.materialId)).map((f) => f.id));
  const errors: string[] = [];
  if (!shape) errors.push('Formato inválido.');
  if (!texture) errors.push('Textura inválida.');
  if (!phrase) errors.push('Frase inválida.');
  if (!material) errors.push('Material inválido.');
  if (![b.baseColor, b.textColor, b.accentColor].every((c) => colors.has(c))) errors.push('Cor indisponível nesse material.');
  if (b.textColor === b.baseColor) errors.push('A cor do texto precisa ser diferente da base.');
  if (custom) {
    const err = customPhraseError(o, b.customLines, shape);
    if (err) errors.push(err);
  } else if (shape && phrase && (phrase.lines.length > shape.maxLines || phrase.lines.some((l) => l.length > shape.maxCharsPerLine)))
    errors.push('Essa frase não cabe nesse formato.');
  if (errors.length || !shape || !texture || !phrase || !material) return { errors };
  return { unitPriceCents: o.basePriceCents + shape.priceDeltaCents + texture.priceDeltaCents + material.priceDeltaCents, lines: phrase.lines };
}

// Frete fictício. TODO(decisão): valores e prazos reais (integração com transportadora).
export const shippingOptions: ShippingOption[] = [
  { id: 'pac', label: 'PAC', detail: 'Entrega em 8 dias úteis após a produção', priceCents: 2290, deliveryDays: 8 },
  { id: 'sedex', label: 'SEDEX', detail: 'Entrega em 3 dias úteis após a produção', priceCents: 3890, deliveryDays: 3 },
  { id: 'retirada', label: 'Retirar em Uberlândia/MG', detail: 'Combinamos o local pelo WhatsApp', priceCents: 0, deliveryDays: null },
];

// Linha do tempo exibida ao cliente (5 etapas, como na tela de confirmação).
// TODO(decisão): onde entram aguardando_pagamento, atrasado e cancelado na linha do tempo.
const TIMELINE: OrderStatus[] = ['pago', 'fila', 'imprimindo', 'enviado', 'entregue'];

export function buildTimeline(status: OrderStatus, createdAt: string): OrderTimelineStep[] {
  const idx = TIMELINE.indexOf(status);
  return TIMELINE.map((s, i) => ({
    status: s,
    label: statusLabel[s],
    current: i === idx,
    ...(idx >= 0 && i <= idx ? { at: createdAt } : {}),
  }));
}

/** Linhas do admin com o acabamento do produto (o pedidos.json não traz). */
const seedRows = (): AdminOrderRow[] =>
  (pedidosJson.orders as AdminOrderRow[]).map((o) => {
    const finish = findProductByTitle(o.productTitle)?.finish;
    return { ...o, ...(finish ? { finish } : {}) };
  });

export const adminRows: AdminOrderRow[] = seedRows();

const details = new Map<string, OrderDetail>();

function detailFromRow(row: AdminOrderRow): OrderDetail {
  const p = findProductByTitle(row.productTitle);
  const unit = p?.basePriceCents ?? 0;
  const item: OrderItem = {
    productId: p?.id ?? 'prd_desconhecido',
    paletteId: row.paletteId,
    sizeId: p?.sizes?.[0]?.id ?? 'g',
    materialId: 'pla',
    quantity: 1,
    title: row.productTitle,
    unitPriceCents: unit,
    previewLines: p?.previewLines ?? [row.productTitle],
    ...(row.customText ? { customText: row.customText } : {}),
  };
  const shipping = shippingOptions[0]!;
  const createdAt = '2026-11-11T14:00:00Z';
  const first = row.customerName.split(' ')[0]?.toLowerCase() ?? 'cliente';
  return {
    id: row.id,
    number: row.number,
    status: row.status,
    createdAt,
    customer: { name: row.customerName, email: `${first}@exemplo.com` },
    items: [item],
    subtotalCents: unit,
    shippingCents: shipping.priceCents,
    discountCents: 0,
    totalCents: unit + shipping.priceCents,
    paymentMethod: 'pix',
    shippingLabel: shipping.label,
    estimatedShipDate: `${row.dueDate}T12:00:00Z`,
    timeline: buildTimeline(row.status, createdAt),
  };
}

export function getOrderDetail(id: string): OrderDetail | undefined {
  const cached = details.get(id);
  if (cached) return cached;
  const row = adminRows.find((r) => r.id === id);
  if (!row) return undefined;
  const d = detailFromRow(row);
  details.set(id, d);
  return d;
}

export function saveOrder(order: OrderDetail, row: AdminOrderRow) {
  details.set(order.id, order);
  adminRows.unshift(row);
}

export function setOrderStatus(id: string, status: OrderStatus): boolean {
  const row = adminRows.find((r) => r.id === id);
  if (!row) return false;
  row.status = status;
  const d = details.get(id);
  if (d) details.set(id, { ...d, status, timeline: buildTimeline(status, d.createdAt) });
  return true;
}

export function nextOrderNumber(): string {
  const max = adminRows.reduce((m, r) => Math.max(m, Number(r.number) || 0), 0);
  return String(max + 1).padStart(4, '0');
}

/** Restaura o estado inicial (usado nos testes). */
export function resetDb() {
  resetFinance();
  adminRows.splice(0, adminRows.length, ...seedRows());
  const fresh = seed();
  registry.filaments = fresh.filaments;
  registry.shapes = fresh.shapes;
  registry.finishes = fresh.finishes;
  details.clear();
}

/** Profissões com a contagem de produtos (só as que têm produto). */
export function listProfessions() {
  return profissoesJson.professions
    .map((p) => ({ ...p, count: productSummaries.filter((x) => x.professions?.includes(p.id)).length }))
    .filter((p) => p.count > 0);
}
