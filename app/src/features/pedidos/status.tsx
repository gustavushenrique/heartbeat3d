import type { StatusDoPedido } from '@/api/endpoints';
import { Badge, type BadgeIcon, type BadgeTone } from '@/components/ds';
import { nomeDoStatus } from './nomes';

/**
 * Status com ícone e texto, nunca só cor, como o StatusBadge do admin (que ainda é mock, DT-05).
 * Os dois status novos do envio (RN-162) seguem o tom do passo vizinho.
 */
const APARENCIA: Record<StatusDoPedido, { tone: BadgeTone; icon: BadgeIcon; strike?: boolean }> = {
  AGUARDANDO_PAGAMENTO: { tone: 'neutral', icon: 'hourglass' },
  PAGO: { tone: 'marinho', icon: 'dot' },
  NA_FILA: { tone: 'neutral', icon: 'dot' },
  IMPRIMINDO: { tone: 'warn', icon: 'clock' },
  AGUARDANDO_POSTAGEM: { tone: 'warn', icon: 'clock' },
  AGUARDANDO_RETIRADA: { tone: 'verde', icon: 'check' },
  ENVIADO: { tone: 'verde', icon: 'check' },
  ENTREGUE: { tone: 'marinho', icon: 'checkDouble' },
  CANCELADO: { tone: 'neutral', icon: 'x', strike: true },
};

export function StatusDoPedidoBadge({ status }: { status: StatusDoPedido }) {
  const a = APARENCIA[status];
  return (
    <Badge tone={a.tone} icon={a.icon} strike={a.strike}>
      {nomeDoStatus[status]}
    </Badge>
  );
}
