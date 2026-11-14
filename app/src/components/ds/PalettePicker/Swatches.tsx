import type { Palette } from '@/api/types';
import { filVar } from '@/lib/palettes';
import styles from './PalettePicker.module.css';

/** As três cores da paleta (base, texto, borda) como três quadrados. Decorativo: o nome vem ao lado. */
export function Swatches({ palette, size = 14 }: { palette: Pick<Palette, 'base' | 'text' | 'accent'>; size?: number }) {
  return (
    <span className={styles.chips} aria-hidden="true">
      {[palette.base, palette.text, palette.accent].map((f, i) => (
        <span key={i} className={styles.chip} style={{ background: filVar(f), width: size, height: size }} />
      ))}
    </span>
  );
}
