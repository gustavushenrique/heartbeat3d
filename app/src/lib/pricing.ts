import type { CostSettings } from '@/api/types';

/** O que muda de peça para peça. O resto vem dos parâmetros salvos (CostSettings). */
export interface PieceInput {
  grams: number;
  hours: number;
  /** Preço do filamento em centavos por kg. */
  filamentCentsPerKg: number;
}

export interface PriceBreakdown {
  materialCents: number;
  energyCents: number;
  machineCents: number;
  lossCents: number;
  laborCents: number;
  packagingCents: number;
  /** Custo para produzir uma peça. */
  costCents: number;
  /** Preço que cobre custo + taxas + impostos + margem. Null se taxas + impostos + margem ≥ 100%. */
  priceCents: number | null;
  /** Preço arredondado para cima terminando em ,90. */
  roundedPriceCents: number | null;
  feesCents: number;
  taxCents: number;
  profitCents: number;
  /** Margem real com o preço arredondado (%). */
  effectiveMarginPct: number | null;
}

const r = (n: number) => Math.round(n);

/** Arredonda para cima até o próximo ,90 (ex.: 45,23 → 45,90; 45,95 → 46,90). */
export function roundTo90(cents: number): number {
  return Math.ceil((cents + 10) / 100) * 100 - 10;
}

/**
 * Estimativa de preço de uma peça impressa em 3D.
 * custo = material + energia + máquina + perda (% sobre os três) + mão de obra + embalagem
 * preço = custo ÷ (1 − (taxas + impostos + margem)%)  → margem calculada sobre o preço de venda.
 */
export function priceFor(p: PieceInput, s: CostSettings): PriceBreakdown {
  const material = (Math.max(0, p.grams) / 1000) * p.filamentCentsPerKg;
  const energy = Math.max(0, p.hours) * (s.printerWatts / 1000) * s.energyCentsPerKwh;
  const machine = Math.max(0, p.hours) * s.machineCentsPerHour;
  const loss = (material + energy + machine) * (s.lossPct / 100);
  const labor = (s.laborMinutesPerPiece / 60) * s.laborCentsPerHour;
  const cost = material + energy + machine + loss + labor + s.packagingCents;

  const pct = s.feesPct + s.taxPct + s.marginPct;
  const price = pct < 100 ? cost / (1 - pct / 100) : null;
  const rounded = price === null ? null : roundTo90(r(price));
  const base = rounded ?? 0;
  const fees = base * (s.feesPct / 100);
  const tax = base * (s.taxPct / 100);
  const profit = base - cost - fees - tax;

  return {
    materialCents: r(material),
    energyCents: r(energy),
    machineCents: r(machine),
    lossCents: r(loss),
    laborCents: r(labor),
    packagingCents: r(s.packagingCents),
    costCents: r(cost),
    priceCents: price === null ? null : r(price),
    roundedPriceCents: rounded,
    feesCents: r(fees),
    taxCents: r(tax),
    profitCents: r(profit),
    effectiveMarginPct: rounded ? Math.round((profit / rounded) * 1000) / 10 : null,
  };
}

/** Só o custo de produção (usado no custo estimado dos relatórios). */
export const productionCostCents = (p: PieceInput, s: CostSettings) => priceFor(p, s).costCents;
