import { Icon } from '@/components/ds';
import { useToasts } from './toast';
import styles from './Toaster.module.css';

const ICON = { success: 'check', info: 'info', error: 'alert' } as const;

/** Região de avisos (aria-live). Sempre ícone + texto. */
export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className={styles.region} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`${styles.toast} ${styles[t.tone]}`}>
          <span className={styles.icon}>
            <Icon name={ICON[t.tone]} size={18} />
          </span>
          <div className={styles.text}>
            <strong>{t.title}</strong>
            {t.detail && <span className={styles.detail}>{t.detail}</span>}
          </div>
          <button type="button" className={styles.close} onClick={() => dismiss(t.id)} aria-label="Fechar aviso">
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
