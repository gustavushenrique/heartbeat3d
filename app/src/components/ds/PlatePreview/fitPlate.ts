import type { PlateShapeView } from './PlatePreview';

export const RECT: PlateShapeView = { aspectRatio: 2, rounded: false };

// Medidas em cqi (% da largura da placa). JetBrains Mono: avanço ≈ 0,6 em.
const CHAR_W = 0.6;
const LINE_H = 1.36;
const FIRST = 1.15;

/** Maior fonte que cabe na placa (largura e altura), com teto por formato. */
export function fitPlate(lines: string[], shape: PlateShapeView) {
  const height = 100 / shape.aspectRatio;
  const padX = shape.rounded ? 17 : 7.4;
  const padY = shape.rounded ? height * 0.17 : Math.min(5.5, height * 0.08);
  const availW = 100 - 2 * padX;
  const availH = height - 2 * padY;
  const widest = Math.max(1, ...lines.map((l, i) => Math.max(l.length, 1) * CHAR_W * (i === 0 ? FIRST : 1)));
  const tall = Math.max(1, lines.reduce((s, _, i) => s + LINE_H * (i === 0 ? FIRST : 1), 0));
  const cap = shape.aspectRatio >= 1.5 ? 7 : 10;
  return { font: Math.min(cap, availW / widest, availH / tall), padX, padY };
}

