import { useId } from 'react';
import { CARBON_CELL, CARBON_CELLS, CARBON_TILE, DIAMOND_FACETS, DIAMOND_TILE } from './textures';
import styles from './PlatePreview.module.css';

const LIGHT = 'var(--fil-branco)';
const DARK = 'var(--fil-preto)';

/**
 * Camada de textura da superfície (desenhada em SVG, por cima da cor da base e por baixo do texto).
 * Escala física: a placa retangular tem 240 mm; facetas e trama mantêm o tamanho real em qualquer formato.
 */
export function TextureLayer({ texture, aspectRatio }: { texture?: string; aspectRatio: number }) {
  const raw = useId();
  const id = `tx${raw.replace(/[^a-zA-Z0-9]/g, '')}`;
  if (texture !== 'diamante' && texture !== 'fibra-carbono') return null;

  // Formatos 1:1 têm 150 mm; o retangular, 240 mm.
  const w = aspectRatio >= 1.5 ? 240 : 150;
  const h = w / aspectRatio;

  return (
    <svg className={styles.texture} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        {texture === 'diamante' ? (
          <>
            <pattern id={`${id}p`} width={DIAMOND_TILE} height={DIAMOND_TILE} patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
              {DIAMOND_FACETS.map((f, i) => (
                <path
                  key={i}
                  d={f.d}
                  style={{
                    fill: f.shade > 0 ? LIGHT : DARK,
                    fillOpacity: f.shade > 0 ? f.shade * 0.32 : -f.shade * 0.3,
                    stroke: DARK,
                    strokeOpacity: 0.08,
                    strokeWidth: 0.25,
                  }}
                />
              ))}
            </pattern>
            <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0.25" style={{ stopColor: LIGHT, stopOpacity: 0 }} />
              <stop offset="0.48" style={{ stopColor: LIGHT, stopOpacity: 0.12 }} />
              <stop offset="0.7" style={{ stopColor: LIGHT, stopOpacity: 0 }} />
            </linearGradient>
          </>
        ) : (
          <>
            <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: LIGHT, stopOpacity: 0.13 }} />
              <stop offset="1" style={{ stopColor: LIGHT, stopOpacity: 0.04 }} />
            </linearGradient>
            <linearGradient id={`${id}d`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: DARK, stopOpacity: 0.3 }} />
              <stop offset="1" style={{ stopColor: DARK, stopOpacity: 0.18 }} />
            </linearGradient>
            <pattern id={`${id}p`} width={CARBON_TILE} height={CARBON_TILE} patternUnits="userSpaceOnUse">
              {CARBON_CELLS.map((c, i) => (
                <rect key={i} x={c.x} y={c.y} width={CARBON_CELL} height={CARBON_CELL} fill={`url(#${id}${c.light ? 'l' : 'd'})`} />
              ))}
            </pattern>
          </>
        )}
      </defs>
      <rect width={w} height={h} fill={`url(#${id}p)`} />
      {texture === 'diamante' && <rect width={w} height={h} fill={`url(#${id}s)`} />}
    </svg>
  );
}
