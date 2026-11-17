import { describe, expect, it } from 'vitest';
import { addItem, countItems, removeItem, setQuantity, subtotalCents, updateCustomText, type NewCartItem } from './rules';
import { CART_KEY, useCart } from './store';

const base: NewCartItem = {
  productId: '019b0000-0000-7000-8000-000000000101',
  slug: 'http-200-ok',
  title: 'HTTP/1.1 200 OK',
  typeLabel: 'Placa de porta',
  paletteId: 'deep',
  optionId: '019b0000-0000-7000-8000-000000000201',
  sizeLabel: '24 × 12 cm · porta',
  materialId: 'petg',
  unitPriceCents: 10990,
  baseLines: ['HTTP/1.1 200 OK', 'Location: /sala'],
  productionDays: 5,
};

describe('regras do carrinho', () => {
  it('mesma variação soma quantidade; variação diferente vira outra linha', () => {
    let items = addItem([], base);
    items = addItem(items, { ...base, quantity: 2 });
    expect(items).toHaveLength(1);
    expect(items[0]!.quantity).toBe(3);

    items = addItem(items, { ...base, paletteId: 'dark' });
    items = addItem(items, { ...base, customText: 'Location: /quarto' });
    expect(items).toHaveLength(3);
    expect(countItems(items)).toBe(5);
    expect(subtotalCents(items)).toBe(5 * 10990);
  });

  it('texto com espaços nas pontas é a mesma variação', () => {
    const items = addItem(addItem([], { ...base, customText: 'ana' }), { ...base, customText: '  ana ' });
    expect(items).toHaveLength(1);
  });

  it('remove e zera', () => {
    let items = addItem(addItem([], base), { ...base, paletteId: 'dark' });
    items = removeItem(items, items[0]!.key);
    expect(items).toHaveLength(1);
    items = setQuantity(items, items[0]!.key, 0);
    expect(items).toHaveLength(0);
  });

  it('editar o texto mantém a posição e junta com linha igual', () => {
    let items = addItem(addItem(addItem([], { ...base, customText: 'a' }), { ...base, customText: 'b' }), { ...base, paletteId: 'dark' });
    items = updateCustomText(items, items[0]!.key, 'c');
    expect(items.map((i) => i.customText)).toEqual(['c', 'b', undefined]);
    items = updateCustomText(items, items[0]!.key, 'b');
    expect(items).toHaveLength(2);
    expect(items.find((i) => i.customText === 'b')!.quantity).toBe(2);
  });

  it('descarta o carrinho salvo antes do catálogo real, porque aponta para produtos do mock', async () => {
    localStorage.setItem(CART_KEY, JSON.stringify({ state: { items: [{ ...base, productId: 'prd_http-200', sizeId: 'g', key: 'antigo', quantity: 1 }] }, version: 1 }));
    await useCart.persist.rehydrate();
    expect(useCart.getState().items).toEqual([]);
  });

  it('persiste no localStorage', () => {
    useCart.getState().add(base);
    const saved = JSON.parse(localStorage.getItem(CART_KEY) ?? '{}') as { state: { items: unknown[] } };
    expect(saved.state.items).toHaveLength(1);
  });
});
