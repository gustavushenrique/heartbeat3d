// "Banco" em memória do MSW, para os módulos que ainda não migraram. Valores FICTÍCIOS (ver
// _aviso em mocks/*.json). O catálogo da loja saiu daqui no módulo 3: vem da API.
import pedidosJson from '../../mocks/pedidos.json';
import type {
  AdminOrderRow,
  OrderDetail,
  OrderItem,
  OrderStatus,
  OrderTimelineStep,
} from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { resetFinance } from './finance';
import { produtoDoMockPorTitulo } from './produtosDoMock';

// Frete dos pedidos de exemplo do admin (pedidos.json). Os pedidos de verdade são da API desde o
// módulo 7; estes só pintam o admin mockado até o módulo 9.
const FRETE_DOS_EXEMPLOS = { label: 'PAC · Correios', priceCents: 2290 };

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
  const shipping = FRETE_DOS_EXEMPLOS;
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

export function setOrderStatus(id: string, status: OrderStatus): boolean {
  const row = adminRows.find((r) => r.id === id);
  if (!row) return false;
  row.status = status;
  const d = details.get(id);
  if (d) details.set(id, { ...d, status, timeline: buildTimeline(status, d.createdAt) });
  return true;
}

/** Restaura o estado inicial (usado nos testes). */
export function resetDb() {
  resetFinance();
  adminRows.splice(0, adminRows.length, ...seedRows());
  details.clear();
}
