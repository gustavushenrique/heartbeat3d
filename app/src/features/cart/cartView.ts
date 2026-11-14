import type { Palette, PaletteId } from '@/api/types';
import type { ProductVisualProps, SummaryItem } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { materialShort } from '@/lib/labels';
import { applyCustomText } from '@/lib/personalization';
import type { CartItem } from './rules';

export function lineVariant(i: CartItem, palettes: Map<PaletteId, Palette>) {
  if (i.buildView) return i.buildView.variant;
  if (i.kitId) return [i.sizeLabel, (i.paletteId && palettes.get(i.paletteId)?.name) ?? ''].filter(Boolean).join(' · ');
  const size = i.sizeLabel.split('·')[0]?.trim() ?? i.sizeLabel;
  return [i.tierLabel, (i.paletteId && palettes.get(i.paletteId)?.name) ?? i.paletteId, i.kind === 'acessorio' ? undefined : size, materialShort[i.materialId], i.finish?.name]
    .filter(Boolean)
    .join(' · ');
}

export const linePreview = (i: CartItem) => applyCustomText(i.baseLines, i.personalization, i.customText ?? '');

/** Props do ProductVisual para a linha (placa, chaveiro, acessório ou placa montada). */
export function linePlate(i: CartItem, palettes: Map<PaletteId, Palette>): Omit<ProductVisualProps, 'size'> {
  if (i.buildView) return { palette: i.buildView.colors, shape: i.buildView.shape, texture: i.buildView.texture, lines: i.baseLines };
  return { kind: i.kind, art: i.art, palette: i.paletteId ? palettes.get(i.paletteId) : undefined, texture: i.finish?.id, lines: linePreview(i) };
}

export function toSummaryItems(items: CartItem[], palettes: Map<PaletteId, Palette>): SummaryItem[] {
  return items.map((i) => ({
    key: i.key,
    title: i.title,
    variant: lineVariant(i, palettes),
    price: formatMoney(i.unitPriceCents * i.quantity),
    qty: i.quantity,
    ...linePlate(i, palettes),
    custom: i.customText,
  }));
}
