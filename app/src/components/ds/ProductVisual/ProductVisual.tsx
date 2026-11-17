import type { CSSProperties } from 'react';
import type { TipoDeProduto } from '@/api/endpoints';
import { filVar } from '@/lib/palettes';
import { PlatePreview, type PlateColors, type PlateShapeView } from '../PlatePreview/PlatePreview';
import { ARTS } from './arts';
import styles from './ProductVisual.module.css';

export interface ProductVisualProps {
  kind?: TipoDeProduto;
  /** Ilustração do acessório (chave em ARTS). */
  art?: string;
  palette?: PlateColors;
  lines: string[];
  shape?: PlateShapeView;
  texture?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Sem a moldura cinza (área de preview). */
  bare?: boolean;
  className?: string;
  label?: string;
}

/** Desenha o produto conforme o tipo: placa, chaveiro (placa pequena com argola) ou acessório (ilustração). */
export function ProductVisual({ kind = 'PLACA', art, palette, lines, shape, texture, size = 'md', bare, className, label }: ProductVisualProps) {
  if (kind === 'PLACA') return <PlatePreview palette={palette} lines={lines} shape={shape} texture={texture} size={size} bare={bare} className={className} />;

  const inner = kind === 'CHAVEIRO' ? <Keychain palette={palette} lines={lines} texture={texture} size={size} /> : <Art art={art} palette={palette} size={size} label={label} />;
  if (bare) return <div className={[styles.bare, className].filter(Boolean).join(' ')}>{inner}</div>;
  return <div className={[styles.wrap, size === 'lg' && styles.wrapLg, className].filter(Boolean).join(' ')}>{inner}</div>;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const KEY_SHAPE: PlateShapeView = { aspectRatio: 2.2, rounded: false };

function Keychain({ palette, lines, texture, size }: { palette?: PlateColors; lines: string[]; texture?: string; size: string }) {
  const vars = palette ? ({ '--k-base': filVar(palette.base), '--k-accent': filVar(palette.accent) } as CSSProperties) : undefined;
  return (
    <div className={`${styles.keychain} ${styles[`key${cap(size)}`]}`} style={vars}>
      {/* argola + aba com furo (decorativos) */}
      <svg className={styles.ring} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
        <circle cx="24" cy="30" r="18" className={styles.ringMetal} />
        <circle cx="46" cy="30" r="11" className={palette ? styles.tab : styles.tabEmpty} />
        <circle cx="46" cy="30" r="4.5" className={styles.hole} />
      </svg>
      <div className={styles.keyPlate}>
        <PlatePreview bare size="sm" palette={palette} lines={lines} shape={KEY_SHAPE} texture={texture} />
      </div>
    </div>
  );
}

function Art({ art, palette, size, label }: { art?: string; palette?: PlateColors; size: string; label?: string }) {
  const vars = palette ? ({ '--art-base': filVar(palette.base), '--art-accent': filVar(palette.accent) } as CSSProperties) : undefined;
  const drawing = art ? ARTS[art] : undefined;
  return (
    <svg
      viewBox="0 0 200 120"
      className={[styles.art, styles[`art${cap(size)}`], !palette && styles.artEmpty].filter(Boolean).join(' ')}
      style={vars}
      role="img"
      aria-label={label ?? (palette ? `Ilustração do produto, cores ${palette.name}` : 'Ilustração do produto')}
    >
      <line x1="16" y1="108.5" x2="184" y2="108.5" className={styles.floor} />
      {drawing ?? <rect className="p" x="70" y="60" width="60" height="48" rx="6" />}
    </svg>
  );
}
