import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { addPurchase, addStockAdjustment, deletePurchase, getPurchases, getStock } from '@/api/endpoints';
import type { Cor } from '@/api/endpoints';
import { useCores } from '@/api/queries';
import type { Material, StockLine } from '@/api/types';
import { Badge, Button, EntradaDeData, Icon } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { formatDate, formatMoney } from '@/lib/format';
import { materialShort } from '@/lib/labels';
import { filVar } from '@/lib/palettes';
import styles from './AdminFinance.module.css';
import { AdminHeader } from '@/layouts/AdminHeader';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const kg = (g: number) => `${(g / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;

const STATUS = {
  comprar: { tone: 'danger', icon: 'alert', label: 'Comprar agora' },
  em_breve: { tone: 'warn', icon: 'clock', label: 'Comprar em breve' },
  ok: { tone: 'neutral', icon: 'check', label: 'OK' },
} as const;

export function AdminStockPage() {
  const stock = useQuery({ queryKey: ['admin', 'stock'], queryFn: ({ signal }) => getStock(signal) });
  // O estoque ainda é mock (módulo 11); os nomes das cores já vêm do catálogo real.
  const filaments = useCores();
  const colors = new Map((filaments.data ?? []).map((f) => [f.slug, f]));
  const t = stock.data?.totals;
  const lines = stock.data?.lines ?? [];

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="dados de exemplo · estimativa"
        title="Estoque e compras"
        lead={
          <>
            Controle simples para saber <strong>quando comprar</strong> cada cor. O consumo é estimado pelas peças impressas (gramas por peça + perda de purga, falha e
            umidade definida na <Link to="/admin/calculadora">calculadora</Link>). Quando quiser, pese os rolos e atualize o saldo.
          </>
        }
      />

      {stock.isError && (
        <p role="alert" className={styles.error}>
          <Icon name="alert" size={16} /> Não foi possível carregar o estoque.
        </p>
      )}
      {!stock.data ? (
        !stock.isError && <p className={styles.muted}>Carregando…</p>
      ) : (
        <>
          <ul className={styles.kpis} aria-label="Resumo do estoque">
            <li className={styles.kpi}>
              <span className={styles.kpiHead}>
                <Icon name="alert" size={16} />
                <span className="eyebrow">Comprar agora</span>
              </span>
              <span className={styles.kpiValue}>{lines.filter((l) => l.status === 'comprar').length}</span>
              <span className={styles.kpiHint}>não cobre os pedidos em aberto</span>
            </li>
            <li className={styles.kpi}>
              <span className={styles.kpiHead}>
                <Icon name="clock" size={16} />
                <span className="eyebrow">Comprar em breve</span>
              </span>
              <span className={styles.kpiValue}>{lines.filter((l) => l.status === 'em_breve').length}</span>
              <span className={styles.kpiHint}>dura menos que o alerta configurado</span>
            </li>
            <li className={styles.kpi}>
              <span className={styles.kpiHead}>
                <Icon name="box" size={16} />
                <span className="eyebrow">Em estoque (estimado)</span>
              </span>
              <span className={styles.kpiValue}>{kg(t!.remainingG)}</span>
              <span className={styles.kpiHint}>≈ {formatMoney(t!.stockValueCents)} pelo custo médio</span>
            </li>
            <li className={styles.kpi}>
              <span className={styles.kpiHead}>
                <Icon name="file" size={16} />
                <span className="eyebrow">Pedidos em aberto precisam</span>
              </span>
              <span className={styles.kpiValue}>{kg(t!.pendingNeedG)}</span>
              <span className={styles.kpiHint}>pagos, na fila e atrasados</span>
            </li>
          </ul>

          <section className={styles.card} aria-labelledby="cores">
            <div className={styles.cardHead}>
              <h2 id="cores" className={styles.h2}>
                Por cor
              </h2>
              <span className={styles.legend} aria-hidden="true">
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} data-kind="stock" /> sobra estimada
                </span>
                <span className={styles.legendItem}>
                  <span className={styles.legendSwatch} data-kind="need" /> pedidos em aberto
                </span>
              </span>
            </div>
            <ul className={styles.stockList}>
              {lines.map((l) => (
                <StockRow key={`${l.colorId}-${l.material}`} line={l} color={colors.get(l.colorId)} />
              ))}
            </ul>
          </section>

          <Purchases colors={filaments.data ?? []} />
        </>
      )}
    </main>
  );
}

function StockRow({ line: l, color }: { line: StockLine; color?: Cor }) {
  const qc = useQueryClient();
  const [weighing, setWeighing] = useState(false);
  const [grams, setGrams] = useState('');
  const s = STATUS[l.status];
  const scale = Math.max(l.remainingG, l.pendingNeedG, 1000);
  const name = `${color?.nome ?? l.colorId} ${materialShort[l.material]}`;

  const save = useMutation({
    mutationFn: () => addStockAdjustment({ date: today(), colorId: l.colorId, material: l.material, remainingG: Number(grams) }),
    onSuccess: () => {
      notify.ok(`Saldo de ${name} atualizado para ${Number(grams).toLocaleString('pt-BR')} g.`);
      setWeighing(false);
      setGrams('');
      void qc.invalidateQueries({ queryKey: ['admin', 'stock'] });
    },
    onError: (e) => notifyFromProblem(e, { title: 'Não deu para salvar a pesagem.' }),
  });

  return (
    <li className={styles.stockRow} aria-label={`${name}: ${s.label}`}>
      <span className={styles.stockSwatch} style={{ background: filVar(l.colorId) }} aria-hidden="true" />
      <div className={styles.stockMain}>
        <div className={styles.stockTitle}>
          <strong>{name}</strong>
          <Badge tone={s.tone} icon={s.icon}>
            {s.label}
          </Badge>
        </div>
        <div className={styles.stockBar} aria-hidden="true">
          <span className={styles.stockFill} style={{ width: `${(l.remainingG / scale) * 100}%` }} />
          {l.pendingNeedG > 0 && <span className={styles.stockNeed} style={{ left: `${Math.min(100, (l.pendingNeedG / scale) * 100)}%` }} />}
        </div>
        <p className={styles.stockFacts}>
          <span>
            sobra <strong>{l.remainingG.toLocaleString('pt-BR')} g</strong>
          </span>
          <span>pedidos em aberto: {l.pendingNeedG.toLocaleString('pt-BR')} g</span>
          {l.piecesPossible !== null && (
            <span>
              dá para <strong>~{l.piecesPossible} peça{l.piecesPossible === 1 ? '' : 's'}</strong> (média de {l.avgGramsPerPiece} g desta cor por peça)
            </span>
          )}
          <span>{l.daysLeft === null ? 'sem consumo recente' : `dura ~${l.daysLeft} dia${l.daysLeft === 1 ? '' : 's'}`}</span>
          <span>{l.usedLast30dG.toLocaleString('pt-BR')} g nos últimos 30 dias</span>
          <span>custo médio {formatMoney(l.avgCentsPerKg)}/kg</span>
          {l.adjustedAt && <span>pesado em {formatDate(l.adjustedAt)}</span>}
        </p>
      </div>
      <div className={styles.stockSide}>
        {l.suggestedBuyKg > 0 && (
          <span className={styles.suggest}>
            {l.status === 'ok' ? 'para os próximos 30 dias: ' : 'comprar '}
            <strong>{l.suggestedBuyKg} kg</strong>
          </span>
        )}
        {weighing ? (
          <form
            className={styles.weighForm}
            onSubmit={(e) => {
              e.preventDefault();
              if (grams !== '' && Number(grams) >= 0) save.mutate();
            }}
          >
            <label className={styles.inlineField}>
              <span className="visually-hidden">Quantos gramas sobraram de {name}</span>
              <input type="number" min={0} step={10} value={grams} onChange={(e) => setGrams(e.target.value)} className={styles.smallInput} placeholder="gramas" autoFocus />
            </label>
            <Button type="submit" size="sm" variant="secondary" loading={save.isPending}>
              Salvar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWeighing(false)}>
              Cancelar
            </Button>
          </form>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setWeighing(true)}>
            Pesei os rolos<span className="visually-hidden"> de {name}</span>
          </Button>
        )}
      </div>
    </li>
  );
}

function Purchases({ colors }: { colors: Cor[] }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'purchases'], queryFn: ({ signal }) => getPurchases(signal) });
  const empty = { date: today(), colorId: colors[0]?.slug ?? '', material: 'pla' as Material, spools: '1', kgPerSpool: '1', total: '', supplier: '' };
  const [f, setF] = useState(empty);
  const dataId = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const names = new Map(colors.map((c) => [c.slug, c.nome]));
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin', 'purchases'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'stock'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'sales'] });
  };

  const add = useMutation({
    mutationFn: () =>
      addPurchase({
        date: f.date,
        colorId: f.colorId || colors[0]?.slug || '',
        material: f.material,
        spools: Number(f.spools),
        kgPerSpool: Number(f.kgPerSpool),
        totalCents: Math.round(Number(f.total.replace(',', '.')) * 100),
        ...(f.supplier.trim() ? { supplier: f.supplier.trim() } : {}),
      }),
    onSuccess: (p) => {
      notify.created(`Compra registrada: ${p.spools} × ${p.kgPerSpool} kg de ${names.get(p.colorId) ?? p.colorId}.`);
      setF({ ...empty, colorId: f.colorId });
      setErrors({});
      refresh();
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])));
      notifyFromProblem(e, { title: 'Não deu para registrar a compra.' });
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deletePurchase(id),
    onSuccess: () => {
      notify.ok('Compra removida.');
      refresh();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };
  const err = (k: string) =>
    errors[k] ? (
      <span className={styles.fieldErr}>
        <Icon name="alert" size={12} /> {errors[k]}
      </span>
    ) : null;
  const totalKg = (list.data ?? []).reduce((a, p) => a + p.spools * p.kgPerSpool, 0);
  const totalCents = (list.data ?? []).reduce((a, p) => a + p.totalCents, 0);

  return (
    <section className={styles.card} aria-labelledby="compras">
      <div className={styles.cardHead}>
        <h2 id="compras" className={styles.h2}>
          Compras de filamento
        </h2>
        <span className={styles.muted}>
          {totalKg.toLocaleString('pt-BR')} kg · {formatMoney(totalCents)} no total
        </span>
      </div>

      <form className={styles.purchaseForm} onSubmit={submit} noValidate aria-label="Registrar compra">
        {/* Div e não label: o campo de data tem dois controles (texto e calendário), e o rótulo aponta para o texto. */}
        <div className={styles.field}>
          <label htmlFor={dataId}>Data</label>
          <EntradaDeData id={dataId} value={f.date} onChange={(v) => setF({ ...f, date: v })} obrigatorio inputClassName={styles.input} />
          {err('date')}
        </div>
        <label className={styles.field}>
          <span>Cor</span>
          <select value={f.colorId || colors[0]?.slug} onChange={(e) => setF({ ...f, colorId: e.target.value })} className={styles.input}>
            {colors.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.nome}
              </option>
            ))}
          </select>
          {err('colorId')}
        </label>
        <label className={styles.field}>
          <span>Material</span>
          <select value={f.material} onChange={(e) => setF({ ...f, material: e.target.value as Material })} className={styles.input}>
            <option value="pla">PLA</option>
            <option value="petg">PETG</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Rolos</span>
          <input type="number" min={1} value={f.spools} onChange={(e) => setF({ ...f, spools: e.target.value })} className={styles.input} />
          {err('spools')}
        </label>
        <label className={styles.field}>
          <span>kg por rolo</span>
          <input type="number" min={0.1} step={0.1} value={f.kgPerSpool} onChange={(e) => setF({ ...f, kgPerSpool: e.target.value })} className={styles.input} />
          {err('kgPerSpool')}
        </label>
        <label className={styles.field}>
          <span>Valor total (R$)</span>
          <input inputMode="decimal" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} className={styles.input} placeholder="199,80" />
          {err('totalCents')}
        </label>
        <label className={`${styles.field} ${styles.fieldWide}`}>
          <span>Fornecedor (opcional)</span>
          <input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className={styles.input} />
        </label>
        <div className={styles.formActions}>
          <Button type="submit" size="sm" loading={add.isPending}>
            Registrar compra
          </Button>
        </div>
      </form>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Compras registradas</caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Cor</th>
              <th scope="col">Material</th>
              <th scope="col" className={styles.num}>
                Quantidade
              </th>
              <th scope="col" className={styles.num}>
                Valor
              </th>
              <th scope="col" className={styles.num}>
                R$/kg
              </th>
              <th scope="col">Fornecedor</th>
              <th scope="col">
                <span className="visually-hidden">Ação</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(list.data ?? []).map((p) => {
              const kgs = p.spools * p.kgPerSpool;
              return (
                <tr key={p.id}>
                  <td className={styles.mono}>{formatDate(p.date)}</td>
                  <td>
                    <span className={styles.colorCell}>
                      <span className={styles.dotSwatch} style={{ background: filVar(p.colorId) }} aria-hidden="true" />
                      {names.get(p.colorId) ?? p.colorId}
                    </span>
                  </td>
                  <td>{materialShort[p.material]}</td>
                  <td className={styles.num}>
                    {p.spools} × {p.kgPerSpool.toLocaleString('pt-BR')} kg
                  </td>
                  <td className={styles.num}>{formatMoney(p.totalCents)}</td>
                  <td className={styles.num}>{formatMoney(Math.round(p.totalCents / kgs))}</td>
                  <td className={styles.muted}>{p.supplier ?? '—'}</td>
                  <td>
                    <Button size="sm" variant="ghost" onClick={() => remove.mutate(p.id)}>
                      Remover<span className="visually-hidden"> compra de {formatDate(p.date)}</span>
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
