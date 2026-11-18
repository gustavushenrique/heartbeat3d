import type { ReactNode } from 'react';
import type { StatusDoCadastro } from '@/api/endpoints';
import { Badge, Icon } from '@/components/ds';
import { resumoNaLoja } from './regras';
import styles from './admin.module.css';

const ROTULO_DO_STATUS: Record<StatusDoCadastro, string> = {
  RASCUNHO: 'Rascunho',
  ATIVO: 'Ativo',
  INATIVO: 'Inativo',
};

/**
 * Os três estados do produto em selos de ordem fixa (decisão 2): primeiro o status; "Oculto" e
 * "Em breve" só aparecem quando valem. Cada selo tem texto, nunca só cor.
 */
export function StateBadges({
  status,
  visivel,
  disponibilidade,
  previsao,
}: {
  status: StatusDoCadastro;
  visivel: boolean;
  disponibilidade: 'DISPONIVEL' | 'EM_BREVE';
  previsao?: string | null;
}) {
  return (
    <span className={styles.badges}>
      <Badge tone={status === 'ATIVO' ? 'marinho' : 'neutral'} icon={status === 'ATIVO' ? 'dot' : undefined}>
        {ROTULO_DO_STATUS[status]}
      </Badge>
      {!visivel && <Badge icon="x">Oculto</Badge>}
      {disponibilidade === 'EM_BREVE' && (
        <Badge tone="warn" icon="clock">
          Em breve{previsao ? ` · ${previsao}` : ''}
        </Badge>
      )}
    </span>
  );
}

/** A frase "Na loja", que junta os três estados no que o cliente vê. */
export function NaLoja({ status, visivel, disponibilidade }: { status: StatusDoCadastro; visivel: boolean; disponibilidade: 'DISPONIVEL' | 'EM_BREVE' }) {
  return <span>{resumoNaLoja(status, visivel, disponibilidade)}</span>;
}

/** Caixa tracejada do dado interno: produção e modelo 3D, que o cliente não vê (decisão 14). */
export function InternalBox({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <div className={styles.internal}>
      <span className={styles.internalTag}>
        <Icon name="lock" size={14} />
        Só admin{titulo ? ` · ${titulo}` : ''}
      </span>
      {children}
    </div>
  );
}

/** Interruptor de liga e desliga com role="switch": um botão de verdade, que o teclado alcança. */
export function Switch({ checked, onChange, label, disabled, id }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; disabled?: boolean; id?: string }) {
  return (
    <button type="button" role="switch" id={id} aria-checked={checked} className={styles.switch} onClick={() => onChange(!checked)} disabled={disabled}>
      <span className={styles.track} aria-hidden="true" />
      {label}
    </button>
  );
}

/** Aviso em caixa: `danger` impede salvar, `warn` é o que falta para publicar, `info` explica. */
export function Alert({ tone, children, role }: { tone: 'danger' | 'warn' | 'info'; children: ReactNode; role?: 'alert' | 'status' }) {
  const classe = tone === 'danger' ? styles.alertDanger : tone === 'warn' ? styles.alertWarn : styles.alertInfo;
  return (
    <div className={`${styles.alert} ${classe}`} role={role}>
      <Icon name={tone === 'info' ? 'info' : 'alert'} size={20} />
      <div>{children}</div>
    </div>
  );
}
