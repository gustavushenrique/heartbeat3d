import { useId, type ReactNode } from 'react';
import styles from './OptionGroup.module.css';

export interface Option<T extends string> {
  value: T;
  label: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  disabled?: boolean;
}

export interface OptionGroupProps<T extends string> {
  legend: ReactNode;
  /** Esconde a legenda visualmente (continua para leitor de tela). */
  hideLegend?: boolean;
  options: Option<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  /** pill = tamanho/material · card = frete/pagamento (com bolinha de rádio) */
  variant?: 'pill' | 'card';
  layout?: 'row' | 'column' | 'grid';
  name?: string;
  error?: string;
}

/** Grupo de rádio nativo estilizado. Selecionado = borda ink 2px + surface-sunken, nunca verde. */
export function OptionGroup<T extends string>({
  legend,
  hideLegend,
  options,
  value,
  onChange,
  variant = 'pill',
  layout = 'row',
  name,
  error,
}: OptionGroupProps<T>) {
  const auto = useId();
  const groupName = name ?? auto;
  const errId = `${groupName}-err`;
  return (
    <fieldset className={styles.fieldset} aria-describedby={error ? errId : undefined}>
      <legend className={hideLegend ? 'visually-hidden' : styles.legend}>{legend}</legend>
      <div className={[styles.options, styles[layout]].join(' ')}>
        {options.map((o) => (
          <label key={o.value} className={[styles.option, styles[variant], o.disabled && styles.disabled].filter(Boolean).join(' ')}>
            <input
              type="radio"
              name={groupName}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className={styles.radio}
            />
            {variant === 'card' && <span className={styles.dot} aria-hidden="true" />}
            <span className={styles.text}>
              <span className={styles.label}>{o.label}</span>
              {o.detail && <span className={styles.detail}>{o.detail}</span>}
            </span>
            {o.aside && <span className={styles.aside}>{o.aside}</span>}
          </label>
        ))}
      </div>
      {error && (
        <p id={errId} className={styles.error} role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
