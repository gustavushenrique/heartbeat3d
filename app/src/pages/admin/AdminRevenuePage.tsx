import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getSalesReport } from '@/api/endpoints';
import type { SalesReport, SalesTotals } from '@/api/types';
import { BarChart, type BarDatum } from '@/components/charts/BarChart';
import { Button, ChipGroup, ChipLink, Icon, type IconName } from '@/components/ds';
import { formatDate, formatMoney } from '@/lib/format';
import { useCategorias } from '@/api/queries';
import styles from './AdminFinance.module.css';
import rv from './AdminRevenuePage.module.css';
import { AdminHeader } from '@/layouts/AdminHeader';

/**
 * Nome curto da categoria pelo slug, a partir do catálogo (GET /categorias). O relatório ainda é
 * mock (módulo 11) e traz só o slug; enquanto o catálogo não chega, mostra o próprio slug.
 */
function useNomeDaCategoria() {
  const categorias = useCategorias();
  return (slug: string) => categorias.data?.find((c) => c.slug === slug)?.nome_curto ?? slug;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const back = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
};

const PRESETS: { id: string; label: string; range: () => [string, string] }[] = [
  { id: '7d', label: '7 dias', range: () => [back(6), back(0)] },
  { id: '30d', label: '30 dias', range: () => [back(29), back(0)] },
  { id: '90d', label: '90 dias', range: () => [back(89), back(0)] },
  {
    id: 'mes',
    label: 'Este mês',
    range: () => {
      const d = new Date();
      return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), back(0)];
    },
  },
  {
    id: 'ano',
    label: 'Este ano',
    range: () => [`${new Date().getFullYear()}-01-01`, back(0)],
  },
];

const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const short = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export function AdminRevenuePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const custom = params.get('de') && params.get('ate') ? ([params.get('de')!, params.get('ate')!] as [string, string]) : null;
  const preset = PRESETS.find((p) => p.id === params.get('periodo')) ?? (custom ? undefined : PRESETS[1]!);
  const [from, to] = custom ?? preset!.range();
  const [draft, setDraft] = useState({ de: from, ate: to });
  // Os campos de data acompanham o período em vigor: escolher "Este ano" mostra 01/01 a hoje.
  useEffect(() => setDraft({ de: from, ate: to }), [from, to]);

  const q = useQuery({ queryKey: ['admin', 'sales', from, to], queryFn: ({ signal }) => getSalesReport(from, to, signal), placeholderData: (prev) => prev });
  const r = q.data;

  function applyCustom(e: FormEvent) {
    e.preventDefault();
    if (draft.de && draft.ate && draft.de <= draft.ate) navigate(`/admin/faturamento?de=${draft.de}&ate=${draft.ate}`);
  }

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="dados de exemplo · estimativa"
        title="Faturamento"
        lead={
          <>
            O que foi vendido no período: peças, valores e o que mais sai. Custo e lucro são <strong>estimados</strong> com os parâmetros da calculadora.
          </>
        }
      />

      {/* Filtros: uma linha, acima de tudo */}
      <div className={styles.filters}>
        <ChipGroup label="Período">
          {PRESETS.map((p) => (
            <ChipLink key={p.id} to={`/admin/faturamento?periodo=${p.id}`} active={!custom && preset?.id === p.id}>
              {p.label}
            </ChipLink>
          ))}
        </ChipGroup>
        <form className={styles.range} onSubmit={applyCustom} aria-label="Período personalizado">
          <label>
            <span className="visually-hidden">De</span>
            <input type="date" value={draft.de} max={draft.ate} onChange={(e) => setDraft({ ...draft, de: e.target.value })} className={styles.dateInput} />
          </label>
          <span aria-hidden="true">→</span>
          <label>
            <span className="visually-hidden">Até</span>
            <input type="date" value={draft.ate} min={draft.de} onChange={(e) => setDraft({ ...draft, ate: e.target.value })} className={styles.dateInput} />
          </label>
          <Button type="submit" variant="secondary" size="sm">
            Aplicar
          </Button>
        </form>
      </div>
      <p className={styles.periodNote}>
        {formatDate(from)} a {formatDate(to)}
        {r && <> · comparado com {formatDate(r.previous.from)} a {formatDate(r.previous.to)}</>}
      </p>

      {q.isError && (
        <p role="alert" className={styles.error}>
          <Icon name="alert" size={16} /> Não foi possível carregar o relatório.
        </p>
      )}
      {!r ? (
        !q.isError && <p className={styles.muted}>Carregando…</p>
      ) : (
        <div aria-busy={q.isFetching}>
          <Kpis t={r.totals} prev={r.previous.totals} />
          <section className={`${styles.card} ${rv.chart}`} aria-labelledby="graf">
              <div className={styles.cardHead}>
                <h2 id="graf" className={styles.h2}>
                  Faturamento por {r.series.length > 45 ? 'semana' : 'dia'}
                </h2>
                <span className={styles.muted}>passe o mouse nas barras · setas ←/→ no teclado</span>
              </div>
              <RevenueChart report={r} />
          </section>
          <div className={rv.pair}>
            <TopProducts report={r} />
            <ByCategory report={r} />
          </div>
        </div>
      )}
    </main>
  );
}

function delta(cur: number, prev: number) {
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

interface Indicador {
  label: string;
  value: string;
  d: number | null;
  icon: IconName;
  hint?: string;
  /** Subir é bom (faturamento, lucro) ou ruim (custo): decide a cor da variação. */
  subirEBom?: boolean;
}

/**
 * Indicadores em dois níveis: os quatro que dizem como foi o período, maiores; e os de apoio, mais
 * leves. Sem período anterior com venda, a variação não tem base e o card diz isso.
 */
function Kpis({ t, prev }: { t: SalesTotals; prev: SalesTotals }) {
  const margin = t.revenueCents ? Math.round((t.profitCents / t.revenueCents) * 1000) / 10 : 0;
  const principais: Indicador[] = [
    { label: 'Faturamento', value: formatMoney(t.revenueCents), d: delta(t.revenueCents, prev.revenueCents), icon: 'cart', subirEBom: true },
    { label: 'Pedidos', value: t.orders.toLocaleString('pt-BR'), d: delta(t.orders, prev.orders), icon: 'file', subirEBom: true },
    { label: 'Ticket médio', value: formatMoney(t.avgTicketCents), d: delta(t.avgTicketCents, prev.avgTicketCents), icon: 'info', subirEBom: true },
    {
      label: 'Lucro estimado',
      value: formatMoney(t.profitCents),
      d: delta(t.profitCents, prev.profitCents),
      icon: 'check',
      subirEBom: true,
      hint: `margem de ${margin.toLocaleString('pt-BR')}% · já sem taxas e impostos (${formatMoney(t.feesAndTaxCents)})`,
    },
  ];
  const apoio: Indicador[] = [
    { label: 'Peças vendidas', value: t.pieces.toLocaleString('pt-BR'), d: delta(t.pieces, prev.pieces), icon: 'box', subirEBom: true },
    { label: 'Custo estimado', value: formatMoney(t.costCents), d: delta(t.costCents, prev.costCents), icon: 'clock', subirEBom: false, hint: 'filamento, energia, máquina, mão de obra, embalagem' },
    { label: 'Compras de filamento', value: formatMoney(t.purchasesCents), d: null, icon: 'download', hint: 'saída de caixa no período' },
  ];
  return (
    <div>
      <ul className={`${rv.kpis} ${rv.main}`} aria-label="Indicadores do período">
        {principais.map((k) => (
          <Tile key={k.label} k={k} />
        ))}
      </ul>
      <ul className={`${rv.kpis} ${rv.minor}`} aria-label="Indicadores de apoio">
        {apoio.map((k) => (
          <Tile key={k.label} k={k} />
        ))}
      </ul>
    </div>
  );
}

function Tile({ k }: { k: Indicador }) {
  const tom = k.d === null || k.d === 0 || k.subirEBom === undefined ? '' : k.d > 0 === k.subirEBom ? rv.good : rv.bad;
  return (
    <li className={rv.kpi}>
      <span className={rv.kpiHead}>
        <Icon name={k.icon} size={16} />
        <span className="eyebrow">{k.label}</span>
      </span>
      <span className={rv.value}>{k.value}</span>
      <span className={rv.foot}>
        {k.d !== null ? (
          <span className={`${rv.delta} ${tom}`}>
            <Icon name="arrowRight" size={12} className={k.d >= 0 ? rv.arrowUp : rv.arrowDown} />
            {k.d > 0 ? '+' : ''}
            {k.d.toLocaleString('pt-BR')}%<span className="visually-hidden"> em relação ao período anterior</span>
          </span>
        ) : (
          k.subirEBom !== undefined && <span>sem venda no período anterior para comparar</span>
        )}
        {k.hint && <span>{k.hint}</span>}
      </span>
    </li>
  );
}

function RevenueChart({ report }: { report: SalesReport }) {
  const data: BarDatum[] = useMemo(() => {
    const s = report.series;
    if (s.length <= 45)
      return s.map((d) => {
        const wd = WD[new Date(`${d.date}T12:00:00`).getDay()];
        return {
          key: d.date,
          label: short(d.date),
          fullLabel: `${wd}, ${short(d.date)}`,
          value: d.revenueCents,
          extra: [`${d.orders} pedido${d.orders === 1 ? '' : 's'} · ${d.pieces} peça${d.pieces === 1 ? '' : 's'}`],
        };
      });
    const weeks: BarDatum[] = [];
    for (let i = 0; i < s.length; i += 7) {
      const chunk = s.slice(i, i + 7);
      const orders = chunk.reduce((a, d) => a + d.orders, 0);
      weeks.push({
        key: chunk[0]!.date,
        label: short(chunk[0]!.date),
        fullLabel: `${short(chunk[0]!.date)} a ${short(chunk[chunk.length - 1]!.date)}`,
        value: chunk.reduce((a, d) => a + d.revenueCents, 0),
        extra: [`${orders} pedido${orders === 1 ? '' : 's'}`],
      });
    }
    return weeks;
  }, [report]);
  const best = data.reduce((m, d) => (d.value > m.value ? d : m), data[0]!);
  return (
    <BarChart
      data={data}
      format={formatMoney}
      summary={`Faturamento de ${formatMoney(report.totals.revenueCents)} no período. Melhor ${data.length === report.series.length ? 'dia' : 'semana'}: ${best?.fullLabel}, ${formatMoney(best?.value ?? 0)}.`}
    />
  );
}

function TopProducts({ report }: { report: SalesReport }) {
  const nomeDaCategoria = useNomeDaCategoria();
  const total = Math.max(1, report.totals.revenueCents);
  return (
    <section className={styles.card} aria-labelledby="top">
      <div className={styles.cardHead}>
        <h2 id="top" className={styles.h2}>
          Mais vendidos
        </h2>
        <span className={styles.muted}>por faturamento no período</span>
      </div>
      {report.topProducts.length === 0 ? (
        <p className={styles.muted}>Nenhuma venda no período.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Produto</th>
                <th scope="col" className={styles.num}>
                  Peças
                </th>
                <th scope="col" className={styles.num}>
                  Faturamento
                </th>
                <th scope="col">Participação</th>
                <th scope="col" className={styles.num}>
                  Lucro est.
                </th>
              </tr>
            </thead>
            <tbody>
              {report.topProducts.map((p, i) => {
                const share = (p.revenueCents / total) * 100;
                return (
                  <tr key={p.productId}>
                    <td className={styles.rank}>{i + 1}</td>
                    <td>
                      <span className={styles.prodName}>{p.title}</span>
                      <span className={styles.prodCat}>{nomeDaCategoria(p.category)}</span>
                    </td>
                    <td className={styles.num}>{p.pieces}</td>
                    <td className={styles.num}>{formatMoney(p.revenueCents)}</td>
                    <td>
                      <span className={styles.shareRow}>
                        <span className={styles.track} aria-hidden="true">
                          <span className={styles.fill} style={{ width: `${Math.max(2, share)}%` }} />
                        </span>
                        <span className={styles.shareNum}>{share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>
                      </span>
                    </td>
                    <td className={styles.num}>{formatMoney(p.profitCents)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ByCategory({ report }: { report: SalesReport }) {
  const nomeDaCategoria = useNomeDaCategoria();
  const max = Math.max(1, ...report.byCategory.map((c) => c.revenueCents));
  const total = Math.max(1, report.totals.revenueCents);
  return (
    <section className={styles.card} aria-labelledby="cat">
      <div className={styles.cardHead}>
        <h2 id="cat" className={styles.h2}>
          Por categoria
        </h2>
        <span className={styles.muted}>faturamento no período</span>
      </div>
      {report.byCategory.length === 0 ? (
        <p className={styles.muted}>Nenhuma venda no período.</p>
      ) : (
        <ul className={rv.cats}>
          {report.byCategory.map((c) => {
            const nome = nomeDaCategoria(c.category);
            const share = (c.revenueCents / total) * 100;
            return (
              <li key={c.category} className={rv.cat}>
                <span className={rv.catName} title={nome}>
                  {nome}
                </span>
                <span className={rv.catValue}>{formatMoney(c.revenueCents)}</span>
                <span className={`${styles.track} ${rv.catBar}`} aria-hidden="true">
                  <span className={styles.fill} style={{ width: `${Math.max(2, (c.revenueCents / max) * 100)}%` }} />
                </span>
                <span className={rv.catMeta}>
                  {c.pieces.toLocaleString('pt-BR')} {c.pieces === 1 ? 'peça' : 'peças'} · {share.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do faturamento
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
