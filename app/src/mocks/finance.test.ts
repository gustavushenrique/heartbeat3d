import { describe, expect, it } from 'vitest';
import * as api from '@/api/endpoints';
import { daysAgo, ymd } from './finance';

describe('financeiro (MSW)', () => {
  it('relatório de vendas: totais, série diária, ranking e período anterior', async () => {
    const r = await api.getSalesReport(ymd(daysAgo(29)), ymd(daysAgo(0)));
    expect(r.series).toHaveLength(30);
    expect(r.totals.revenueCents).toBe(r.series.reduce((a, d) => a + d.revenueCents, 0));
    expect(r.totals.pieces).toBeGreaterThan(0);
    expect(r.totals.profitCents).toBe(r.totals.revenueCents - r.totals.costCents - r.totals.feesAndTaxCents);
    expect(r.topProducts[0]!.revenueCents).toBeGreaterThanOrEqual(r.topProducts[1]!.revenueCents);
    expect(r.byCategory.reduce((a, c) => a + c.revenueCents, 0)).toBe(r.totals.revenueCents);
    expect(r.previous.to).toBe(ymd(daysAgo(30)));
    await expect(api.getSalesReport('2026-12-01', '2026-11-01')).rejects.toMatchObject({ status: 422 });
  });

  it('estoque estimado: status variados, compra e pesagem mudam o saldo', async () => {
    const st = await api.getStock();
    const statuses = new Set(st.lines.map((l) => l.status));
    // previsão de peças: (sobra − pedidos em aberto) ÷ média por peça
    for (const l of st.lines.filter((x) => x.avgGramsPerPiece))
      expect(l.piecesPossible).toBe(Math.max(0, Math.floor((l.remainingG - l.pendingNeedG) / l.avgGramsPerPiece!)));
    expect(statuses.size).toBeGreaterThan(1);
    const line = st.lines[0]!;
    await api.addPurchase({ date: ymd(daysAgo(0)), colorId: line.colorId, material: line.material, spools: 2, kgPerSpool: 1, totalCents: 19980 });
    const after = (await api.getStock()).lines.find((l) => l.colorId === line.colorId && l.material === line.material)!;
    expect(after.remainingG).toBe(line.remainingG + 2000);

    await api.addStockAdjustment({ date: ymd(daysAgo(0)), colorId: line.colorId, material: line.material, remainingG: 750 });
    const weighed = (await api.getStock()).lines.find((l) => l.colorId === line.colorId && l.material === line.material)!;
    expect(weighed.remainingG).toBe(750);
    expect(weighed.adjustedAt).toBe(ymd(daysAgo(0)));
  });

  it('parâmetros de custo: salva e valida a soma das porcentagens', async () => {
    const s = await api.getCostSettings();
    expect((await api.saveCostSettings({ ...s, marginPct: 40 })).marginPct).toBe(40);
    await expect(api.saveCostSettings({ ...s, marginPct: 95 })).rejects.toMatchObject({ status: 422 });
  });
});
