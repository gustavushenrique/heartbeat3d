import type { Personalizacao, TipoDeProduto } from '@/api/endpoints';
import type { CartItemInput, Material, PaletteId, PlateBuild } from '@/api/types';
import type { PlateColors, PlateShapeView } from '@/components/ds/PlatePreview/PlatePreview';

/** O que a tela precisa para desenhar uma placa montada sem buscar as opções de novo. */
export interface BuildView {
  colors: PlateColors;
  shape: PlateShapeView;
  texture: string;
  variant: string;
}

/** Item do carrinho: o que o servidor precisa (CartItemInput) + o que a tela mostra. */
export interface CartItem extends CartItemInput {
  key: string;
  slug: string;
  title: string;
  /** Tipo mostrado acima do título ("Placa de porta", "Kit"). */
  typeLabel: string;
  /** Nome da opção escolhida (tamanho ou nível) ou a descrição da placa montada. */
  sizeLabel: string;
  /** Estimativa. Quem calcula o valor final é o servidor. */
  unitPriceCents: number;
  /** Linhas do modelo, sem o texto do cliente. */
  baseLines: string[];
  personalization?: Personalizacao;
  maxChars?: number;
  productionDays: number;
  /** Acabamento fixo do modelo do catálogo (só exibição). */
  finish?: { slug: string; nome: string } | null;
  kind?: TipoDeProduto;
  art?: string | null;
  /** Nível escolhido (Essencial, Padrão, Premium), quando a opção é de nível. */
  tierLabel?: string;
  buildView?: BuildView;
}

export type NewCartItem = Omit<CartItem, 'key' | 'quantity'> & { quantity?: number };

export const MAX_QTY = 99;

export function itemKey(i: { productId: string; paletteId?: PaletteId; optionId: string; materialId: Material; customText?: string; kitId?: string; build?: PlateBuild }) {
  const b = i.build;
  const build = b ? [b.shapeId, b.textureId, b.baseColor, b.textColor, b.accentColor, b.phraseId, ...(b.customLines ?? [])].join(',') : '';
  return [i.productId, i.paletteId ?? '', i.optionId, i.materialId, i.kitId ?? '', (i.customText ?? '').trim(), build].join('|');
}

const clampQty = (n: number) => Math.max(1, Math.min(MAX_QTY, Math.floor(n)));

/** Mesma variação (produto, paleta, opção, material e texto) soma quantidade. */
export function addItem(items: CartItem[], input: NewCartItem): CartItem[] {
  const customText = input.customText?.trim() || undefined;
  const key = itemKey({ ...input, customText });
  const qty = clampQty(input.quantity ?? 1);
  const existing = items.find((i) => i.key === key);
  if (existing) return items.map((i) => (i.key === key ? { ...i, quantity: clampQty(i.quantity + qty) } : i));
  return [...items, { ...input, customText, key, quantity: qty }];
}

export function setQuantity(items: CartItem[], key: string, quantity: number): CartItem[] {
  if (quantity <= 0) return removeItem(items, key);
  return items.map((i) => (i.key === key ? { ...i, quantity: clampQty(quantity) } : i));
}

export function removeItem(items: CartItem[], key: string): CartItem[] {
  return items.filter((i) => i.key !== key);
}

/** Troca o texto personalizado. Se virar igual a outro item, os dois se juntam. */
export function updateCustomText(items: CartItem[], key: string, text: string): CartItem[] {
  const item = items.find((i) => i.key === key);
  if (!item) return items;
  const rest = removeItem(items, key);
  const { key: _k, ...data } = item;
  void _k;
  const merged = addItem(rest, { ...data, customText: text });
  // mantém a posição original na lista
  const newKey = itemKey({ ...item, customText: text.trim() || undefined });
  const idx = items.findIndex((i) => i.key === key);
  const moved = merged.find((i) => i.key === newKey)!;
  const others = merged.filter((i) => i.key !== newKey);
  others.splice(Math.min(idx, others.length), 0, moved);
  return others;
}

export const countItems = (items: CartItem[]) => items.reduce((n, i) => n + i.quantity, 0);
export const subtotalCents = (items: CartItem[]) => items.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
export const maxProductionDays = (items: CartItem[]) => items.reduce((m, i) => Math.max(m, i.productionDays), 0);

export const toInput = (i: CartItem): CartItemInput => ({
  productId: i.productId,
  ...(i.paletteId ? { paletteId: i.paletteId } : {}),
  ...(i.build ? { build: i.build } : {}),
  ...(i.kitId ? { kitId: i.kitId } : {}),
  optionId: i.optionId,
  materialId: i.materialId,
  quantity: i.quantity,
  ...(i.customText ? { customText: i.customText } : {}),
});
