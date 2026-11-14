import type { Filament } from '@/api/types';

/** Lê o hex do token --fil-* aplicado na página (fonte da verdade: tokens.css). */
export function filamentHex(f: Filament): string | null {
  if (typeof document === 'undefined') return null;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--fil-${f}`).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : null;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG entre dois hex. */
export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Contraste entre dois filamentos, ou null se os tokens não estiverem disponíveis (ex.: testes). */
export function filamentContrast(a: Filament, b: Filament): number | null {
  const ha = filamentHex(a);
  const hb = filamentHex(b);
  return ha && hb ? contrastRatio(ha, hb) : null;
}
