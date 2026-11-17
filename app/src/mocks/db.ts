// "Banco" em memória do MSW, para os módulos que ainda não migraram. Valores FICTÍCIOS (ver
// _aviso em mocks/*.json). O catálogo da loja saiu daqui no módulo 3: vem da API.
import pedidosJson from '../../mocks/pedidos.json';
import personalizacaoJson from '../../mocks/personalizacao.json';
import { CUSTOM_PHRASE_ID } from '@/api/types';
import type {
  AdminOrderRow,
  FilamentColor,
  PlateShape,
  PlateTexture,
  PlateBuild,
  OrderDetail,
  OrderItem,
  OrderStatus,
  OrderTimelineStep,
  ShippingOption,
} from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { cleanLines, customPhraseError, phraseFits, resolveBuild, type OpcoesDaPlaca } from '@/features/builder/builder';
import { resetFinance } from './finance';
import { produtoDoMockPorTitulo } from './produtosDoMock';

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

export const BUILDER_TITLE = 'Placa montada';

/**
 * Valida a placa montada e devolve preço e linhas, ou a lista de erros. É o "servidor" do mock
 * de pedidos até o módulo 6, sobre as opções lidas da API (RN-042 a RN-046).
 */
export function priceBuild(o: OpcoesDaPlaca, b: PlateBuild): { unitPriceCents: number; lines: string[] } | { errors: string[] } {
  const { shape, texture, phrase, material, priceCents } = resolveBuild(o, b);
  const custom = b.phraseId === CUSTOM_PHRASE_ID;
  const colors = new Set(o.cores.filter((f) => f.materiais.includes(b.materialId)).map((f) => f.slug));
  const errors: string[] = [];
  if (!shape) errors.push('Formato inválido.');
  if (!texture) errors.push('Textura inválida.');
  if (!phrase || (custom && !cleanLines(b.customLines).length)) errors.push('Frase inválida.');
  if (!material) errors.push('Material inválido.');
  if (![b.baseColor, b.textColor, b.accentColor].every((c) => colors.has(c))) errors.push('Cor indisponível nesse material.');
  if (b.textColor === b.baseColor) errors.push('A cor do texto precisa ser diferente da base.');
  if (custom) {
    const err = customPhraseError(o, b.customLines, shape);
    if (err) errors.push(err);
  } else if (shape && phrase && !phraseFits(phrase, shape)) errors.push('Essa frase não cabe nesse formato.');
  if (errors.length || !phrase) return { errors };
  return { unitPriceCents: priceCents, lines: phrase.linhas };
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
    const finish = produtoDoMockPorTitulo(o.productTitle)?.finish;
    return { ...o, ...(finish ? { finish } : {}) };
  });

export const adminRows: AdminOrderRow[] = seedRows();

const details = new Map<string, OrderDetail>();

function detailFromRow(row: AdminOrderRow): OrderDetail {
  const p = produtoDoMockPorTitulo(row.productTitle);
  const unit = p?.basePriceCents ?? 0;
  const item: OrderItem = {
    productId: p?.id ?? 'prd_desconhecido',
    paletteId: row.paletteId,
    optionId: p?.sizes?.[0]?.id ?? 'g',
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
