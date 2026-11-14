import { useId } from 'react';
import type { Palette, PaletteId } from '@/api/types';
import { Swatches } from './Swatches';
import styles from './PalettePicker.module.css';

export interface PalettePickerProps {
  /** Lista vinda de /api/palettes (já filtrada para o produto). */
  palettes: Palette[];
  value: PaletteId;
  onChange: (id: PaletteId) => void;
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
          <label key={p.id} className={styles.swatch}>
            <input
              type="radio"
              name={name}
              value={p.id}
              checked={value === p.id}
              onChange={() => onChange(p.id)}
              className={styles.radio}
            />
            <Swatches palette={p} />
            {p.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
