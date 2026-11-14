import { Link } from 'react-router-dom';
import { usePublicQueue } from '@/api/queries';
import styles from './QueueStrip.module.css';

/**
 * "Na fila agora": o que está na impressora e o prazo atual, sem dado pessoal (só tipo, cores e cidade).
 * `band` = faixa da home; `inline` = linha curta na página de produto.
 */
export function QueueStrip({ variant = 'band' }: { variant?: 'band' | 'inline' }) {
  const q = usePublicQueue();
  if (!q.data) return null;
  const { printing, queued, leadDays } = q.data;
  const now = printing[0];

  if (variant === 'inline') {
    return (
      <p className={styles.inline}>
        <span className={styles.dot} aria-hidden="true" />
        Prazo atual de produção: <strong>{leadDays} dias úteis</strong> · {queued} peça{queued === 1 ? '' : 's'} na fila
      </p>
    );
  }

  return (
    <section className={styles.band} aria-label="Na fila agora">
      <div className={`container ${styles.inner}`}>
        <span className={styles.live}>
          <span className={styles.dot} aria-hidden="true" />
          ~/fila agora
        </span>
        <span className={styles.item}>
          {now ? (
            <>
              imprimindo: <strong>{now.label}</strong> → {now.city}
              {printing.length > 1 && <span className={styles.more}> +{printing.length - 1}</span>}
            </>
          ) : (
            'impressora livre neste momento'
          )}
        </span>
        <span className={styles.item}>
          <strong>{queued}</strong> na fila
        </span>
        <span className={styles.item}>
          prazo atual: <strong>{leadDays} dias úteis</strong>
        </span>
        <Link to="/quem-faz" className={styles.link}>
          como é feito
        </Link>
      </div>
    </section>
  );
}
