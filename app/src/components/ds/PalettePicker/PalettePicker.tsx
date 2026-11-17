import { useId } from 'react';
import type { Paleta } from '@/api/endpoints';
import { coresDaPaleta } from '@/lib/palettes';
import { Swatches } from './Swatches';
import styles from './PalettePicker.module.css';

export interface PalettePickerProps {
  /** Paletas que o servidor oferece para o produto (RN-038). */
  palettes: Paleta[];
  /** Slug da paleta escolhida. */
  value: string;
  onChange: (slug: string) => void;
  label?: string;
}

/** Grupo de rádio nativo: setas do teclado funcionam sozinhas. Selecionada = borda ink 2px + surface-sunken. */
export function PalettePicker({ palettes, value, onChange, label = 'Paleta de cores' }: PalettePickerProps) {
  const name = useId();
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{label}</legend>
      <div className={styles.options}>
        {palettes.map((p) => (
          <label key={p.slug} className={styles.swatch}>
            <input
              type="radio"
              name={name}
              value={p.slug}
              checked={value === p.slug}
              onChange={() => onChange(p.slug)}
              className={styles.radio}
            />
            <Swatches palette={coresDaPaleta(p)} />
            {p.nome}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
