import type { ReactNode } from 'react';
import type { Paleta } from '@/api/endpoints';
import type { AdminOrderRow } from '@/api/types';
import { coresDaPaleta } from '@/lib/palettes';
import { formatDateShort } from '@/lib/format';
import { Badge, StatusBadge } from '../Badge/Badge';
import { Icon } from '../Icon/Icon';
import { Swatches } from '../PalettePicker/Swatches';
import styles from './OrdersTable.module.css';

export interface OrdersTableProps {
  orders: AdminOrderRow[];
  /** Paletas do catálogo pelo slug (GET /paletas). */
  palettes: Map<string, Paleta>;
  /** Coluna de ação (Gerar SVG / Detalhes). */
  renderAction?: (o: AdminOrderRow) => ReactNode;
  /** Substitui o badge de status (ex.: seletor para mudar status). */
  renderStatus?: (o: AdminOrderRow) => ReactNode;
  caption?: string;
  empty?: ReactNode;
}

/** Tabela do admin (desktop). Em tela estreita rola dentro da própria caixa. Atraso: danger + ícone + texto. */
export function OrdersTable({ orders, palettes, renderAction, renderStatus, caption = 'Pedidos', empty }: OrdersTableProps) {
  return (
    <div className={styles.wrap} tabIndex={0} role="region" aria-label={caption}>
      <table className={styles.table}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Pedido</th>
            <th scope="col">Cliente</th>
            <th scope="col">Produto</th>
            <th scope="col">Paleta · acabamento</th>
            <th scope="col">Texto</th>
            <th scope="col">Status</th>
            <th scope="col">Prazo</th>
            <th scope="col">
              <span className="visually-hidden">Ação</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.length === 0 && (
            <tr>
              <td colSpan={8} className={styles.empty}>
                {empty ?? 'Nenhum pedido aqui.'}
              </td>
            </tr>
          )}
          {orders.map((o) => {
            const p = o.paletteId ? palettes.get(o.paletteId) : undefined;
            const late = o.status === 'atrasado';
            return (
              <tr key={o.id}>
                <td className={styles.mono}>#{o.number}</td>
                <td>{o.customerName}</td>
                <td>
                  {o.productTitle}
                  {o.gift && (
                    <span className={styles.gift}>
                      <Badge tone="marinho" icon="dot">
                        Presente
                      </Badge>
                    </span>
                  )}
                </td>
                <td>
                  <span className={styles.palette}>
                    {p ? <Swatches palette={coresDaPaleta(p)} size={12} /> : o.colors && <Swatches palette={o.colors} size={12} />}
                    {p?.nome ?? o.paletteId ?? 'Cores livres'}
                  </span>
                  {o.finish && <span className={styles.finish}>{o.finish.name}</span>}
                </td>
                <td className={o.customText ? styles.mono : styles.muted}>{o.customText ?? '—'}</td>
                <td>{renderStatus ? renderStatus(o) : <StatusBadge status={o.status} />}</td>
                <td className={late ? styles.late : styles.muted}>
                  {late && <Icon name="alert" size={16} />}
                  {formatDateShort(o.dueDate)}
                  {late && <span className="visually-hidden"> (atrasado)</span>}
                </td>
                <td className={styles.action}>{renderAction?.(o)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
