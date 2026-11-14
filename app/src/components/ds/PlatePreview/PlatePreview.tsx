import type { CSSProperties } from 'react';
import type { Filament } from '@/api/types';
import { filVar } from '@/lib/palettes';
import { fitPlate, RECT } from './fitPlate';
import { TextureLayer } from './TextureLayer';
import styles from './PlatePreview.module.css';

/** Cores da placa: uma paleta do catálogo (Palette) ou cores livres do montador. */
export interface PlateColors {
  name: string;
  base: Filament;
  text: Filament;
  accent: Filament;
  /** Cor da 1ª linha. */
  highlight: Filament;
}

export interface PlateShapeView {
  aspectRatio: number;
  rounded: boolean;
}

export interface PlatePreviewProps {
  /** Sem cores, desenha um esqueleto neutro. */
  palette?: PlateColors;
  lines: string[];
  /** lg = página de produto · md = card · sm = carrinho · xs = miniatura do resumo */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Padrão: retangular 2:1 (placa de porta 24 × 12 cm). */
  shape?: PlateShapeView;
  /** id da textura (lisa, texturizada, fibra-carbono, diamante). Sem textura = cor chapada. */
  texture?: string;
  /** Sem a moldura cinza em volta (área de preview). */
  bare?: boolean;
  className?: string;
}

/**
 * Render esquemático da placa física (impressa de cabeça para baixo: texto e borda rentes, sem relevo).
 * A 1ª linha usa a cor de destaque. É prévia de cor e texto, não foto.
 */
export function PlatePreview({ palette, lines, size = 'md', shape = RECT, texture, bare, className }: PlatePreviewProps) {
  const fit = fitPlate(lines, shape);
  const style = {
    aspectRatio: String(shape.aspectRatio),
    '--plate-font': `${fit.font.toFixed(2)}cqi`,
    '--plate-pad': `${fit.padY.toFixed(2)}cqi ${fit.padX.toFixed(2)}cqi`,
    ...(palette
      ? {
          '--plate-base': filVar(palette.base),
          '--plate-text': filVar(palette.text),
          '--plate-accent': filVar(palette.accent),
          '--plate-first': filVar(palette.highlight),
        }
      : {}),
  } as CSSProperties;

  const label = palette ? `Prévia da placa (${palette.name}): ${lines.join(' / ')}` : 'Prévia da placa carregando';

  const plate = (
    <div
      className={[styles.plate, styles[size], shape.rounded && styles.rounded, shape.aspectRatio < 1.5 && styles.centered, !palette && styles.skeleton, bare && className]
        .filter(Boolean)
        .join(' ')}
      style={style}
      data-texture={palette ? texture : undefined}
      data-base={palette?.base}
      role="img"
      aria-label={label}
    >
      {palette && <TextureLayer texture={texture} aspectRatio={shape.aspectRatio} />}
      <div className={styles.inner}>
        {lines.map((l, i) => (
          <div key={i} className={i === 0 ? `${styles.line} ${styles.first}` : styles.line}>
            {l || ' '}
          </div>
        ))}
      </div>
    </div>
  );

  return bare ? plate : <div className={[styles.wrap, size === 'lg' && styles.wrapLg, className].filter(Boolean).join(' ')}>{plate}</div>;
}
