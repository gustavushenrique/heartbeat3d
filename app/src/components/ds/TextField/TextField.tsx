import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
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

/**
 * Input com <label> sempre ligado, ajuda e erro em aria-describedby. Campo de senha ganha o botão
 * de mostrar o que foi digitado: quem digita no celular confere a senha antes de enviar.
 */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, meta, mono, hideLabel, id, className, type, ...rest },
  ref,
) {
  const auto = useId();
  const senha = type === 'password';
  const [mostrando, setMostrando] = useState(false);
  const inputId = id ?? auto;
  const metaId = `${inputId}-meta`;
  const hasMeta = !!(hint || error || meta);
  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
      </label>
      <div className={senha ? styles.comBotao : undefined}>
        <input
          ref={ref}
          id={inputId}
          type={senha && mostrando ? 'text' : type}
          className={[styles.input, mono && styles.mono, senha && styles.inputDeSenha].filter(Boolean).join(' ')}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMeta ? metaId : undefined}
          {...rest}
        />
        {senha && (
          <button
            type="button"
            className={styles.mostrar}
            onClick={() => setMostrando((v) => !v)}
            aria-pressed={mostrando}
            aria-controls={inputId}
            aria-label={mostrando ? 'Esconder senha' : 'Mostrar senha'}
            title={mostrando ? 'Esconder senha' : 'Mostrar senha'}
          >
            <Icon name={mostrando ? 'eyeOff' : 'eye'} size={18} />
          </button>
        )}
      </div>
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
