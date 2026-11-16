import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { sair, updateMe } from '@/api/endpoints';
import type { Customer, CustomerUpdate, Phone, SavedAddress } from '@/api/types';
import { Button, ButtonLink, Icon, StatusBadge, TextField, type IconName } from '@/components/ds';
import { accountKeys, useMe, useMyOrders } from '@/features/account/queries';
import { useSession } from '@/features/account/session';
import { toast } from '@/features/toast/toast';
import { formatDate, formatMoney } from '@/lib/format';
import { maskCep, maskCpf, maskPhone } from '@/lib/masks';
import { UFS } from '@/lib/validators';
import styles from './Account.module.css';

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/conta', label: 'Meus pedidos', icon: 'box', end: true },
  { to: '/conta/dados', label: 'Meus dados', icon: 'user' },
  { to: '/conta/enderecos', label: 'Endereços', icon: 'pin' },
  { to: '/conta/suporte', label: 'Suporte', icon: 'chat' },
];

/** Área logada: exige sessão; sem ela, manda para o login e volta depois. */
export function AccountLayout() {
  const status = useSession((s) => s.status);
  const token = useSession((s) => s.token);
  const signOut = useSession((s) => s.signOut);
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // No F5 a sessão volta pelo refresh: enquanto ele não responde, a tela não decide nada.
  if (status === 'carregando') return <main className={`container ${styles.page}`} aria-busy="true" />;
  if (!token) return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(location.pathname + location.search)}`} replace />;

  async function exit() {
    // O servidor encerra só esta sessão (RN-013). Se a chamada falhar, a sessão local sai do
    // mesmo jeito: a pessoa pediu para sair.
    await sair().catch(() => undefined);
    signOut();
    qc.removeQueries({ queryKey: ['me'] });
    toast({ tone: 'info', title: 'Você saiu da conta.' });
    navigate('/');
  }

  return (
    <main className={`container ${styles.page}`}>
      <div className={styles.head}>
        <span className="eyebrow">~/minha-conta</span>
        <h1 className={styles.title}>{me.data ? `Oi, ${me.data.name.split(' ')[0]}` : 'Minha conta'}</h1>
        {me.data && <p className={styles.muted}>{me.data.email}</p>}
      </div>
      <div className={styles.layout}>
        <nav aria-label="Minha conta" className={styles.side}>
          <ul>
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className={styles.sideLink}>
                  <Icon name={n.icon} size={18} />
                  {n.label}
                </NavLink>
              </li>
            ))}
            <li>
              <button type="button" className={styles.sideLink} onClick={exit}>
                <Icon name="logout" size={18} />
                Sair
              </button>
            </li>
          </ul>
        </nav>
        <div className={styles.content}>{me.isError ? <p role="alert">Não foi possível carregar sua conta.</p> : <Outlet />}</div>
      </div>
    </main>
  );
}

// ---------- Pedidos ----------
export function MyOrdersPage() {
  const orders = useMyOrders();
  return (
    <section aria-labelledby="pedidos" className={styles.section}>
      <h2 id="pedidos" className={styles.h2}>
        Meus pedidos
      </h2>
      {orders.isPending ? (
        <p className={styles.muted}>Carregando…</p>
      ) : !orders.data?.length ? (
        <div className={styles.empty}>
          <code className={styles.emptyCode}>orders.length === 0</code>
          <p>Você ainda não fez nenhum pedido.</p>
          <ButtonLink to="/catalogo">Ver catálogo</ButtonLink>
        </div>
      ) : (
        <ul className={styles.list}>
          {orders.data.map((o) => (
            <li key={o.id} className={styles.orderCard}>
              <div className={styles.orderHead}>
                <span className={styles.orderNum}>#{o.number}</span>
                <StatusBadge status={o.status} />
                <span className={styles.muted}>{formatDate(o.createdAt)}</span>
                <span className={styles.orderTotal}>{formatMoney(o.totalCents)}</span>
              </div>
              <p className={styles.orderItems}>{o.items.map((i) => `${i.quantity > 1 ? `${i.quantity}× ` : ''}${i.title}`).join(' · ')}</p>
              <div className={styles.orderActions}>
                <Link to={`/pedido/${o.id}`}>Ver pedido e andamento</Link>
                <Link to={`/conta/suporte/novo?pedido=${o.id}`} className={styles.mutedLink}>
                  Preciso de ajuda com este pedido
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Salvar perfil (dados e endereços usam o mesmo PUT /me) ----------
function useSaveProfile(onSaved?: () => void) {
  const qc = useQueryClient();
  const rename = useSession((s) => s.rename);
  return useMutation({
    mutationFn: (body: CustomerUpdate) => updateMe(body),
    onSuccess: (c) => {
      qc.setQueryData(accountKeys.me, c);
      rename(c.name);
      toast({ tone: 'success', title: 'Dados salvos.' });
      onSaved?.();
    },
    onError: (e) => toast({ tone: 'error', title: 'Não deu para salvar.', detail: e.message }),
  });
}

const errMap = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {});
const PHONE_LABELS = ['Celular', 'Casa', 'Trabalho', 'Outro'];
const tmpId = () => `novo_${Math.random().toString(36).slice(2, 8)}`;

// ---------- Meus dados ----------
export function ProfilePage() {
  const me = useMe();
  if (!me.data) return <p className={styles.muted}>Carregando…</p>;
  return <ProfileForm me={me.data} />;
}

function ProfileForm({ me }: { me: Customer }) {
  const [name, setName] = useState(me.name);
  const [cpf, setCpf] = useState(me.cpf ?? '');
  const [phones, setPhones] = useState<Phone[]>(me.phones);
  const save = useSaveProfile();
  const e = errMap(save.error);
  useEffect(() => setPhones(me.phones), [me.phones]);

  const setPhone = (i: number, patch: Partial<Phone>) => setPhones((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : patch.primary ? { ...p, primary: false } : p)));

  return (
    <form
      className={styles.section}
      aria-labelledby="dados"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.mutate({ name, cpf, phones: phones.map((p) => ({ ...p, id: p.id.startsWith('novo_') ? '' : p.id })), addresses: me.addresses });
      }}
      noValidate
    >
      <h2 id="dados" className={styles.h2}>
        Meus dados
      </h2>
      <div className={styles.card}>
        <div className={styles.grid2}>
          <TextField label="Nome completo" autoComplete="name" value={name} onChange={(ev) => setName(ev.target.value)} error={e.name} />
          <TextField label="E-mail" value={me.email} disabled hint="Para trocar o e-mail, fale com o suporte." />
          <TextField label="CPF (para a nota fiscal)" mono inputMode="numeric" value={cpf} onChange={(ev) => setCpf(maskCpf(ev.target.value))} />
          <div className={styles.passwordBox}>
            <span className={styles.label}>Senha</span>
            <Link to="/conta/nova-senha">{me.hasPassword ? 'Trocar senha' : 'Criar senha'}</Link>
          </div>
        </div>
      </div>

      <fieldset className={styles.card}>
        <legend className={styles.h3}>Telefones</legend>
        {phones.length === 0 && <p className={styles.muted}>Nenhum telefone ainda.</p>}
        <ul className={styles.list}>
          {phones.map((p, i) => (
            <li key={p.id} className={styles.phoneRow} aria-label={`Telefone ${i + 1}`}>
              <TextField
                label="Número"
                type="tel"
                mono
                value={p.number}
                onChange={(ev) => setPhone(i, { number: maskPhone(ev.target.value) })}
                error={e[`phones[${i}].number`]}
                className={styles.phoneNumber}
              />
              <label className={styles.selectField}>
                <span className={styles.label}>Tipo</span>
                <select value={p.label} onChange={(ev) => setPhone(i, { label: ev.target.value })} className={styles.select}>
                  {PHONE_LABELS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={p.whatsapp} onChange={(ev) => setPhone(i, { whatsapp: ev.target.checked })} />
                WhatsApp
              </label>
              <label className={styles.check}>
                <input type="radio" name="tel-principal" checked={p.primary} onChange={() => setPhone(i, { primary: true })} />
                Principal
              </label>
              <Button variant="ghost" size="sm" onClick={() => setPhones((ps) => ps.filter((_, j) => j !== i))}>
                Remover<span className="visually-hidden"> telefone {p.number}</span>
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setPhones((ps) => [...ps, { id: tmpId(), number: '', label: 'Celular', whatsapp: true, primary: ps.length === 0 }])}
        >
          <Icon name="plus" size={16} /> Adicionar telefone
        </Button>
      </fieldset>

      <div className={styles.saveBar}>
        <Button type="submit" loading={save.isPending}>
          Salvar dados
        </Button>
      </div>
    </form>
  );
}

// ---------- Endereços ----------
export function AddressesPage() {
  const me = useMe();
  if (!me.data) return <p className={styles.muted}>Carregando…</p>;
  return <AddressesForm me={me.data} />;
}

const emptyAddress = (name: string, first: boolean): SavedAddress => ({
  id: tmpId(),
  label: first ? 'Casa' : 'Outro',
  recipient: name,
  cep: '',
  street: '',
  number: '',
  complement: '',
  district: '',
  city: '',
  state: '',
  primary: first,
});

function AddressesForm({ me }: { me: Customer }) {
  const [list, setList] = useState<SavedAddress[]>(me.addresses);
  const save = useSaveProfile();
  const e = errMap(save.error);
  useEffect(() => setList(me.addresses), [me.addresses]);
  const set = (i: number, patch: Partial<SavedAddress>) => setList((as) => as.map((a, j) => (j === i ? { ...a, ...patch } : patch.primary ? { ...a, primary: false } : a)));

  return (
    <form
      className={styles.section}
      aria-labelledby="enderecos"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.mutate({ name: me.name, cpf: me.cpf, phones: me.phones, addresses: list.map((a) => ({ ...a, id: a.id.startsWith('novo_') ? '' : a.id })) });
      }}
      noValidate
    >
      <h2 id="enderecos" className={styles.h2}>
        Endereços de entrega
      </h2>
      <p className={styles.muted}>O principal vem preenchido no checkout. Você escolhe outro na hora da compra.</p>
      {list.length === 0 && <p className={styles.muted}>Nenhum endereço ainda.</p>}
      <ul className={styles.list}>
        {list.map((a, i) => (
          <li key={a.id} className={styles.card} aria-label={`Endereço: ${a.label}`}>
            <div className={styles.addrHead}>
              <label className={styles.selectField}>
                <span className={styles.label}>Nome do endereço</span>
                <input value={a.label} onChange={(ev) => set(i, { label: ev.target.value })} className={styles.select} placeholder="Casa, Trabalho…" />
              </label>
              <label className={styles.check}>
                <input type="radio" name="end-principal" checked={a.primary} onChange={() => set(i, { primary: true })} />
                Principal
              </label>
              <Button variant="ghost" size="sm" onClick={() => setList((as) => as.filter((_, j) => j !== i))}>
                Remover<span className="visually-hidden"> endereço {a.label}</span>
              </Button>
            </div>
            <div className={styles.grid3}>
              <TextField label="Quem recebe" value={a.recipient} onChange={(ev) => set(i, { recipient: ev.target.value })} className={styles.span2} />
              <TextField label="CEP" mono inputMode="numeric" value={a.cep} onChange={(ev) => set(i, { cep: maskCep(ev.target.value) })} error={e[`addresses[${i}].cep`]} />
              <TextField label="Rua" value={a.street} onChange={(ev) => set(i, { street: ev.target.value })} error={e[`addresses[${i}].street`]} className={styles.span2} />
              <TextField label="Número" value={a.number} onChange={(ev) => set(i, { number: ev.target.value })} error={e[`addresses[${i}].number`]} />
              <TextField label="Complemento" value={a.complement ?? ''} onChange={(ev) => set(i, { complement: ev.target.value })} />
              <TextField label="Bairro" value={a.district} onChange={(ev) => set(i, { district: ev.target.value })} />
              <TextField label="Cidade" value={a.city} onChange={(ev) => set(i, { city: ev.target.value })} error={e[`addresses[${i}].city`]} />
              <label className={styles.selectField}>
                <span className={styles.label}>Estado</span>
                <select value={a.state} onChange={(ev) => set(i, { state: ev.target.value })} className={styles.select} aria-invalid={e[`addresses[${i}].state`] ? true : undefined}>
                  <option value="">UF</option>
                  {UFS.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
            </div>
          </li>
        ))}
      </ul>
      <div className={styles.saveBar}>
        <Button variant="secondary" onClick={() => setList((as) => [...as, emptyAddress(me.name, as.length === 0)])}>
          <Icon name="plus" size={16} /> Adicionar endereço
        </Button>
        <Button type="submit" loading={save.isPending}>
          Salvar endereços
        </Button>
      </div>
    </form>
  );
}
