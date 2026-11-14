import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@/mocks/finance';
import { priceFor, roundTo90 } from './pricing';

const s = { ...DEFAULT_SETTINGS, energyCentsPerKwh: 100, printerWatts: 100, machineCentsPerHour: 50, laborCentsPerHour: 3000, laborMinutesPerPiece: 10, packagingCents: 300, lossPct: 10, feesPct: 5, taxPct: 5, marginPct: 40 };

describe('calculadora de preço', () => {
  it('soma os custos e aplica a margem sobre o preço de venda', () => {
    // 100 g a R$ 100/kg, 4 h
    const b = priceFor({ grams: 100, hours: 4, filamentCentsPerKg: 10000 }, s);
    expect(b.materialCents).toBe(1000); // 0,1 kg × R$ 100
    expect(b.energyCents).toBe(40); // 4 h × 0,1 kW × R$ 1
    expect(b.machineCents).toBe(200); // 4 h × R$ 0,50
    expect(b.lossCents).toBe(124); // 10% de 12,40
    expect(b.laborCents).toBe(500); // 10 min de R$ 30/h
    expect(b.costCents).toBe(1000 + 40 + 200 + 124 + 500 + 300);
    // preço = 21,64 / (1 − 0,50) = 43,28 → 43,90
    expect(b.priceCents).toBe(4328);
    expect(b.roundedPriceCents).toBe(4390);
    expect(b.profitCents).toBe(Math.round(4390 - 2164 - 4390 * 0.05 - 4390 * 0.05)); // 17,87
  });

  it('não calcula preço se taxas + impostos + margem ≥ 100%', () => {
    expect(priceFor({ grams: 10, hours: 1, filamentCentsPerKg: 10000 }, { ...s, marginPct: 90 }).priceCents).toBeNull();
  });

  it('arredonda para ,90 sempre para cima', () => {
    expect(roundTo90(4523)).toBe(4590);
    expect(roundTo90(4590)).toBe(4590);
    expect(roundTo90(4595)).toBe(4690);
  });
});
