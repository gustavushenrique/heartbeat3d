import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { Icon } from '../Icon/Icon';
import styles from './TextField.module.css';

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  /** Texto à direita na linha de ajuda (ex.: contador). */
  meta?: ReactNode;
  /** Fonte mono no valor (CEP, CPF, texto da placa). */
  mono?: boolean;
  hideLabel?: boolean;
}

/** Input com <label> sempre ligado, ajuda e erro em aria-describedby. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, meta, mono, hideLabel, id, className, ...rest },
  ref,
) {
  const auto = useId();
  const inputId = id ?? auto;
  const metaId = `${inputId}-meta`;
  const hasMeta = !!(hint || error || meta);
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        className={[styles.input, mono && styles.mono].filter(Boolean).join(' ')}
        aria-invalid={error ? true : undefined}
        aria-describedby={hasMeta ? metaId : undefined}
        {...rest}
      />
      {hasMeta && (
        <div className={styles.meta} id={metaId}>
          {error ? (
            <span className={styles.error}>
              <Icon name="alert" size={14} />
              {error}
            </span>
          ) : (
            <span>{hint}</span>
          )}
          {meta && <span className={styles.count}>{meta}</span>}
        </div>
      )}
    </div>
  );
});
