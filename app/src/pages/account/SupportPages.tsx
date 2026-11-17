import { useId, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { openTicket } from '@/api/endpoints';
import type { Ticket, TicketCategory, TicketStatus } from '@/api/types';
import { Badge, Button, ButtonLink, Icon, type BadgeTone } from '@/components/ds';
import { accountKeys, useMe, useMyOrders, useMyTicket, useMyTickets } from '@/features/account/queries';
import { toast } from '@/features/toast/toast';
import { formatDate } from '@/lib/format';
import { channelLabel, ticketCategoryLabel, ticketStatusLabel } from '@/lib/labels';
import { maskPhone } from '@/lib/masks';
import styles from './Account.module.css';

const CATEGORIES = Object.keys(ticketCategoryLabel) as TicketCategory[];
const MAX_FILES = 5;
const MAX_BYTES = 8 * 1024 * 1024;

const STATUS_BADGE: Record<TicketStatus, { tone: BadgeTone; icon: 'dot' | 'clock' | 'check' | 'checkDouble' }> = {
  aberto: { tone: 'neutral', icon: 'dot' },
  em_analise: { tone: 'warn', icon: 'clock' },
  respondido: { tone: 'marinho', icon: 'check' },
  resolvido: { tone: 'verde', icon: 'checkDouble' },
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const s = STATUS_BADGE[status];
  return (
    <Badge tone={s.tone} icon={s.icon}>
      {ticketStatusLabel[status]}
    </Badge>
  );
}

// ---------- Lista ----------
export function SupportListPage() {
  const tickets = useMyTickets();
  return (
    <section className={styles.section} aria-labelledby="suporte">
      <div className={styles.sectionHead}>
        <div>
          <h2 id="suporte" className={styles.h2}>
            Suporte
          </h2>
          <p className={styles.muted}>Algo deu errado com o pedido? Conte o que aconteceu e mande fotos. Respondemos por aqui ou pelo WhatsApp, como preferir.</p>
        </div>
        <ButtonLink to="/conta/suporte/novo">Pedir ajuda</ButtonLink>
      </div>
      {tickets.isPending ? (
        <p className={styles.muted}>Carregando…</p>
      ) : !tickets.data?.length ? (
        <div className={styles.empty}>
          <code className={styles.emptyCode}>tickets.length === 0</code>
          <p>Nenhum pedido de ajuda até agora. Bom sinal.</p>
        </div>
      ) : (
        <ul className={styles.list}>
          {tickets.data.map((t) => (
            <li key={t.id}>
              <Link to={`/conta/suporte/${t.id}`} className={styles.ticketRow}>
                <span className={styles.orderNum}>#{t.number}</span>
                <span className={styles.ticketMain}>
                  <strong>{ticketCategoryLabel[t.category]}</strong>
                  <span className={styles.muted}>
                    {t.orderNumber ? `Pedido #${t.orderNumber} · ` : ''}aberto em {formatDate(t.createdAt)}
                  </span>
                </span>
                <TicketStatusBadge status={t.status} />
                <Icon name="arrowRight" size={16} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Novo chamado ----------
/** Lê a imagem e reduz para no máximo 1600px (JPEG), para não mandar fotos de 10 MB. */
async function toDataUrl(file: File): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  if (file.size < 1_000_000) return raw; // pequena: manda como está
  try {
    const img = await Promise.race([
      new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = raw;
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
    ]);
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext('2d');
    if (!ctx) return raw;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } catch {
    return raw;
  }
}

export function NewTicketPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useMe();
  const orders = useMyOrders();
  const fileId = useId();
  const [category, setCategory] = useState<TicketCategory | ''>('');
  const [orderId, setOrderId] = useState(params.get('pedido') ?? '');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<{ name: string; dataUrl: string }[]>([]);
  const [fileError, setFileError] = useState('');
  const [whats, setWhats] = useState(false);
  const [whatsNumber, setWhatsNumber] = useState('');
  const [tried, setTried] = useState(false);

  // O perfil vem da API com o número só em dígitos; aqui ele aparece com a máscara.
  const whatsPhones = (me.data?.telefones ?? []).filter((p) => p.whatsapp).map((p) => ({ id: p.id, number: maskPhone(p.numero), primary: p.principal }));
  const number = whatsNumber || whatsPhones.find((p) => p.primary)?.number || whatsPhones[0]?.number || '';

  const m = useMutation({
    mutationFn: () =>
      openTicket({
        category: category as TicketCategory,
        ...(orderId ? { orderId } : {}),
        message,
        attachments: files,
        prefersWhatsapp: whats,
        ...(whats ? { whatsappNumber: number } : {}),
      }),
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: accountKeys.tickets });
      toast({ tone: 'success', title: `Pedido de ajuda #${t.number} aberto.`, detail: whats ? 'Vamos te chamar no WhatsApp.' : 'Avisamos por e-mail quando respondermos.' });
      navigate(`/conta/suporte/${t.id}`);
    },
  });
  const e = m.error instanceof ApiError ? Object.fromEntries(Object.entries(m.error.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {};
  const catError = tried && !category ? 'Escolha o tipo do problema.' : e.category;
  const msgError = tried && message.trim().length < 10 ? 'Conte o que aconteceu (pelo menos 10 caracteres).' : e.message;

  async function onFiles(ev: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(ev.target.files ?? []);
    ev.target.value = '';
    setFileError('');
    const room = MAX_FILES - files.length;
    if (list.length > room) setFileError(`No máximo ${MAX_FILES} fotos.`);
    const ok = list.filter((f) => f.type.startsWith('image/') && f.size <= MAX_BYTES).slice(0, room);
    if (ok.length < Math.min(list.length, room)) setFileError('Só imagens de até 8 MB.');
    const read = await Promise.all(ok.map(async (f) => ({ name: f.name, dataUrl: await toDataUrl(f) })));
    setFiles((fs) => [...fs, ...read]);
  }

  return (
    <form
      className={styles.section}
      aria-labelledby="novo"
      onSubmit={(ev) => {
        ev.preventDefault();
        setTried(true);
        if (!category || message.trim().length < 10) return;
        m.mutate();
      }}
      noValidate
    >
      <div>
        <Link to="/conta/suporte" className={styles.back}>
          <Icon name="arrowLeft" size={16} /> Suporte
        </Link>
        <h2 id="novo" className={styles.h2}>
          Pedir ajuda
        </h2>
        <p className={styles.muted}>Quanto mais detalhe e foto, mais rápido a gente resolve.</p>
      </div>

      <fieldset className={styles.card} aria-describedby={catError ? 'cat-err' : undefined}>
        <legend className={styles.h3}>1. O que aconteceu?</legend>
        <div className={styles.catGrid}>
          {CATEGORIES.map((c) => (
            <label key={c} className={styles.catOption}>
              <input type="radio" name="categoria" value={c} checked={category === c} onChange={() => setCategory(c)} />
              {ticketCategoryLabel[c]}
            </label>
          ))}
        </div>
        {catError && (
          <p id="cat-err" className={styles.err} role="alert">
            <Icon name="alert" size={14} /> {catError}
          </p>
        )}
      </fieldset>

      <div className={styles.card}>
        <label className={styles.selectField}>
          <span className={styles.h3}>2. É sobre qual pedido?</span>
          <select value={orderId} onChange={(ev) => setOrderId(ev.target.value)} className={styles.select}>
            <option value="">Não é sobre um pedido específico</option>
            {(orders.data ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                #{o.number} · {formatDate(o.createdAt)} · {o.items.map((i) => i.title).join(', ')}
              </option>
            ))}
          </select>
        </label>
        {e.orderId && <p className={styles.err}>{e.orderId}</p>}
      </div>

      <div className={styles.card}>
        <label htmlFor="msg" className={styles.h3}>
          3. Conte o que aconteceu
        </label>
        <textarea
          id="msg"
          className={styles.textarea}
          rows={5}
          value={message}
          onChange={(ev) => setMessage(ev.target.value)}
          placeholder="Ex.: a placa chegou com uma ponta quebrada; a caixa estava amassada."
          aria-invalid={msgError ? true : undefined}
          aria-describedby="msg-meta"
          maxLength={2000}
        />
        <div id="msg-meta" className={styles.meta}>
          {msgError ? (
            <span className={styles.err}>
              <Icon name="alert" size={14} /> {msgError}
            </span>
          ) : (
            <span>Pedido, o que veio, o que esperava.</span>
          )}
          <span className={styles.mono}>{message.length}/2000</span>
        </div>

        <div className={styles.uploader}>
          <span className={styles.h3}>Fotos (opcional, até {MAX_FILES})</span>
          <ul className={styles.thumbs}>
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className={styles.thumb}>
                <img src={f.dataUrl} alt={`Foto anexada: ${f.name}`} />
                <button type="button" className={styles.thumbRemove} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} aria-label={`Remover ${f.name}`}>
                  <Icon name="x" size={14} />
                </button>
              </li>
            ))}
            {files.length < MAX_FILES && (
              <li>
                <label htmlFor={fileId} className={styles.addPhoto}>
                  <Icon name="image" size={22} />
                  Adicionar foto
                </label>
                <input id={fileId} type="file" accept="image/*" multiple onChange={onFiles} className="visually-hidden" />
              </li>
            )}
          </ul>
          {fileError && (
            <p className={styles.err} role="alert">
              <Icon name="alert" size={14} /> {fileError}
            </p>
          )}
        </div>
      </div>

      <div className={styles.card}>
        <span className={styles.h3}>4. Como prefere que a gente responda?</span>
        <label className={styles.check}>
          <input type="checkbox" checked={whats} onChange={(ev) => setWhats(ev.target.checked)} />
          Prefiro ser respondido pelo WhatsApp
        </label>
        <p className={styles.muted}>{whats ? 'A gente te chama no WhatsApp e a conversa segue por lá.' : 'Respondemos aqui na sua conta e avisamos por e-mail.'}</p>
        {whats &&
          (whatsPhones.length > 1 ? (
            <label className={styles.selectField}>
              <span className={styles.label}>Número do WhatsApp</span>
              <select value={number} onChange={(ev) => setWhatsNumber(ev.target.value)} className={styles.select}>
                {whatsPhones.map((p) => (
                  <option key={p.id}>{p.number}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className={styles.selectField}>
              <span className={styles.label}>Número do WhatsApp</span>
              <input
                type="tel"
                className={styles.select}
                value={number}
                onChange={(ev) => setWhatsNumber(maskPhone(ev.target.value))}
                placeholder="(34) 90000-0000"
                aria-invalid={e.whatsappNumber ? true : undefined}
              />
              {e.whatsappNumber && <span className={styles.err}>{e.whatsappNumber}</span>}
            </label>
          ))}
      </div>

      <div className={styles.saveBar}>
        <Button type="submit" loading={m.isPending}>
          Enviar pedido de ajuda
        </Button>
      </div>
    </form>
  );
}

// ---------- Detalhe ----------
export function TicketPage() {
  const { id = '' } = useParams();
  const q = useMyTicket(id);
  if (q.isError) return <p role="alert">Não encontramos esse pedido de ajuda.</p>;
  if (!q.data) return <p className={styles.muted}>Carregando…</p>;
  return <TicketView t={q.data} />;
}

function TicketView({ t }: { t: Ticket }) {
  return (
    <section className={styles.section} aria-labelledby="chamado">
      <div>
        <Link to="/conta/suporte" className={styles.back}>
          <Icon name="arrowLeft" size={16} /> Suporte
        </Link>
        <div className={styles.ticketTitle}>
          <h2 id="chamado" className={styles.h2}>
            #{t.number} · {ticketCategoryLabel[t.category]}
          </h2>
          <TicketStatusBadge status={t.status} />
        </div>
        <p className={styles.muted}>
          Aberto em {formatDate(t.createdAt)}
          {t.orderNumber && (
            <>
              {' '}
              · <Link to={`/pedido/${t.orderId}`}>pedido #{t.orderNumber}</Link>
            </>
          )}
        </p>
      </div>

      <ol className={styles.thread}>
        <li className={`${styles.msg} ${styles.msgClient}`}>
          <span className={styles.msgWho}>Você · {formatDate(t.createdAt)}</span>
          <p className={styles.msgText}>{t.message}</p>
          {t.attachments.length > 0 && (
            <ul className={styles.thumbs}>
              {t.attachments.map((a) => (
                <li key={a.id} className={styles.thumb}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">
                    <img src={a.url} alt={`Foto anexada: ${a.name}`} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </li>
        {t.messages.map((m) =>
          m.channel === 'site' ? (
            <li key={m.id} className={`${styles.msg} ${styles.msgStore}`}>
              <span className={styles.msgWho}>Equipe da loja · {formatDate(m.at)}</span>
              <p className={styles.msgText}>{m.text}</p>
            </li>
          ) : (
            <li key={m.id} className={styles.msgEvent}>
              <Icon name="phone" size={16} />
              <span>
                Falamos com você {channelLabel[m.channel]} em {formatDate(m.at)}. <span className={styles.muted}>{m.text}</span>
              </span>
            </li>
          ),
        )}
        {t.messages.length === 0 && (
          <li className={styles.msgEvent}>
            <Icon name="clock" size={16} />
            <span>
              {t.prefersWhatsapp ? `Recebemos. Vamos te chamar no WhatsApp ${t.whatsappNumber ?? ''} em breve.` : 'Recebemos. Respondemos por aqui e avisamos por e-mail.'}
            </span>
          </li>
        )}
      </ol>
    </section>
  );
}
