import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { getAdminTickets, replyTicket, setTicketStatus } from '@/api/endpoints';
import type { ContactChannel, Ticket, TicketCategory, TicketStatus } from '@/api/types';
import { Button, ChipGroup, ChipLink, Icon } from '@/components/ds';
import { brand } from '@/config/brand';
import { toast } from '@/features/toast/toast';
import { formatDate } from '@/lib/format';
import { channelLabel, ticketCategoryLabel, ticketStatusLabel } from '@/lib/labels';
import { TicketStatusBadge } from '@/pages/account/SupportPages';
import styles from './AdminSupport.module.css';

const CATEGORIES = Object.keys(ticketCategoryLabel) as TicketCategory[];
const STATUSES = Object.keys(ticketStatusLabel) as TicketStatus[];
const CHANNELS: { id: ContactChannel; label: string; hint: string }[] = [
  { id: 'site', label: 'Responder pelo site', hint: 'O cliente lê a resposta na conta dele.' },
  { id: 'whatsapp', label: 'Falei pelo WhatsApp', hint: 'Registre um resumo; a conversa fica no WhatsApp.' },
  { id: 'telefone', label: 'Liguei', hint: 'Registre um resumo da ligação.' },
  { id: 'email', label: 'Mandei e-mail', hint: 'Registre um resumo do e-mail.' },
];

const timeAgo = (iso: string) => {
  const h = Math.round((Date.now() - new Date(iso).getTime()) / 3_600_000);
  return h < 1 ? 'agora' : h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
};

export function AdminSupportPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const cat = (params.get('categoria') as TicketCategory | null) ?? undefined;
  const status = (params.get('status') as TicketStatus | null) ?? undefined;
  const selected = params.get('id');
  // Busca tudo uma vez e filtra aqui: assim os chips mostram a contagem de cada categoria.
  const all = useQuery({ queryKey: ['admin', 'tickets'], queryFn: ({ signal }) => getAdminTickets({}, signal) });
  const tickets = all.data ?? [];
  const visible = tickets.filter((t) => (!cat || t.category === cat) && (!status || t.status === status));
  const open = tickets.find((t) => t.id === selected);

  const href = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    const s = next.toString();
    return `/admin/suporte${s ? `?${s}` : ''}`;
  };

  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <span className="eyebrow">pedidos de ajuda dos clientes</span>
        <h1 className={styles.title}>Suporte</h1>
        <p className={styles.muted}>Responda pelo site ou registre o contato feito por WhatsApp, ligação ou e-mail. O cliente vê o histórico na conta dele.</p>
      </div>

      <div className={styles.filters}>
        <ChipGroup label="Filtrar por tipo de problema">
          <ChipLink to={href({ categoria: undefined, id: undefined })} active={!cat}>
            Todos · {tickets.length}
          </ChipLink>
          {CATEGORIES.filter((c) => tickets.some((t) => t.category === c) || c === cat).map((c) => (
            <ChipLink key={c} to={href({ categoria: c, id: undefined })} active={cat === c}>
              {ticketCategoryLabel[c]} · {tickets.filter((t) => t.category === c).length}
            </ChipLink>
          ))}
        </ChipGroup>
        <label className={styles.statusFilter}>
          <span>Status</span>
          <select value={status ?? ''} onChange={(e) => navigate(href({ status: e.target.value || undefined, id: undefined }))} className={styles.select}>
            <option value="">Todos</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ticketStatusLabel[s]} · {tickets.filter((t) => t.status === s).length}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.layout}>
        <section className={styles.listCol} aria-label="Pedidos de ajuda">
          {all.isPending ? (
            <p className={styles.muted}>Carregando…</p>
          ) : visible.length === 0 ? (
            <p className={styles.empty}>
              <Icon name="check" size={16} /> Nenhum pedido de ajuda com esse filtro.
            </p>
          ) : (
            <ul className={styles.list}>
              {visible.map((t) => (
                <li key={t.id}>
                  <Link to={href({ id: t.id })} className={styles.row} aria-current={t.id === selected ? 'true' : undefined}>
                    <span className={styles.rowTop}>
                      <span className={styles.num}>#{t.number}</span>
                      <TicketStatusBadge status={t.status} />
                      {t.prefersWhatsapp && (
                        <span className={styles.whatsTag}>
                          <Icon name="phone" size={12} /> WhatsApp
                        </span>
                      )}
                      <span className={styles.time}>{timeAgo(t.updatedAt)}</span>
                    </span>
                    <strong className={styles.rowCat}>{ticketCategoryLabel[t.category]}</strong>
                    <span className={styles.rowMeta}>
                      {t.customer.name}
                      {t.orderNumber ? ` · pedido #${t.orderNumber}` : ''}
                      {t.attachments.length ? ` · ${t.attachments.length} foto${t.attachments.length > 1 ? 's' : ''}` : ''}
                    </span>
                    <span className={styles.rowMsg}>{t.message}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.detailCol} aria-label="Detalhe do pedido de ajuda">
          {open ? <TicketDetail key={open.id} t={open} /> : <p className={styles.placeholder}>Escolha um pedido de ajuda na lista.</p>}
        </section>
      </div>
    </main>
  );
}

function TicketDetail({ t }: { t: Ticket }) {
  const qc = useQueryClient();
  const [channel, setChannel] = useState<ContactChannel>(t.prefersWhatsapp ? 'whatsapp' : 'site');
  const [text, setText] = useState('');
  const [after, setAfter] = useState<TicketStatus>('respondido');
  const digits = (t.whatsappNumber ?? '').replace(/\D/g, '');
  const firstName = t.customer.name.split(' ')[0];
  const waLink = digits
    ? `https://wa.me/55${digits}?text=${encodeURIComponent(`Oi, ${firstName}! Aqui é da ${brand.name}, sobre o seu pedido de ajuda #${t.number} (${ticketCategoryLabel[t.category].toLowerCase()}).`)}`
    : null;

  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin', 'tickets'] });
  const reply = useMutation({
    mutationFn: () => replyTicket(t.id, { channel, text, status: after }),
    onSuccess: () => {
      toast({ tone: 'success', title: channel === 'site' ? `Resposta enviada para ${firstName}.` : `Contato ${channelLabel[channel]} registrado.` });
      setText('');
      refresh();
    },
    onError: (e) => toast({ tone: 'error', title: 'Não deu para salvar.', detail: e instanceof ApiError ? e.message : String(e) }),
  });
  const setStatus = useMutation({
    mutationFn: (s: TicketStatus) => setTicketStatus(t.id, s),
    onSuccess: (r) => {
      toast({ tone: 'success', title: `#${r.number} agora está "${ticketStatusLabel[r.status]}".` });
      refresh();
    },
  });

  return (
    <article className={styles.detail} aria-labelledby="det-title">
      <header className={styles.detailHead}>
        <h2 id="det-title" className={styles.h2}>
          #{t.number} · {ticketCategoryLabel[t.category]}
        </h2>
        <TicketStatusBadge status={t.status} />
      </header>
      <dl className={styles.facts}>
        <div>
          <dt>Cliente</dt>
          <dd>
            {t.customer.name} · {t.customer.email}
          </dd>
        </div>
        <div>
          <dt>Pedido</dt>
          <dd>{t.orderNumber ? <Link to={`/admin/pedidos`}>#{t.orderNumber}</Link> : '—'}</dd>
        </div>
        <div>
          <dt>Aberto em</dt>
          <dd>{formatDate(t.createdAt)}</dd>
        </div>
        <div>
          <dt>Prefere</dt>
          <dd>{t.prefersWhatsapp ? `WhatsApp ${t.whatsappNumber ?? ''}` : 'resposta pelo site'}</dd>
        </div>
      </dl>

      {waLink && (
        <a href={waLink} target="_blank" rel="noopener noreferrer" className={styles.waBtn}>
          <Icon name="phone" size={16} /> Abrir conversa no WhatsApp
          <span className="visually-hidden"> (abre em nova aba)</span>
        </a>
      )}

      <div className={styles.thread}>
        <div className={styles.msgClient}>
          <span className={styles.who}>{t.customer.name} · {formatDate(t.createdAt)}</span>
          <p className={styles.text}>{t.message}</p>
          {t.attachments.length > 0 && (
            <ul className={styles.photos}>
              {t.attachments.map((a) => (
                <li key={a.id}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">
                    <img src={a.url} alt={`Foto do cliente: ${a.name}`} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        {t.messages.map((m) => (
          <div key={m.id} className={m.channel === 'site' ? styles.msgStore : styles.msgEvent}>
            <span className={styles.who}>
              {m.channel === 'site' ? 'Resposta pelo site' : `Contato ${channelLabel[m.channel]}`} · {formatDate(m.at)}
            </span>
            <p className={styles.text}>{m.text}</p>
          </div>
        ))}
      </div>

      <form
        className={styles.replyForm}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim().length >= 3) reply.mutate();
        }}
      >
        <fieldset className={styles.channels}>
          <legend className={styles.h3}>Responder ou registrar contato</legend>
          {CHANNELS.map((c) => (
            <label key={c.id} className={styles.channel}>
              <input type="radio" name="canal" checked={channel === c.id} onChange={() => setChannel(c.id)} />
              <span>
                <strong>{c.label}</strong>
                <span className={styles.muted}>{c.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className={styles.field}>
          <span className={styles.h3}>{channel === 'site' ? 'Mensagem para o cliente' : 'Resumo do contato (o cliente vê)'}</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className={styles.textarea} />
        </label>
        <div className={styles.replyActions}>
          <label className={styles.statusFilter}>
            <span>Depois disso, status</span>
            <select value={after} onChange={(e) => setAfter(e.target.value as TicketStatus)} className={styles.select}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ticketStatusLabel[s]}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" loading={reply.isPending} disabled={text.trim().length < 3}>
            {channel === 'site' ? 'Enviar resposta' : 'Registrar contato'}
          </Button>
        </div>
      </form>

      <div className={styles.quick}>
        {t.status !== 'em_analise' && (
          <Button size="sm" variant="secondary" onClick={() => setStatus.mutate('em_analise')}>
            Marcar em análise
          </Button>
        )}
        {t.status !== 'resolvido' && (
          <Button size="sm" variant="secondary" onClick={() => setStatus.mutate('resolvido')}>
            Marcar como resolvido
          </Button>
        )}
      </div>
    </article>
  );
}
