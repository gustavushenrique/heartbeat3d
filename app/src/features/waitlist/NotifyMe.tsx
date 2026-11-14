import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { notifyMe } from '@/api/endpoints';
import { Button, Icon, TextField } from '@/components/ds';
import { useMe } from '@/features/account/queries';
import styles from './NotifyMe.module.css';

/** Produto em desenvolvimento: no lugar de comprar, a pessoa deixa o e-mail para ser avisada. */
export function NotifyMe({ slug, title, expected }: { slug: string; title: string; expected?: string }) {
  const me = useMe();
  const [email, setEmail] = useState('');
  const value = email || me.data?.email || '';
  const m = useMutation({ mutationFn: () => notifyMe(slug, value) });
  const err = m.error instanceof ApiError ? (m.error.fieldErrors.email?.[0] ?? m.error.message) : undefined;

  if (m.isSuccess) {
    return (
      <div className={styles.box} role="status">
        <Icon name="check" size={18} />
        <p>
          Combinado: avisamos em <strong>{value}</strong> quando o {title} sair. Você e mais {Math.max(0, m.data.count - 1)} pessoa
          {m.data.count - 1 === 1 ? '' : 's'} estão esperando.
        </p>
      </div>
    );
  }
  return (
    <form
      className={styles.box}
      onSubmit={(e) => {
        e.preventDefault();
        m.mutate();
      }}
      noValidate
    >
      <p className={styles.lead}>
        <strong>Em desenvolvimento</strong>
        {expected ? `, previsão: ${expected}` : ''}. Ainda estamos testando a impressão. Deixe o e-mail que a gente avisa quando sair.
      </p>
      <div className={styles.row}>
        <TextField label="E-mail para o aviso" type="email" autoComplete="email" value={value} onChange={(e) => setEmail(e.target.value)} error={err} className={styles.field} />
        <Button type="submit" loading={m.isPending} disabled={!value} className={styles.btn}>
          Me avise quando sair
        </Button>
      </div>
    </form>
  );
}
