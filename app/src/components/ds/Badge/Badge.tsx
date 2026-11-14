import type { ReactNode } from 'react';
import type { OrderStatus } from '@/api/types';
import { statusLabel } from '@/lib/labels';
import { Icon, type IconName } from '../Icon/Icon';
import styles from './Badge.module.css';

export type BadgeTone = 'neutral' | 'marinho' | 'verde' | 'warn' | 'danger';
export type BadgeIcon = 'dot' | Extract<IconName, 'check' | 'checkDouble' | 'alert' | 'clock' | 'hourglass' | 'x'>;

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: BadgeIcon;
  strike?: boolean;
  children?: ReactNode;
}

export function Badge({ tone = 'neutral', icon, strike, children }: BadgeProps) {
  return (
    <span className={[styles.badge, styles[tone]].join(' ')}>
      {icon === 'dot' ? (
        <span className={styles.dot} aria-hidden="true" />
      ) : icon ? (
        <Icon name={icon} size={12} strokeWidth={2.5} />
      ) : null}
      <span className={strike ? styles.strike : undefined}>{children}</span>
    </span>
  );
}

/**
 * Status do pedido: sempre ícone + texto, nunca só cor.
 * Enviado (check) e Atrasado (alerta) têm formas diferentes por causa do daltonismo vermelho-verde.
 * Os três últimos foram definidos em 11/11 (sem tom próprio no design system).
 */
const STATUS: Record<OrderStatus, { tone: BadgeTone; icon: BadgeIcon; strike?: boolean }> = {
  pago: { tone: 'marinho', icon: 'dot' },
  fila: { tone: 'neutral', icon: 'dot' },
  imprimindo: { tone: 'warn', icon: 'clock' },
  enviado: { tone: 'verde', icon: 'check' },
  atrasado: { tone: 'danger', icon: 'alert' },
  aguardando_pagamento: { tone: 'neutral', icon: 'hourglass' },
  entregue: { tone: 'marinho', icon: 'checkDouble' },
  cancelado: { tone: 'neutral', icon: 'x', strike: true },
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const s = STATUS[status];
  return (
    <Badge tone={s.tone} icon={s.icon} strike={s.strike}>
      {statusLabel[status]}
    </Badge>
  );
}
