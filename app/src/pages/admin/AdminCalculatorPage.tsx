import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { getCostSettings, getStock, saveCostSettings } from '@/api/endpoints';
import { useFilaments } from '@/api/queries';
import type { CostSettings } from '@/api/types';
import { Button, Icon } from '@/components/ds';
import { toast } from '@/features/toast/toast';
import { formatMoney } from '@/lib/format';
import { materialShort } from '@/lib/labels';
import { priceFor } from '@/lib/pricing';
import styles from './AdminFinance.module.css';

type Unit = 'money' | 'pct' | 'num';
const SETTING_FIELDS: { key: keyof CostSettings; label: string; unit: Unit; suffix?: string; step?: number; hint?: string }[] = [
  { key: 'energyCentsPerKwh', label: 'Tarifa de energia', unit: 'money', suffix: '/kWh', step: 0.01, hint: 'Veja na conta de luz (com impostos).' },
  { key: 'printerWatts', label: 'Consumo da impressora', unit: 'num', suffix: 'W', step: 5, hint: 'Média imprimindo. Meça com uma tomada medidora.' },
  { key: 'machineCentsPerHour', label: 'Desgaste da máquina', unit: 'money', suffix: '/hora', step: 0.1, hint: 'Bico, placa, correias e manutenção divididos pelas horas.' },
  { key: 'laborCentsPerHour', label: 'Valor da sua hora', unit: 'money', suffix: '/hora', step: 1 },
  { key: 'laborMinutesPerPiece', label: 'Trabalho manual por peça', unit: 'num', suffix: 'min', step: 1, hint: 'Fatiar, tirar da placa, acabamento, embalar.' },
  { key: 'packagingCents', label: 'Embalagem', unit: 'money', step: 0.1 },
  { key: 'lossPct', label: 'Perda estimada', unit: 'pct', step: 1, hint: 'Purga, falhas, filamento com umidade. Também usada no estoque.' },
  { key: 'feesPct', label: 'Taxas de venda', unit: 'pct', step: 0.5, hint: 'Gateway, cartão, marketplace.' },
  { key: 'taxPct', label: 'Impostos', unit: 'pct', step: 0.5, hint: 'Alíquota sobre a venda.' },
  { key: 'marginPct', label: 'Margem desejada', unit: 'pct', step: 1, hint: 'Sobre o preço de venda.' },
  { key: 'defaultFilamentCentsPerKg', label: 'Filamento (padrão)', unit: 'money', suffix: '/kg', step: 1, hint: 'Usado quando a cor não tem compra registrada.' },
  { key: 'lowStockDays', label: 'Alerta de estoque', unit: 'num', suffix: 'dias', step: 1, hint: 'Abaixo disso a cor vira "comprar em breve".' },
];

const toInput = (v: number, u: Unit) => (u === 'money' ? v / 100 : v);
const fromInput = (v: number, u: Unit) => (u === 'money' ? Math.round(v * 100) : v);

export function AdminCalculatorPage() {
  const qc = useQueryClient();
  const saved = useQuery({ queryKey: ['admin', 'cost-settings'], queryFn: ({ signal }) => getCostSettings(signal) });
  const stock = useQuery({ queryKey: ['admin', 'stock'], queryFn: ({ signal }) => getStock(signal) });
  const filaments = useFilaments();
  const [s, setS] = useState<CostSettings | null>(null);
  const [piece, setPiece] = useState({ grams: 70, hours: 3.5, filamentCentsPerKg: 0 });
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (saved.data && !s) {
      setS(saved.data);
      setPiece((p) => (p.filamentCentsPerKg ? p : { ...p, filamentCentsPerKg: saved.data.defaultFilamentCentsPerKg }));
    }
  }, [saved.data, s]);

  const save = useMutation({
    mutationFn: (body: CostSettings) => saveCostSettings(body),
    onSuccess: (data) => {
      setErrors({});
      qc.setQueryData(['admin', 'cost-settings'], data);
      void qc.invalidateQueries({ queryKey: ['admin', 'stock'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'sales'] });
      toast({ tone: 'success', title: 'Parâmetros salvos como padrão.', detail: 'O custo estimado do faturamento e o estoque usam estes valores.' });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
      toast({ tone: 'error', title: 'Não deu para salvar.', detail: e.message });
    },
  });

  if (!s) {
    return (
      <main className={styles.page}>
        <h1 className={styles.title}>Calculadora de preço</h1>
        <p className={styles.muted}>{saved.isError ? 'Não foi possível carregar os parâmetros.' : 'Carregando…'}</p>
      </main>
    );
  }

  const b = priceFor(piece, s);
  const dirty = JSON.stringify(s) !== JSON.stringify(saved.data);
  const pctSum = s.feesPct + s.taxPct + s.marginPct;
  const names = new Map((filaments.data ?? []).map((f) => [f.id, f.name]));

  const parts: { label: string; cents: number; kind: 'cost' | 'out' | 'profit' }[] = [
    { label: 'Filamento', cents: b.materialCents, kind: 'cost' },
    { label: 'Energia', cents: b.energyCents, kind: 'cost' },
    { label: 'Máquina', cents: b.machineCents, kind: 'cost' },
    { label: 'Perda estimada', cents: b.lossCents, kind: 'cost' },
    { label: 'Mão de obra', cents: b.laborCents, kind: 'cost' },
    { label: 'Embalagem', cents: b.packagingCents, kind: 'cost' },
    { label: 'Taxas de venda', cents: b.feesCents, kind: 'out' },
    { label: 'Impostos', cents: b.taxCents, kind: 'out' },
    { label: 'Lucro', cents: b.profitCents, kind: 'profit' },
  ];
  const base = Math.max(1, b.roundedPriceCents ?? b.costCents);

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <span className="eyebrow">ferramenta do dia a dia · estimativa</span>
          <h1 className={styles.title}>Calculadora de preço</h1>
          <p className={styles.lead}>Preencha a peça (gramas e horas, que o fatiador mostra) e veja quanto ela custa e por quanto vender. Os parâmetros de baixo podem ser salvos como padrão.</p>
        </div>
      </div>

      <div className={styles.calc}>
        <div className={styles.calcInputs}>
          <section className={styles.card} aria-labelledby="peca">
            <h2 id="peca" className={styles.h2}>
              A peça
            </h2>
            <div className={styles.fieldGrid}>
              <NumField label="Filamento usado" suffix="g" value={piece.grams} step={1} onChange={(v) => setPiece({ ...piece, grams: v })} hint="Total da peça, todas as cores." />
              <NumField label="Tempo de impressão" suffix="h" value={piece.hours} step={0.1} onChange={(v) => setPiece({ ...piece, hours: v })} />
              <NumField
                label="Preço do filamento"
                prefix="R$"
                suffix="/kg"
                value={piece.filamentCentsPerKg / 100}
                step={1}
                onChange={(v) => setPiece({ ...piece, filamentCentsPerKg: Math.round(v * 100) })}
                wide
              />
            </div>
            {stock.data && (
              <div className={styles.quick}>
                <span className={styles.muted}>Usar o custo médio das compras:</span>
                {stock.data.lines.map((l) => (
                  <button
                    key={`${l.colorId}-${l.material}`}
                    type="button"
                    className={styles.quickBtn}
                    aria-pressed={piece.filamentCentsPerKg === l.avgCentsPerKg}
                    onClick={() => setPiece({ ...piece, filamentCentsPerKg: l.avgCentsPerKg })}
                  >
                    {names.get(l.colorId) ?? l.colorId} {materialShort[l.material]} · {formatMoney(l.avgCentsPerKg)}
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className={styles.card} aria-labelledby="params">
            <div className={styles.cardHead}>
              <h2 id="params" className={styles.h2}>
                Parâmetros
              </h2>
              <span className={styles.muted}>{dirty ? 'alterados, ainda não salvos' : 'padrão salvo'}</span>
            </div>
            <div className={styles.fieldGrid}>
              {SETTING_FIELDS.map((f) => (
                <NumField
                  key={f.key}
                  label={f.label}
                  prefix={f.unit === 'money' ? 'R$' : undefined}
                  suffix={f.unit === 'pct' ? '%' : f.suffix}
                  value={toInput(s[f.key], f.unit)}
                  step={f.step}
                  hint={f.hint}
                  error={errors[f.key]}
                  onChange={(v) => setS({ ...s, [f.key]: fromInput(v, f.unit) })}
                />
              ))}
            </div>
            {pctSum >= 100 && (
              <p className={styles.fieldErr} role="alert">
                <Icon name="alert" size={14} /> Taxas + impostos + margem somam {pctSum}%. Precisa ser menos de 100%.
              </p>
            )}
            <div className={styles.formActions}>
              <Button size="sm" onClick={() => save.mutate(s)} disabled={!dirty || pctSum >= 100} loading={save.isPending}>
                Salvar como padrão
              </Button>
              <Button size="sm" variant="ghost" onClick={() => saved.data && setS(saved.data)} disabled={!dirty}>
                Desfazer alterações
              </Button>
            </div>
          </section>
        </div>

        <aside className={styles.calcResult} aria-labelledby="resultado" aria-live="polite">
          <section className={`${styles.card} ${styles.resultCard}`}>
            <span className="eyebrow" id="resultado">
              Preço sugerido
            </span>
            <span className={styles.bigPrice}>{b.roundedPriceCents === null ? '—' : formatMoney(b.roundedPriceCents)}</span>
            <span className={styles.muted}>
              {b.priceCents === null ? 'Ajuste as porcentagens.' : `exato ${formatMoney(b.priceCents)} · arredondado para ,90`}
            </span>
            <dl className={styles.resultLines}>
              <Line label="Custo para produzir" value={formatMoney(b.costCents)} />
              <Line label="Lucro por peça" value={formatMoney(b.profitCents)} strong />
              <Line label="Margem real" value={b.effectiveMarginPct === null ? '—' : `${b.effectiveMarginPct.toLocaleString('pt-BR')}%`} />
            </dl>

            <h3 className={styles.h3}>Para onde vai cada real</h3>
            <ul className={styles.hbars}>
              {parts.map((p) => (
                <li key={p.label} className={styles.hbar}>
                  <span className={styles.hbarLabel}>{p.label}</span>
                  <span className={styles.track} aria-hidden="true">
                    <span className={styles.fill} data-kind={p.kind} style={{ width: `${Math.max(1, Math.min(100, (Math.max(0, p.cents) / base) * 100))}%` }} />
                  </span>
                  <span className={styles.hbarValue}>{formatMoney(p.cents)}</span>
                </li>
              ))}
            </ul>
            <p className={styles.legend}>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatch} data-kind="cost" /> custo
              </span>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatch} data-kind="out" /> taxas e impostos
              </span>
              <span className={styles.legendItem}>
                <span className={styles.legendSwatch} data-kind="profit" /> lucro
              </span>
            </p>
          </section>

          <section className={styles.card} aria-labelledby="margens">
            <h3 id="margens" className={styles.h3}>
              Com outras margens
            </h3>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Margem</th>
                  <th scope="col" className={styles.num}>
                    Preço
                  </th>
                  <th scope="col" className={styles.num}>
                    Lucro
                  </th>
                </tr>
              </thead>
              <tbody>
                {[20, 30, 40, 50, 60].map((m) => {
                  const x = priceFor(piece, { ...s, marginPct: m });
                  return (
                    <tr key={m} aria-current={m === s.marginPct ? 'true' : undefined} className={m === s.marginPct ? styles.currentRow : undefined}>
                      <td>{m}%</td>
                      <td className={styles.num}>{x.roundedPriceCents === null ? '—' : formatMoney(x.roundedPriceCents)}</td>
                      <td className={styles.num}>{formatMoney(x.profitCents)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </aside>
      </div>
    </main>
  );
}

function Line({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className={styles.resultLine}>
      <dt>{label}</dt>
      <dd className={strong ? styles.strong : undefined}>{value}</dd>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  step,
  hint,
  error,
  wide,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  suffix?: string;
  step?: number;
  hint?: string;
  error?: string;
  wide?: boolean;
}) {
  const id = `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={`${styles.field} ${wide ? styles.fieldWide : ''}`}>
      <label htmlFor={id}>{label}</label>
      <span className={styles.affix}>
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input
          id={id}
          type="number"
          min={0}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          className={styles.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? `${id}-h` : undefined}
        />
        {suffix && <span aria-hidden="true">{suffix}</span>}
      </span>
      {error ? (
        <span id={`${id}-h`} className={styles.fieldErr}>
          <Icon name="alert" size={12} /> {error}
        </span>
      ) : (
        hint && (
          <span id={`${id}-h`} className={styles.hint}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}
