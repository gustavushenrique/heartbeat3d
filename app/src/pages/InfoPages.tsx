import { useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { getChangelog, sendQuote, subscribeNewsletter } from '@/api/endpoints';
import type { QuoteKind } from '@/api/types';
import { Button, ButtonLink, CampoDeData, Icon, PlatePreview, TextField, type IconName } from '@/components/ds';
import { brand } from '@/config/brand';
import { useFilaPublica } from '@/api/queries';
import { formatDate } from '@/lib/format';
import { quoteKindLabel } from '@/lib/labels';
import { maskPhone } from '@/lib/masks';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import styles from './Info.module.css';

// ---------- Quem faz ----------
const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'pencil', title: '1. Modelagem', text: 'Cada placa nasce num arquivo 3D. O texto vira geometria por um script próprio, com letra grossa o bastante para ler de longe.' },
  { icon: 'file', title: '2. Fatiamento', text: 'O arquivo é fatiado camada por camada, com as trocas de cor programadas para o AMS Lite.' },
  { icon: 'clock', title: '3. Impressão', text: 'A placa é impressa de cabeça para baixo na placa texturizada, lisa, de efeito fibra ou diamante. É daí que vem o acabamento da frente.' },
  { icon: 'check', title: '4. Conferência', text: 'Texto, cores e acabamento são conferidos peça a peça. Se não ficou bom, imprime de novo.' },
  { icon: 'box', title: '5. Embalagem', text: 'Embalada à mão. Se for presente, vai com o cartão e a mensagem que você escreveu.' },
];

export function AboutPage() {
  const { map } = usePaletteMap();
  const queue = useFilaPublica();
  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <span className="eyebrow">whoami</span>
          <h1 className={styles.title}>Uma pessoa, uma impressora e muito café.</h1>
          {/* TODO(decisão): texto pessoal do dono (história, foto, por que começou). */}
          <p className={styles.lead}>
            A {brand.name} é uma oficina pequena em {brand.city}. [DEFINIR: história em 2 ou 3 frases. Quem você é, por que começou a imprimir placas para
            quem é de tecnologia e o que você mais gosta de fazer.]
          </p>
          <div className={styles.facts}>
            <span>
              <strong>{queue.data?.pecas_na_fila ?? '…'}</strong> peças na fila agora
            </span>
            <span>
              prazo atual: <strong>{queue.data?.prazo_atual_dias ?? '…'} dias úteis</strong>
            </span>
          </div>
        </div>
        <div className={styles.photoSlot} role="img" aria-label="Espaço para a foto do dono com a impressora">
          [FOTO: você e a impressora]
        </div>
      </section>

      <section aria-labelledby="maquina" className={styles.split}>
        <div>
          <h2 id="maquina" className={styles.h2}>
            A máquina
          </h2>
          <p className={styles.text}>
            Uma Bambu Lab A1 com AMS Lite: quatro rolos de filamento trocando sozinhos durante a impressão. É por isso que as placas saem com até três cores
            sem pintura nenhuma.
          </p>
          <p className={styles.text}>Material: PLA para ambientes internos e PETG para o que pega sol, calor ou umidade.</p>
        </div>
        <PlatePreview palette={coresDoSlug(map, 'dark')} texture="texturizada" size="md" lines={['$ uptime', 'imprimindo desde 2026']} />
      </section>

      <section aria-labelledby="processo" className={styles.section}>
        <h2 id="processo" className={styles.h2}>
          Do arquivo à sua porta
        </h2>
        <ol className={styles.steps}>
          {STEPS.map((s) => (
            <li key={s.title} className={styles.step}>
              <Icon name={s.icon} size={22} />
              <strong>{s.title}</strong>
              <span>{s.text}</span>
            </li>
          ))}
        </ol>
        <div className={styles.photoRow}>
          <div className={styles.photoSmall}>[VÍDEO timelapse de uma impressão]</div>
          <div className={styles.photoSmall}>[FOTO detalhe do acabamento]</div>
          <div className={styles.photoSmall}>[FOTO bancada]</div>
        </div>
      </section>

      <section className={styles.cta}>
        <p className={styles.ctaText}>Quer ver uma placa sua saindo da impressora?</p>
        <div className={styles.ctaActions}>
          <ButtonLink to="/monte-sua-placa">Monte a sua placa</ButtonLink>
          <ButtonLink to="/catalogo" variant="secondary">
            Ver catálogo
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}

// ---------- Changelog + inscrição ----------
export function NewsletterForm({ compact }: { compact?: boolean }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const m = useMutation({ mutationFn: () => subscribeNewsletter({ email, consent }) });
  const e = m.error instanceof ApiError ? Object.fromEntries(Object.entries(m.error.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {};

  if (m.isSuccess) {
    return (
      <p className={styles.subscribed} role="status">
        <Icon name="check" size={16} /> Inscrito. Seu cupom de boas-vindas: <code>{m.data.coupon}</code>
      </p>
    );
  }
  return (
    <form
      className={compact ? `${styles.newsletter} ${styles.newsletterCompact}` : styles.newsletter}
      aria-label={compact ? 'Assinar novidades (rodapé)' : 'Receber o changelog por e-mail'}
      onSubmit={(ev) => {
        ev.preventDefault();
        m.mutate();
      }}
      noValidate
    >
      <TextField label="Seu e-mail" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} className={styles.nlField} />
      <label className={styles.consent}>
        <input type="checkbox" checked={consent} onChange={(ev) => setConsent(ev.target.checked)} />
        {/* TODO(decisão): frequência dos e-mails. */}
        Quero receber as novidades da loja por e-mail. Dá para sair quando quiser.
      </label>
      {e.consent && (
        <span className={styles.err}>
          <Icon name="alert" size={14} /> {e.consent}
        </span>
      )}
      <Button type="submit" variant="secondary" loading={m.isPending}>
        Assinar o changelog
      </Button>
    </form>
  );
}

export function ChangelogPage() {
  const q = useQuery({ queryKey: ['changelog'], queryFn: ({ signal }) => getChangelog(signal), staleTime: 60_000 });
  return (
    <main className={`container ${styles.page} ${styles.narrow}`}>
      <header className={styles.headBlock}>
        <span className="eyebrow">git log --oneline</span>
        <h1 className={styles.title}>Changelog</h1>
        <p className={styles.lead}>O que mudou na loja, em formato de release notes. Produto novo, acabamento novo, tela nova.</p>
      </header>
      <section className={styles.card} aria-labelledby="assinar">
        <h2 id="assinar" className={styles.h3}>
          Receba por e-mail
        </h2>
        <p className={styles.text}>Uma vez por mês, só novidade. Quem assina ganha um cupom de boas-vindas.</p>
        <NewsletterForm />
      </section>
      {q.isPending ? (
        <p className={styles.text}>Carregando…</p>
      ) : (
        <ol className={styles.releases}>
          {(q.data ?? []).map((r) => (
            <li key={r.version} className={styles.release}>
              <div className={styles.releaseHead}>
                <code className={styles.version}>{r.version}</code>
                <time dateTime={r.date} className={styles.date}>
                  {formatDate(r.date)}
                </time>
              </div>
              <h2 className={styles.h3}>{r.title}</h2>
              <ul className={styles.changes}>
                {r.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}

// ---------- Pedidos para empresas ----------
const KINDS: { id: QuoteKind; label: string; hint: string }[] = [
  { id: 'sala_reuniao', label: quoteKindLabel.sala_reuniao, hint: 'Uma por sala, com nome criativo.' },
  { id: 'brinde_time', label: quoteKindLabel.brinde_time, hint: 'Chaveiros, placas de mesa, kits.' },
  { id: 'porta_escritorio', label: quoteKindLabel.porta_escritorio, hint: 'Setores, banheiro, copa.' },
  { id: 'evento', label: quoteKindLabel.evento, hint: 'Lembrança para participantes.' },
  { id: 'outro', label: quoteKindLabel.outro, hint: 'Conte na mensagem.' },
];

async function readFile(f: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

export function BusinessPage() {
  const [f, setF] = useState({ company: '', cnpj: '', contactName: '', email: '', phone: '', kind: '' as QuoteKind | '', quantity: '10', neededBy: '', message: '' });
  const [file, setFile] = useState<{ name: string; dataUrl: string } | null>(null);
  const m = useMutation({
    mutationFn: () =>
      sendQuote({
        company: f.company,
        ...(f.cnpj.trim() ? { cnpj: f.cnpj.trim() } : {}),
        contactName: f.contactName,
        email: f.email,
        phone: f.phone,
        kind: f.kind as QuoteKind,
        quantity: Number(f.quantity),
        ...(f.neededBy ? { neededBy: f.neededBy } : {}),
        message: f.message,
        ...(file ? { attachment: file } : {}),
      }),
  });
  const e = m.error instanceof ApiError ? Object.fromEntries(Object.entries(m.error.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {};

  async function onFile(ev: ChangeEvent<HTMLInputElement>) {
    const x = ev.target.files?.[0];
    if (x && x.type.startsWith('image/') && x.size < 5_000_000) setFile({ name: x.name, dataUrl: await readFile(x) });
  }

  if (m.isSuccess) {
    return (
      <main className={`container ${styles.page} ${styles.narrow}`}>
        <section className={styles.card} role="status">
          <code className={styles.version}>202 Accepted</code>
          <h1 className={styles.title}>Pedido de orçamento #{m.data.number} recebido</h1>
          <p className={styles.text}>
            Vamos responder no e-mail <strong>{m.data.email}</strong> ou no WhatsApp em [DEFINIR] dias úteis. {/* TODO(decisão): prazo real de resposta */}
          </p>
          <ButtonLink to="/" variant="secondary">
            Voltar para a loja
          </ButtonLink>
        </section>
      </main>
    );
  }

  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <span className="eyebrow">POST /orcamento</span>
          <h1 className={styles.title}>Placas e brindes para empresas</h1>
          <p className={styles.lead}>
            Salas de reunião com nome de protocolo, brinde para o time de engenharia, placa de setor que ninguém tira foto sem rir. Pedidos em quantidade,
            com o nome da sua empresa. {/* TODO(decisão): pedido mínimo */}
          </p>
          <ul className={styles.bullets}>
            <li>Cores e acabamentos da loja, com o nome ou a logo da sua empresa (só marcas da própria empresa).</li>
            {/* TODO(decisão): prova digital, nota fiscal para CNPJ, pedido mínimo */}
            <li>[DEFINIR: prova antes de imprimir? nota fiscal para CNPJ? pedido mínimo?]</li>
          </ul>
        </div>
        <BusinessExamples />
      </section>

      <form
        className={styles.card}
        aria-labelledby="orc"
        onSubmit={(ev) => {
          ev.preventDefault();
          m.mutate();
        }}
        noValidate
      >
        <h2 id="orc" className={styles.h2}>
          Pedir orçamento
        </h2>
        <fieldset className={styles.kinds}>
          <legend className={styles.h3}>O que você precisa?</legend>
          {KINDS.map((k) => (
            <label key={k.id} className={styles.kind}>
              <input type="radio" name="tipo" checked={f.kind === k.id} onChange={() => setF({ ...f, kind: k.id })} />
              <span>
                <strong>{k.label}</strong>
                <span className={styles.hint}>{k.hint}</span>
              </span>
            </label>
          ))}
          {e.kind && <span className={styles.err}>{e.kind}</span>}
        </fieldset>
        <div className={styles.grid}>
          <TextField label="Empresa" value={f.company} onChange={(ev) => setF({ ...f, company: ev.target.value })} error={e.company} autoComplete="organization" />
          <TextField label="CNPJ (opcional)" mono value={f.cnpj} onChange={(ev) => setF({ ...f, cnpj: ev.target.value })} />
          <TextField label="Seu nome" value={f.contactName} onChange={(ev) => setF({ ...f, contactName: ev.target.value })} error={e.contactName} autoComplete="name" />
          <TextField label="E-mail" type="email" value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} error={e.email} autoComplete="email" />
          <TextField label="WhatsApp" type="tel" mono value={f.phone} onChange={(ev) => setF({ ...f, phone: maskPhone(ev.target.value) })} error={e.phone} />
          <TextField label="Quantidade de peças" type="number" min={1} value={f.quantity} onChange={(ev) => setF({ ...f, quantity: ev.target.value })} error={e.quantity} />
          <CampoDeData label="Para quando? (opcional)" value={f.neededBy} onChange={(v) => setF({ ...f, neededBy: v })} error={e.neededBy} />
        </div>
        <label className={styles.field}>
          <span className={styles.label}>Conte o que imagina</span>
          <textarea
            className={styles.textarea}
            rows={4}
            value={f.message}
            onChange={(ev) => setF({ ...f, message: ev.target.value })}
            placeholder="Ex.: 8 placas para salas de reunião com nomes de protocolos, cores da empresa (azul e branco)."
            aria-invalid={e.message ? true : undefined}
          />
          {e.message && <span className={styles.err}>{e.message}</span>}
        </label>
        <label className={styles.attach}>
          <Icon name="image" size={18} />
          {file ? `Anexado: ${file.name}` : 'Anexar referência ou logo da sua empresa (opcional)'}
          <input type="file" accept="image/*" onChange={onFile} className="visually-hidden" />
        </label>
        <div className={styles.actions}>
          <Button type="submit" loading={m.isPending}>
            Enviar pedido de orçamento
          </Button>
          <span className={styles.hint}>
            Prefere conversar? <Link to="/conta/suporte">Fale com a gente</Link>.
          </span>
        </div>
      </form>
    </main>
  );
}

function BusinessExamples() {
  const { map } = usePaletteMap();
  return (
    <div className={styles.examples} aria-hidden="true">
      <PlatePreview size="md" bare palette={coresDoSlug(map, 'deep')} texture="texturizada" lines={['SALA HTTP', '200 OK · 8 pessoas']} />
      <PlatePreview size="sm" bare palette={coresDoSlug(map, 'dark')} texture="lisa" lines={['SALA SMTP', 'em reunião']} />
    </div>
  );
}
