import { useId } from 'react';
import type { Cor } from '@/api/endpoints';
import { filVar } from '@/lib/palettes';
import { Icon } from '../Icon/Icon';
import styles from './FilamentPicker.module.css';

export interface FilamentPickerProps {
  legend: string;
  filaments: Cor[];
  /** Slug da cor escolhida. */
  value: string;
  onChange: (slug: string) => void;
  /** Mensagem embaixo do grupo (erro bloqueia; aviso só informa). */
  message?: { level: 'error' | 'warn'; text: string };
}

/** Grupo de rádio com amostra da cor do filamento + nome. Selecionado = borda ink 2px + surface-sunken. */
export function FilamentPicker({ legend, filaments, value, onChange, message }: FilamentPickerProps) {
  const name = useId();
  const msgId = `${name}-msg`;
  return (
    <fieldset className={styles.fieldset} aria-describedby={message ? msgId : undefined}>
      <legend className={styles.legend}>{legend}</legend>
      <div className={styles.options}>
        {filaments.map((f) => (
          <label key={f.slug} className={styles.option}>
            <input type="radio" name={name} value={f.slug} checked={value === f.slug} onChange={() => onChange(f.slug)} className={styles.radio} />
            <span className={styles.dot} style={{ background: filVar(f.slug) }} aria-hidden="true" />
            {f.nome}
          </label>
        ))}
      </div>
      {message && (
        <p id={msgId} className={message.level === 'error' ? styles.error : styles.warn} role={message.level === 'error' ? 'alert' : undefined}>
          <Icon name={message.level === 'error' ? 'alert' : 'info'} size={14} />
          {message.text}
        </p>
      )}
    </fieldset>
  );
}
