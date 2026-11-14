import { describe, expect, it } from 'vitest';
import { formatDate, formatMoney } from './format';

describe('formatação', () => {
  it('centavos → BRL', () => {
    expect(formatMoney(4990).replace(/\s/g, ' ')).toBe('R$ 49,90');
    expect(formatMoney(0).replace(/\s/g, ' ')).toBe('R$ 0,00');
  });

  it('data YYYY-MM-DD não volta um dia no fuso de SP', () => {
    expect(formatDate('2026-11-18')).toBe('18/11/2026');
  });
});
