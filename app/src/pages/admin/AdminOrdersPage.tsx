import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminOrders, useProductionBatches } from '@/api/queries';
import type { Paleta } from '@/api/endpoints';
import type { AdminOrderRow, OrderStatus, ProductionBatch } from '@/api/types';
import { Button, ChipGroup, ChipLink, Icon, OrdersTable, PlatePreview, Swatches, type IconName } from '@/components/ds';
import { useChangeStatus, useGenerateSvg } from '@/features/admin/mutations';
import { formatDate, plural } from '@/lib/format';
import { statusLabel } from '@/lib/labels';
import { coresDaPaleta, usePaletteMap } from '@/lib/palettes';
import styles from './AdminOrdersPage.module.css';

const ALL_STATUSES: OrderStatus[] = ['aguardando_pagamento', 'pago', 'fila', 'imprimindo', 'enviado', 'entregue', 'atrasado', 'cancelado'];
/** Filtros sempre visíveis (como no desenho). Os demais aparecem quando há pedidos. */
const MAIN_FILTERS: OrderStatus[] = ['pago', 'fila', 'imprimindo', 'enviado', 'atrasado'];
const isStatus = (v: string | null): v is OrderStatus => !!v && (ALL_STATUSES as string[]).includes(v);
const canGenerateSvg = (s: OrderStatus) => s === 'pago' || s === 'fila';

export function AdminOrdersPage() {
  const orders = useAdminOrders();
  const batches = useProductionBatches();
  const { map } = usePaletteMap();
  const [params] = useSearchParams();
  const raw = params.get('status');
  const status = isStatus(raw) ? raw : undefined;
  const [q, setQ] = useState('');
  const changeStatus = useChangeStatus();
  const svg = useGenerateSvg();

  const rows = useMemo(() => orders.data ?? [], [orders.data]);
  const count = (s: OrderStatus) => rows.filter((r) => r.status === s).length;
  const queue = rows.filter((r) => canGenerateSvg(r.status));

  const term = q.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (!term || [r.number, r.customerName, r.productTitle, r.customText ?? ''].some((v) => v.toLowerCase().includes(term))),
  );

  const filters = [...MAIN_FILTERS, ...ALL_STATUSES.filter((s) => !MAIN_FILTERS.includes(s) && count(s) > 0)];

  const kpis: { label: string; value: number; icon: IconName; tone: string; hint: string }[] = [
    { label: 'A produzir', value: queue.length, icon: 'box', tone: styles.kInk!, hint: 'pagos + na fila' },
    { label: 'Imprimindo', value: count('imprimindo'), icon: 'clock', tone: styles.kWarn!, hint: 'na impressora agora' },
    { label: 'Atrasados', value: count('atrasado'), icon: 'alert', tone: styles.kDanger!, hint: 'prazo vencido' },
    { label: 'Enviados', value: count('enviado'), icon: 'check', tone: styles.kVerde!, hint: 'com rastreio' },
  ];

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <span className="eyebrow">dados de exemplo</span>
          <h1 className={styles.title}>Pedidos</h1>
        </div>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => exportCsv(visible, map)} disabled={!visible.length}>
            <Icon name="download" size={18} />
            Exportar CSV
          </Button>
          <Button onClick={() => svg.mutate(queue)} loading={svg.isPending} disabled={!queue.length}>
            Gerar SVGs da fila{queue.length ? ` (${queue.length})` : ''}
          </Button>
        </div>
      </div>

      <ul className={styles.kpis} aria-label="Indicadores">
        {kpis.map((k) => (
          <li key={k.label} className={styles.kpi}>
            <span className={styles.kpiHead}>
              <span className={k.tone}>
                <Icon name={k.icon} size={18} />
              </span>
              <span className="eyebrow">{k.label}</span>
            </span>
            <span className={`${styles.kpiValue} ${k.tone}`}>{orders.isPending ? '–' : k.value}</span>
            <span className={styles.kpiHint}>{k.hint}</span>
          </li>
        ))}
      </ul>

      <BatchPanel batches={batches.data} loading={batches.isPending} rows={rows} palettes={map} onGenerate={(r) => svg.mutate(r)} busy={svg.isPending} />

      <div className={styles.layout}>
        <section className={styles.orders} aria-label="Lista de pedidos">
          <div className={styles.toolbar}>
            <ChipGroup label="Filtrar por status">
              <ChipLink to="/admin/pedidos" active={!status}>
                Todos · {rows.length}
              </ChipLink>
              {filters.map((s) => (
                <ChipLink key={s} to={`/admin/pedidos?status=${s}`} active={status === s}>
                  {statusLabel[s]} · {count(s)}
                </ChipLink>
              ))}
            </ChipGroup>
            <div className={styles.search}>
              <label htmlFor="busca-pedido" className="visually-hidden">
                Buscar pedido
              </label>
              <Icon name="search" size={16} className={styles.searchIcon} />
              <input id="busca-pedido" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="nº, cliente ou texto" className={styles.searchInput} />
            </div>
          </div>

          {orders.isError ? (
            <p role="alert" className={styles.error}>
              <Icon name="alert" size={16} />
              Não foi possível carregar os pedidos.
            </p>
          ) : orders.isPending ? (
            <div className={styles.loading} aria-busy="true">
              Carregando pedidos…
            </div>
          ) : (
            <OrdersTable
              orders={visible}
              palettes={map}
              caption={status ? `Pedidos com status ${statusLabel[status]}` : 'Todos os pedidos'}
              empty={
                <>
                  <code className={styles.emptyCode}>orders.filter(…).length === 0</code>
                  <br />
                  Nenhum pedido {status ? `com status "${statusLabel[status]}"` : ''}
                  {term ? ` para "${q.trim()}"` : ''}.
                </>
              }
              renderAction={(o) => (
                <span className={styles.rowActions}>
                  <label className="visually-hidden" htmlFor={`st-${o.id}`}>
                    Mudar status do pedido #{o.number}
                  </label>
                  <select
                    id={`st-${o.id}`}
                    className={styles.select}
                    value={o.status}
                    onChange={(e) => changeStatus.mutate({ id: o.id, number: o.number, status: e.target.value as OrderStatus })}
                  >
                    {ALL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabel[s]}
                      </option>
                    ))}
                  </select>
                  {canGenerateSvg(o.status) && (
                    <Button variant="ghost" size="sm" onClick={() => svg.mutate([o])} disabled={svg.isPending}>
                      Gerar SVG<span className="visually-hidden"> do pedido #{o.number}</span>
                    </Button>
                  )}
                </span>
              )}
            />
          )}
        </section>

      </div>
    </main>
  );
}

function BatchPanel({
  batches,
  loading,
  rows,
  palettes,
  onGenerate,
  busy,
}: {
  batches?: ProductionBatch[];
  loading: boolean;
  rows: AdminOrderRow[];
  palettes: Map<string, Paleta>;
  onGenerate: (rows: AdminOrderRow[]) => void;
  busy: boolean;
}) {
  const list = batches ?? [];
  const minutes = list.reduce<number | null>((s, b) => (s === null || b.estimatedMinutes === undefined ? null : s + b.estimatedMinutes), 0);
  const grams = list.reduce<number | null>((s, b) => (s === null || b.estimatedGrams === undefined ? null : s + b.estimatedGrams), 0);
  const nextDue = rows
    .filter((r) => canGenerateSvg(r.status))
    .map((r) => r.dueDate)
    .sort()[0];

  return (
    <aside className={styles.batches} aria-labelledby="lote">
      <div className={styles.batchTop}>
        <div className={styles.batchHead}>
          <span className="eyebrow">Próximo lote</span>
          <h2 id="lote" className={styles.h2}>
            Por cores e acabamento
          </h2>
          <p className={styles.muted}>Mesma paleta e mesma placa de impressão saem juntas: sem trocar os rolos do AMS Lite nem a placa.</p>
        </div>

        <BatchTotals minutes={minutes} grams={grams} nextDue={nextDue} />
      </div>

      {loading ? (
        <p className={styles.muted}>Carregando lotes…</p>
      ) : list.length === 0 ? (
        <p className={styles.batchEmpty}>
          <Icon name="check" size={16} />
          Fila zerada. Nada pago esperando impressão.
        </p>
      ) : (
        <ol className={styles.batchList}>
          {list.map((b) => {
            const paleta = b.paletteId ? palettes.get(b.paletteId) : undefined;
            const p = paleta ? coresDaPaleta(paleta) : undefined;
            const colors = p ?? b.colors;
            const plateColors = p ?? (b.colors ? { name: 'cores livres', ...b.colors, highlight: b.colors.accent } : undefined);
            const batchRows = rows.filter((r) => b.orderIds.includes(r.id));
            return (
              <li key={`${b.paletteId ?? 'livre'}-${b.finish?.id}-${b.orderIds[0]}`} className={styles.batch}>
                <span className={styles.batchSwatch} aria-hidden="true">
                  <PlatePreview bare size="xs" palette={plateColors} texture={b.finish?.id} lines={['']} />
                </span>
                <span className={styles.batchText}>
                  <span className={styles.batchName}>
                    {colors && <Swatches palette={colors} size={12} />}
                    {p?.name ?? 'Cores livres'}
                  </span>
                  <span className={styles.batchFinish}>{b.finish?.name ?? 'acabamento ?'}</span>
                  <span className={styles.batchIds}>{batchRows.map((r) => `#${r.number}`).join(' ')}</span>
                </span>
                <span className={styles.batchEnd}>
                  <span className={styles.batchCount}>{plural(b.pieces, 'peça', 'peças')}</span>
                  <Button variant="ghost" size="sm" onClick={() => onGenerate(batchRows)} disabled={busy}>
                    SVGs<span className="visually-hidden"> do lote {p?.name ?? 'cores livres'} {b.finish?.name}</span>
                  </Button>
                </span>
              </li>
            );
          })}
        </ol>
      )}

    </aside>
  );
}

function BatchTotals({ minutes, grams, nextDue }: { minutes: number | null; grams: number | null; nextDue?: string }) {
  // TODO(decisão): tempo e gramas por peça ainda não foram passados; a API devolve estimatedMinutes/estimatedGrams.
  return (
    <dl className={styles.batchFoot}>
      <div>
        <dt>Tempo estimado</dt>
        <dd>{minutes ? `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}` : '[h:mm]'}</dd>
      </div>
      <div>
        <dt>Filamento estimado</dt>
        <dd>{grams ? `${grams} g` : '[g]'}</dd>
      </div>
      <div>
        <dt>Prazo mais próximo</dt>
        <dd>{nextDue ? formatDate(nextDue) : '—'}</dd>
      </div>
    </dl>
  );
}

function exportCsv(rows: AdminOrderRow[], palettes: Map<string, Paleta>) {
  const head = ['pedido', 'cliente', 'produto', 'paleta', 'acabamento', 'texto', 'status', 'prazo'];
  const esc = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = rows.map((r) =>
    [
      r.number,
      r.customerName,
      r.productTitle,
      (r.paletteId && palettes.get(r.paletteId)?.nome) || (r.colors ? `${r.colors.base}/${r.colors.text}/${r.colors.accent}` : ''),
      r.finish?.name ?? '',
      r.customText ?? '',
      statusLabel[r.status],
      r.dueDate,
    ]
      .map(esc)
      .join(';'),
  );
  // ; e BOM: abre direto no Excel em pt-BR
  const bom = String.fromCharCode(0xfeff);
  const blob = new Blob([`${bom}${[head.join(';'), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
