import { useId, useMemo, useState } from 'react';
import styles from './BarChart.module.css';

export interface BarDatum {
  key: string;
  /** Rótulo curto do eixo (ex.: "12/11"). */
  label: string;
  /** Rótulo completo do tooltip (ex.: "qui, 12/11"). */
  fullLabel: string;
  value: number;
  /** Linhas extras do tooltip (ex.: "3 pedidos"). */
  extra?: string[];
}

interface Props {
  data: BarDatum[];
  format: (v: number) => string;
  /** Resumo para leitor de tela (o gráfico também tem tabela equivalente). */
  summary: string;
  height?: number;
}

/**
 * Barras de uma série só (magnitude no tempo). Cor da marca, eixo e grade recessivos,
 * tooltip no hover e no foco do teclado (setas ←/→), tabela equivalente para leitor de tela.
 */
export function BarChart({ data, format, summary, height = 220 }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const max = Math.max(1, ...data.map((d) => d.value));
  const ticks = useMemo(() => niceTicks(max), [max]);
  const top = ticks[ticks.length - 1]!;
  const W = 1000;
  const H = height;
  const padL = 64;
  const padB = 28;
  const padT = 8;
  const plotW = W - padL;
  const plotH = H - padB - padT;
  const step = plotW / Math.max(1, data.length);
  const gap = Math.min(2, step * 0.2) + Math.min(step * 0.18, 6);
  const barW = Math.max(1, step - gap);
  const labelEvery = Math.ceil(data.length / 10);
  const a = active !== null ? data[active] : undefined;

  return (
    <figure className={styles.figure}>
      <div
        className={styles.plot}
        tabIndex={0}
        role="img"
        aria-label={summary}
        aria-describedby={tableId}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            setActive((i) => Math.max(0, Math.min(data.length - 1, (i ?? (e.key === 'ArrowRight' ? -1 : data.length)) + (e.key === 'ArrowRight' ? 1 : -1))));
          }
          if (e.key === 'Escape') setActive(null);
        }}
        onBlur={() => setActive(null)}
        onMouseLeave={() => setActive(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.svg} aria-hidden="true">
          {ticks.map((t) => {
            const y = padT + plotH - (t / top) * plotH;
            return <line key={t} x1={padL} x2={W} y1={y} y2={y} className={t === 0 ? styles.base : styles.grid} vectorEffect="non-scaling-stroke" />;
          })}
          {data.map((d, i) => {
            const h = (d.value / top) * plotH;
            const x = padL + i * step + gap / 2;
            const y = padT + plotH - h;
            return (
              <g key={d.key}>
                {/* alvo de hover maior que a barra */}
                <rect x={padL + i * step} y={padT} width={step} height={plotH} className={styles.hit} onMouseEnter={() => setActive(i)} />
                {h > 0 && (
                  <path
                    d={roundedTop(x, y, barW, h, Math.min(4, barW / 2, h))}
                    className={i === active ? `${styles.bar} ${styles.barActive}` : styles.bar}
                  />
                )}
              </g>
            );
          })}
        </svg>
        {/* rótulos em HTML: não distorcem com o preserveAspectRatio="none" */}
        <div className={styles.yAxis} style={{ top: padT, height: plotH }}>
          {ticks.map((t) => (
            <span key={t} style={{ bottom: `${(t / top) * 100}%` }}>
              {compact(t, format)}
            </span>
          ))}
        </div>
        <div className={styles.xAxis} style={{ left: `${(padL / W) * 100}%` }}>
          {data.map((d, i) =>
            i % labelEvery === 0 ? (
              <span key={d.key} style={{ left: `${((i + 0.5) / data.length) * 100}%` }}>
                {d.label}
              </span>
            ) : null,
          )}
        </div>
        {a && active !== null && (
          <div
            className={styles.tooltip}
            style={{ left: `${((padL + (active + 0.5) * step) / W) * 100}%` }}
            data-flip={active > data.length * 0.7 || undefined}
          >
            <strong>{a.fullLabel}</strong>
            <span className={styles.ttValue}>{format(a.value)}</span>
            {a.extra?.map((x) => (
              <span key={x} className={styles.ttExtra}>
                {x}
              </span>
            ))}
          </div>
        )}
      </div>
      <table id={tableId} className="visually-hidden">
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th scope="col">Período</th>
            <th scope="col">Valor</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.fullLabel}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceTicks(max: number): number[] {
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/** Rótulo de eixo curto: "R$ 1,2 mil". */
function compact(v: number, format: (v: number) => string) {
  const reais = v / 100;
  if (reais >= 1000) return `R$ ${(reais / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return format(v).replace(',00', '');
}
