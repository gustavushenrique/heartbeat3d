import type { CarrinhoCalculado, Paleta } from '@/api/endpoints';
import type { ProductVisualProps, SummaryItem } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { materialShort } from '@/lib/labels';
import { coresDaPaleta } from '@/lib/palettes';
import { applyCustomText } from '@/lib/personalization';
import type { CartItem } from './rules';

export function lineVariant(i: CartItem, palettes: Map<string, Paleta>) {
  if (i.buildView) return i.buildView.variant;
  if (i.kitId) return [i.sizeLabel, (i.paletteId && palettes.get(i.paletteId)?.nome) ?? ''].filter(Boolean).join(' · ');
  const size = i.sizeLabel.split('·')[0]?.trim() ?? i.sizeLabel;
  return [i.tierLabel, (i.paletteId && palettes.get(i.paletteId)?.nome) ?? i.paletteId, i.kind === 'ACESSORIO' ? undefined : size, materialShort[i.materialId], i.finish?.nome]
    .filter(Boolean)
    .join(' · ');
}

export const linePreview = (i: CartItem) => applyCustomText(i.baseLines, i.personalization, i.customText ?? '');

/** Props do ProductVisual para a linha (placa, chaveiro, acessório ou placa montada). */
export function linePlate(i: CartItem, palettes: Map<string, Paleta>): Omit<ProductVisualProps, 'size'> {
  if (i.buildView) return { palette: i.buildView.colors, shape: i.buildView.shape, texture: i.buildView.texture, lines: i.baseLines };
  const paleta = i.paletteId ? palettes.get(i.paletteId) : undefined;
  return { kind: i.kind, art: i.art ?? undefined, palette: paleta ? coresDaPaleta(paleta) : undefined, texture: i.finish?.slug, lines: linePreview(i) };
}

/** Itens do resumo. Com o cálculo do servidor, o preço é o dele (RN-070); sem, a estimativa. */
export function toSummaryItems(items: CartItem[], palettes: Map<string, Paleta>, calculo?: CarrinhoCalculado): SummaryItem[] {
  return items.map((i, n) => ({
    key: i.key,
    title: i.title,
    variant: lineVariant(i, palettes),
    price: formatMoney(calculo?.itens.find((x) => x.indice === n)?.total_centavos ?? i.unitPriceCents * i.quantity),
    qty: i.quantity,
    ...linePlate(i, palettes),
    custom: i.customText,
  }));
}
