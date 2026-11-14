import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getQuotes, getWaitlist, setQuoteStatus } from '@/api/endpoints';
import type { Quote, QuoteStatus } from '@/api/types';
import { Badge, Icon } from '@/components/ds';
import { toast } from '@/features/toast/toast';
import { formatDate } from '@/lib/format';
import { quoteKindLabel, quoteStatusLabel } from '@/lib/labels';
import styles from './AdminFinance.module.css';

const STATUSES = Object.keys(quoteStatusLabel) as QuoteStatus[];

function StatusSelect({ quote }: { quote: Quote }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (s: QuoteStatus) => setQuoteStatus(quote.id, s),
    onSuccess: (q) => {
      qc.setQueryData<Quote[]>(['admin', 'quotes'], (old) => old?.map((x) => (x.id === q.id ? q : x)));
      toast({ tone: 'success', title: `Orçamento ${q.number}: ${quoteStatusLabel[q.status]}` });
    },
    onError: () => toast({ tone: 'error', title: 'Não deu para mudar o status. Tente de novo.' }),
  });
  return (
    <select
      aria-label={`Status do orçamento ${quote.number}`}
      value={quote.status}
      disabled={m.isPending}
      onChange={(e) => m.mutate(e.target.value as QuoteStatus)}
      className={styles.select}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {quoteStatusLabel[s]}
        </option>
      ))}
    </select>
  );
}

/** Orçamentos de empresas (/empresas) e lista de espera dos produtos "em breve". */
export function AdminQuotesPage() {
  const quotes = useQuery({ queryKey: ['admin', 'quotes'], queryFn: ({ signal }) => getQuotes(signal) });
  const waitlist = useQuery({ queryKey: ['admin', 'waitlist'], queryFn: ({ signal }) => getWaitlist(signal) });
  const open = (quotes.data ?? []).filter((q) => q.status !== 'fechado' && q.status !== 'perdido').length;

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <div>
          <span className="eyebrow">quem pediu e quem está esperando</span>
          <h1 className={styles.title}>Orçamentos e lista de espera</h1>
          <p className={styles.lead}>
            Pedidos de orçamento vindos da página de empresas e quantas pessoas pediram aviso de cada produto que ainda não saiu. Use a lista de espera para
            decidir o que imprimir primeiro.
          </p>
        </div>
      </div>

      <section className={styles.card} aria-labelledby="orc-h">
        <div className={styles.cardHead}>
          <h2 id="orc-h" className={styles.h2}>
            Orçamentos
          </h2>
          <span className={styles.muted}>{quotes.data ? `${open} em aberto de ${quotes.data.length}` : '…'}</span>
        </div>
        {quotes.isError ? (
          <p className={styles.error} role="alert">
            <Icon name="alert" size={16} /> Não carregou os orçamentos.
          </p>
        ) : quotes.data && quotes.data.length === 0 ? (
          <p className={styles.muted}>Nenhum orçamento ainda. Quando uma empresa pedir, aparece aqui.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Nº</th>
                  <th scope="col">Empresa e contato</th>
                  <th scope="col">O quê</th>
                  <th scope="col" className={styles.num}>
                    Qtd.
                  </th>
                  <th scope="col">Para quando</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {(quotes.data ?? []).map((q) => (
                  <tr key={q.id}>
                    <td className={styles.mono}>{q.number}</td>
                    <td>
                      <strong>{q.company}</strong>
                      <div className={styles.muted}>
                        {q.contactName} · {q.email} · {q.phone}
                      </div>
                      <div className={styles.muted}>“{q.message}”</div>
                      {q.attachmentUrl && (
                        <a href={q.attachmentUrl} target="_blank" rel="noreferrer">
                          Ver anexo
                        </a>
                      )}
                    </td>
                    <td>{quoteKindLabel[q.kind]}</td>
                    <td className={styles.num}>{q.quantity}</td>
                    <td>{q.neededBy ? formatDate(q.neededBy) : <span className={styles.muted}>sem data</span>}</td>
                    <td>
                      <StatusSelect quote={q} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card} aria-labelledby="wait-h">
        <div className={styles.cardHead}>
          <h2 id="wait-h" className={styles.h2}>
            Lista de espera
          </h2>
          <span className={styles.muted}>pessoas que pediram “me avise quando sair”</span>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Produto</th>
                <th scope="col">Previsão</th>
                <th scope="col" className={styles.num}>
                  Esperando
                </th>
              </tr>
            </thead>
            <tbody>
              {(waitlist.data ?? []).map((w) => (
                <tr key={w.slug}>
                  <td>{w.title}</td>
                  <td>{w.expectedLabel ? <Badge tone="marinho">{w.expectedLabel}</Badge> : <span className={styles.muted}>sem previsão</span>}</td>
                  <td className={styles.num}>{w.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* TODO(decisão): disparo do e-mail "saiu!" — automático ao publicar o produto ou manual por aqui? */}
        <p className={styles.muted}>O aviso por e-mail sai quando o produto for publicado (a definir se automático ou manual).</p>
      </section>
    </main>
  );
}
