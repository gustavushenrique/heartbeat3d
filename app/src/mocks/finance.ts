// Financeiro do admin (mock). Tudo FICTÍCIO e determinístico: histórico de vendas, compras de filamento,
// parâmetros de custo e a estimativa de estoque. Não é contabilidade: é uma estimativa para o dia a dia.
import type {
  CostSettings,
  FilamentPurchase,
  Material,
  OrderStatus,
  PaletteId,
  SalesReport,
  SalesTotals,
  StockAdjustment,
  StockLine,
  StockReport,
} from '@/api/types';
import { priceFor } from '@/lib/pricing';
import { produtosDoMock, type NivelDoMock, type ProdutoDoMock } from './produtosDoMock';

type Raw = ProdutoDoMock;
type TierId = NivelDoMock;
type CategoryId = string;
const products = produtosDoMock;

// ---------- Parâmetros de custo (valores de EXEMPLO; o dono ajusta na calculadora) ----------
// TODO(decisão): tarifa real, consumo medido da A1, valor da hora, embalagem real, % de taxas e impostos.
export const DEFAULT_SETTINGS: CostSettings = {
  energyCentsPerKwh: 95,
  printerWatts: 100,
  machineCentsPerHour: 50,
  laborCentsPerHour: 2500,
  laborMinutesPerPiece: 10,
  packagingCents: 300,
  lossPct: 10,
  feesPct: 5,
  taxPct: 6,
  marginPct: 35,
  defaultFilamentCentsPerKg: 10000,
  lowStockDays: 14,
};

// ---------- Estimativa de gramas e horas por peça (FICTÍCIA até o teste de impressão) ----------
// TODO(decisão): substituir pelos números reais de cada produto (cronograma, etapa "Teste").
export function estimateFor(p: Raw, tierId?: TierId, sizeId?: string): { grams: number; hours: number } {
  let e: { grams: number; hours: number };
  if (p.kind === 'chaveiro') e = { grams: 8, hours: 0.4 };
  else if (p.kind === 'acessorio') e = tierId === 'premium' ? { grams: 150, hours: 7 } : tierId === 'essencial' ? { grams: 25, hours: 1.2 } : { grams: 70, hours: 3.5 };
  else e = p.subcategory?.id === 'mesa' ? { grams: 40, hours: 2 } : { grams: 70, hours: 3.5 };
  if (sizeId === 'm') e = { grams: Math.round(e.grams * 0.6), hours: Math.round(e.hours * 6) / 10 };
  return e;
}

/** Como as gramas se dividem entre as cores da paleta (estimativa). */
const PALETTE_COLORS: Record<PaletteId, { base: string; text: string; accent: string }> = {
  dark: { base: 'preto', text: 'branco', accent: 'verde' },
  light: { base: 'branco', text: 'preto', accent: 'verde' },
  build: { base: 'verde', text: 'branco', accent: 'preto' },
  deep: { base: 'marinho', text: 'branco', accent: 'verde' },
};
/** Paleta fora da lista (cadastrada depois do mock) divide as gramas como a Dark Mode. */
const coresDaPaletaDoMock = (palette: PaletteId) => PALETTE_COLORS[palette] ?? PALETTE_COLORS.dark!;

function colorSplit(kind: Raw['kind'], palette: PaletteId, grams: number): Record<string, number> {
  const c = coresDaPaletaDoMock(palette);
  const share = kind === 'acessorio' ? { base: 0.85, text: 0, accent: 0.15 } : { base: 0.75, text: 0.12, accent: 0.13 };
  const out: Record<string, number> = {};
  for (const k of ['base', 'text', 'accent'] as const) if (share[k]) out[c[k]] = (out[c[k]] ?? 0) + grams * share[k];
  return out;
}

// ---------- Histórico de vendas ----------
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysAgo = (n: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};

export interface SaleItem {
  productId: string;
  title: string;
  category: CategoryId;
  tierId?: TierId;
  paletteId: PaletteId;
  material: Material;
  quantity: number;
  unitPriceCents: number;
  grams: number;
  hours: number;
}
export interface Sale {
  id: string;
  date: string;
  status: OrderStatus;
  items: SaleItem[];
}

const HISTORY_DAYS = 120;
const WEIGHT: Record<CategoryId, number> = { decoracao: 3, personalizaveis: 2.5, chaveiros: 2, gamer: 1.5, escritorio: 1.2, utilidades: 1.2 };
const BOOST: Record<string, number> = { 'http-200-ok': 3, 'suporte-de-headset': 2.5, 'abridor-de-garrafa-e-lata': 2, 'terminal-com-nome': 2, 'chaveiro-com-nome': 2 };

function generateSales(): Sale[] {
  const r = rng(20261112);
  const weights = products.map((p) => (WEIGHT[p.category] ?? 1) * (BOOST[p.slug] ?? 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const pick = () => {
    let x = r() * total;
    for (let i = 0; i < products.length; i++) if ((x -= weights[i]!) <= 0) return products[i]!;
    return products[0]!;
  };
  const sales: Sale[] = [];
  let seq = 0;
  for (let back = HISTORY_DAYS; back >= 0; back--) {
    const t = 1 - back / HISTORY_DAYS; // cresce com o tempo
    const day = daysAgo(back);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    const n = Math.floor(r() * (1.2 + 2.6 * t) * (weekend ? 0.7 : 1));
    for (let k = 0; k < n; k++) {
      const items: SaleItem[] = [];
      const nItems = r() < 0.25 ? 2 : 1;
      for (let j = 0; j < nItems; j++) {
        const p = pick();
        const tierId: TierId | undefined = p.tiers ? (r() < 0.25 ? 'essencial' : r() < 0.75 ? 'padrao' : 'premium') : undefined;
        const tier = p.tiers?.find((x) => x.id === tierId);
        const petg = p.materials.some((m) => m.id === 'petg') && (p.materials.length === 1 || r() < (p.subcategory?.id === 'porta' ? 0.4 : 0.15));
        const material: Material = petg ? 'petg' : 'pla';
        const mat = p.materials.find((m) => m.id === material);
        const paletteId = p.palettes[Math.floor(r() * p.palettes.length)] as PaletteId;
        const quantity = p.kind === 'chaveiro' && r() < 0.3 ? 2 + Math.floor(r() * 2) : 1;
        const est = estimateFor(p, tierId, p.sizes[0]?.id);
        items.push({
          productId: p.id,
          title: p.title,
          category: p.category,
          ...(tierId ? { tierId } : {}),
          paletteId,
          material,
          quantity,
          unitPriceCents: p.basePriceCents + (tier?.priceDeltaCents ?? 0) + (mat?.priceDeltaCents ?? 0),
          ...est,
        });
      }
      const x = r();
      const status: OrderStatus =
        x < 0.03 ? 'cancelado' : back > 10 ? (back > 18 ? 'entregue' : 'enviado') : back > 6 ? 'imprimindo' : back > 2 ? 'fila' : 'pago';
      sales.push({ id: `hist_${++seq}`, date: ymd(day), status, items });
    }
  }
  return sales;
}

const PAID: OrderStatus[] = ['pago', 'fila', 'imprimindo', 'enviado', 'entregue', 'atrasado'];
const PRINTED: OrderStatus[] = ['imprimindo', 'enviado', 'entregue'];
const PENDING: OrderStatus[] = ['pago', 'fila', 'atrasado'];

// ---------- Compras de filamento (geradas a partir do consumo, para o estoque fechar com casos variados) ----------
const PRICE_PER_KG: Record<Material, number> = { pla: 9990, petg: 10990 };
/** Quanto do consumo cada cor+material comprou: >1 sobra, <1 fica curto (para a tela mostrar os 3 status). */
const COVER: Record<string, number> = {};

function usageOf(item: SaleItem, lossPct: number): Record<string, number> {
  const p = products.find((x) => x.id === item.productId)!;
  const split = colorSplit(p.kind, item.paletteId, item.grams * item.quantity * (1 + lossPct / 100));
  return split;
}

/** Consumo estimado (com perda) por "cor|material" das vendas com esses status, depois de `since`. */
function usageByKey(sales: Sale[], statuses: OrderStatus[], lossPct: number, since?: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sales) {
    if (!statuses.includes(s.status) || (since && s.date <= since)) continue;
    for (const it of s.items) for (const [c, g] of Object.entries(usageOf(it, lossPct))) out[`${c}|${it.material}`] = (out[`${c}|${it.material}`] ?? 0) + g;
  }
  return out;
}

function generatePurchases(sales: Sale[]): FilamentPurchase[] {
  const need = usageByKey(sales, [...PRINTED, ...PENDING, 'pago'], DEFAULT_SETTINGS.lossPct);
  const out: FilamentPurchase[] = [];
  let n = 0;
  for (const [key, grams] of Object.entries(need)) {
    const [colorId, material] = key.split('|') as [string, Material];
    const totalKg = Math.max(1, Math.round((grams * (COVER[key] ?? 1.5)) / 1000));
    // 3 compras: começo, meio e recente
    const parts = totalKg >= 3 ? [Math.ceil(totalKg * 0.5), Math.floor(totalKg * 0.3)] : [totalKg];
    const rest = totalKg - parts.reduce((a, b) => a + b, 0);
    if (rest > 0) parts.push(rest);
    const when = [HISTORY_DAYS, 60, 20];
    parts.forEach((kg, i) =>
      out.push({
        id: `cmp_${++n}`,
        date: ymd(daysAgo(when[i]!)),
        colorId,
        material,
        spools: kg,
        kgPerSpool: 1,
        totalCents: kg * PRICE_PER_KG[material],
        supplier: 'Fornecedor (exemplo)',
      }),
    );
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// ---------- Estado (em memória) ----------
const fresh = () => {
  const sales = generateSales();
  // Pesagem de exemplo (8 dias atrás) no preto PLA, deixando ~1 semana de estoque: mostra o "comprar em breve".
  const since = ymd(daysAgo(8));
  const key = 'preto|pla';
  const usedSince = usageByKey(sales, PRINTED, DEFAULT_SETTINGS.lossPct, since)[key] ?? 0;
  const pending = usageByKey(sales, PENDING, DEFAULT_SETTINGS.lossPct)[key] ?? 0;
  const daily = (usageByKey(sales, PRINTED, DEFAULT_SETTINGS.lossPct, ymd(daysAgo(30)))[key] ?? 0) / 30;
  // E no verde PLA, sobrando menos que os pedidos em aberto: mostra o "comprar agora".
  const vKey = 'verde|pla';
  const vSince = ymd(daysAgo(3));
  const vUsed = usageByKey(sales, PRINTED, DEFAULT_SETTINGS.lossPct, vSince)[vKey] ?? 0;
  const vPending = usageByKey(sales, PENDING, DEFAULT_SETTINGS.lossPct)[vKey] ?? 0;
  const adjustments: StockAdjustment[] = [
    { id: 'aj_exemplo', date: since, colorId: 'preto', material: 'pla', remainingG: Math.round(usedSince + pending + daily * 7), note: 'Pesagem de exemplo' },
    { id: 'aj_exemplo2', date: vSince, colorId: 'verde', material: 'pla', remainingG: Math.round(vUsed + vPending * 0.5), note: 'Pesagem de exemplo' },
  ];
  return { sales, purchases: generatePurchases(sales), adjustments, settings: { ...DEFAULT_SETTINGS } };
};
export const finance = fresh();
export function resetFinance() {
  Object.assign(finance, fresh());
}

// ---------- Relatório de vendas ----------
const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

function avgCentsPerKg(colorId: string, material: Material): number {
  const ps = finance.purchases.filter((p) => p.colorId === colorId && p.material === material);
  const kg = ps.reduce((a, p) => a + p.spools * p.kgPerSpool, 0);
  return kg ? Math.round(ps.reduce((a, p) => a + p.totalCents, 0) / kg) : finance.settings.defaultFilamentCentsPerKg;
}

function itemCost(it: SaleItem): number {
  const base = coresDaPaletaDoMock(it.paletteId).base;
  return priceFor({ grams: it.grams, hours: it.hours, filamentCentsPerKg: avgCentsPerKg(base, it.material) }, finance.settings).costCents * it.quantity;
}

const feesAndTaxOf = (revenue: number) => Math.round((revenue * (finance.settings.feesPct + finance.settings.taxPct)) / 100);

function totalsFor(from: string, to: string): SalesTotals {
  const sales = finance.sales.filter((s) => PAID.includes(s.status) && inRange(s.date, from, to));
  let revenue = 0;
  let pieces = 0;
  let cost = 0;
  for (const s of sales)
    for (const it of s.items) {
      revenue += it.unitPriceCents * it.quantity;
      pieces += it.quantity;
      cost += itemCost(it);
    }
  const purchases = finance.purchases.filter((p) => inRange(p.date, from, to)).reduce((a, p) => a + p.totalCents, 0);
  const feesAndTax = feesAndTaxOf(revenue);
  return {
    revenueCents: revenue,
    orders: sales.length,
    pieces,
    avgTicketCents: sales.length ? Math.round(revenue / sales.length) : 0,
    costCents: cost,
    feesAndTaxCents: feesAndTax,
    profitCents: revenue - cost - feesAndTax,
    purchasesCents: purchases,
  };
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
const daysBetween = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000);

export function salesReport(from: string, to: string): SalesReport {
  const len = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(from, -len);
  const sales = finance.sales.filter((s) => PAID.includes(s.status) && inRange(s.date, from, to));

  const byDay = new Map<string, { revenueCents: number; orders: number; pieces: number }>();
  for (let i = 0; i < len; i++) byDay.set(addDays(from, i), { revenueCents: 0, orders: 0, pieces: 0 });
  const byProduct = new Map<string, SalesReport['topProducts'][number]>();
  const byCat = new Map<CategoryId, { category: CategoryId; pieces: number; revenueCents: number }>();

  for (const s of sales) {
    const day = byDay.get(s.date)!;
    day.orders += 1;
    for (const it of s.items) {
      const value = it.unitPriceCents * it.quantity;
      day.revenueCents += value;
      day.pieces += it.quantity;
      const p = byProduct.get(it.productId) ?? { productId: it.productId, title: it.title, category: it.category, pieces: 0, revenueCents: 0, costCents: 0, profitCents: 0 };
      p.pieces += it.quantity;
      p.revenueCents += value;
      p.costCents += itemCost(it);
      byProduct.set(it.productId, p);
      const c = byCat.get(it.category) ?? { category: it.category, pieces: 0, revenueCents: 0 };
      c.pieces += it.quantity;
      c.revenueCents += value;
      byCat.set(it.category, c);
    }
  }

  return {
    period: { from, to },
    previous: { from: prevFrom, to: prevTo, totals: totalsFor(prevFrom, prevTo) },
    totals: totalsFor(from, to),
    series: [...byDay.entries()].map(([date, v]) => ({ date, ...v })),
    topProducts: [...byProduct.values()]
      .map((p) => ({ ...p, profitCents: p.revenueCents - p.costCents - feesAndTaxOf(p.revenueCents) }))
      .sort((a, b) => b.revenueCents - a.revenueCents)
      .slice(0, 10),
    byCategory: [...byCat.values()].sort((a, b) => b.revenueCents - a.revenueCents),
  };
}

/** Média de gramas por peça, por "cor|material", nas peças impressas que usam aquela cor. */
function gramsPerPiece(sales: Sale[], lossPct: number): Record<string, number> {
  const grams: Record<string, number> = {};
  const pieces: Record<string, number> = {};
  for (const s of sales) {
    if (!PRINTED.includes(s.status)) continue;
    for (const it of s.items)
      for (const [c, g] of Object.entries(usageOf(it, lossPct))) {
        const k = `${c}|${it.material}`;
        grams[k] = (grams[k] ?? 0) + g;
        pieces[k] = (pieces[k] ?? 0) + it.quantity;
      }
  }
  return Object.fromEntries(Object.keys(grams).map((k) => [k, grams[k]! / pieces[k]!]));
}

// ---------- Estoque estimado ----------
export function stockReport(): StockReport {
  const { settings } = finance;
  const keys = new Set<string>(finance.purchases.map((p) => `${p.colorId}|${p.material}`));
  const usage = (statuses: OrderStatus[], since?: string) => usageByKey(finance.sales, statuses, settings.lossPct, since);
  const pending = usage(PENDING);
  const perPiece = gramsPerPiece(finance.sales, settings.lossPct);
  const last30 = usage(PRINTED, ymd(daysAgo(30)));
  for (const k of Object.keys(pending)) keys.add(k);

  const lines: StockLine[] = [...keys].map((key) => {
    const [colorId, material] = key.split('|') as [string, Material];
    const adj = finance.adjustments.filter((a) => a.colorId === colorId && a.material === material).sort((a, b) => b.date.localeCompare(a.date))[0];
    const since = adj?.date;
    const purchases = finance.purchases.filter((p) => p.colorId === colorId && p.material === material);
    const purchasedG = purchases.filter((p) => !since || p.date > since).reduce((a, p) => a + p.spools * p.kgPerSpool * 1000, 0);
    const usedG = Math.round(usage(PRINTED, since)[key] ?? 0);
    const remainingG = Math.max(0, Math.round((adj?.remainingG ?? 0) + purchasedG - usedG));
    const avg = avgCentsPerKg(colorId, material);
    const pendingNeedG = Math.round(pending[key] ?? 0);
    const daily = (last30[key] ?? 0) / 30;
    const daysLeft = daily > 0 ? Math.max(0, Math.floor((remainingG - pendingNeedG) / daily)) : null;
    const status = remainingG < pendingNeedG ? 'comprar' : daysLeft !== null && daysLeft < settings.lowStockDays ? 'em_breve' : 'ok';
    const suggestedBuyKg = Math.max(0, Math.ceil((pendingNeedG + daily * 30 - remainingG) / 1000));
    const avgGramsPerPiece = perPiece[key] ? Math.round(perPiece[key]) : null;
    const piecesPossible = avgGramsPerPiece ? Math.max(0, Math.floor((remainingG - pendingNeedG) / avgGramsPerPiece)) : null;
    return {
      colorId,
      material,
      purchasedG,
      usedG,
      remainingG,
      ...(since ? { adjustedAt: since } : {}),
      avgCentsPerKg: avg,
      stockValueCents: Math.round((remainingG / 1000) * avg),
      usedLast30dG: Math.round(last30[key] ?? 0),
      pendingNeedG,
      daysLeft,
      avgGramsPerPiece,
      piecesPossible,
      status,
      suggestedBuyKg,
    } satisfies StockLine;
  });

  const order = { comprar: 0, em_breve: 1, ok: 2 } as const;
  lines.sort((a, b) => order[a.status] - order[b.status] || a.colorId.localeCompare(b.colorId) || a.material.localeCompare(b.material));
  const sum = (f: (l: StockLine) => number) => lines.reduce((a, l) => a + f(l), 0);
  return {
    lines,
    totals: {
      purchasedG: sum((l) => l.purchasedG),
      usedG: sum((l) => l.usedG),
      remainingG: sum((l) => l.remainingG),
      purchasedCents: finance.purchases.reduce((a, p) => a + p.totalCents, 0),
      stockValueCents: sum((l) => l.stockValueCents),
      pendingNeedG: sum((l) => l.pendingNeedG),
    },
  };
}
