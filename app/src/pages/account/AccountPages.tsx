import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { consultaDeCep } from '@/api/queries';
import { atualizarPerfil, type EdicaoDoPerfil, type Endereco, type Perfil, type Telefone } from '@/api/endpoints';
import { Button, ButtonLink, Icon, TextField, type IconName } from '@/components/ds';
import { accountKeys, useMe, useMyOrders } from '@/features/account/queries';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { useSession } from '@/features/account/session';
import { useSair } from '@/features/account/useSair';
import { notify, notifyFromProblem } from '@/components/Toast';
import { formatDate, formatMoney } from '@/lib/format';
import { maskCep, maskCpf, maskPhone, onlyDigits } from '@/lib/masks';
import { UFS } from '@/lib/validators';
import styles from './Account.module.css';
import { useTransicaoDeTela } from '@/layouts/useTransicaoDeTela';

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
  const saiuPorVontade = useSession((s) => s.saiuPorVontade);
  const admin = useSession((s) => s.usuario?.papel === 'ADMIN');
  const me = useMe();
  const location = useLocation();
  const conteudo = useTransicaoDeTela<HTMLDivElement>(location.pathname);
  const exit = useSair();

  // No F5 a sessão volta pelo refresh: enquanto ele não responde, a tela não decide nada.
  if (status === 'carregando') return <main className={`container ${styles.page}`} aria-busy="true" />;
  if (!token) {
    // Quem clicou em "Sair" vai para a home; quem perdeu a sessão, para o login, voltando depois.
    if (saiuPorVontade) return <Navigate to="/" replace />;
    return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }


  return (
    <main className={`container ${styles.page}`}>
      <div className={styles.head}>
        <span className="eyebrow">~/minha-conta</span>
        <h1 className={styles.title}>{me.data ? `Oi, ${me.data.nome.split(' ')[0]}` : 'Minha conta'}</h1>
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
            {admin && (
              // Só para o papel ADMIN; o painel confere o papel de novo, e a API protege os dados (RN-014).
              <li className={styles.sideSep}>
                <Link to="/admin" className={styles.sideLink}>
                  <Icon name="lock" size={18} />
                  Painel admin
                </Link>
              </li>
            )}
            {/* A troca de senha usa a tela de hoje, que pede a senha atual quando o servidor exige
                (o fluxo com código por e-mail está em discussão na PN-033). */}
            <li className={admin ? undefined : styles.sideSep}>
              <Link to="/conta/nova-senha" className={styles.sideLink}>
                <Icon name="key" size={18} />
                Alterar senha
              </Link>
            </li>
            <li>
              <button type="button" className={styles.sideLink} onClick={exit}>
                <Icon name="logout" size={18} />
                Sair
              </button>
            </li>
          </ul>
        </nav>
        <div ref={conteudo} className={styles.content}>{me.isError ? <p role="alert">Não foi possível carregar sua conta.</p> : <Outlet />}</div>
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
                <span className={styles.orderNum}>{o.numero_exibido}</span>
                <StatusDoPedidoBadge status={o.status} />
                <span className={styles.muted}>{formatDate(o.criado_em)}</span>
                <span className={styles.orderTotal}>{formatMoney(o.total_centavos)}</span>
              </div>
              <p className={styles.orderItems}>{o.itens.map((i) => `${i.quantidade > 1 ? `${i.quantidade}× ` : ''}${i.titulo}`).join(' · ')}</p>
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

// ---------- Salvar perfil (dados e endereços usam o mesmo PUT /sessao) ----------
function useSaveProfile() {
  const qc = useQueryClient();
  const rename = useSession((s) => s.rename);
  return useMutation({
    mutationFn: (body: EdicaoDoPerfil) => atualizarPerfil(body),
    onSuccess: (perfil) => {
      qc.setQueryData(accountKeys.me, perfil);
      rename(perfil.nome);
      notify.ok('Dados salvos.');
    },
    // Erro de campo aparece no próprio campo; o aviso diz o motivo geral que o servidor mandou.
    onError: (e) => notifyFromProblem(e, { title: 'Não deu para salvar.' }),
  });
}

const errMap = (e: unknown): Record<string, string> => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {});
const PHONE_LABELS = ['Celular', 'Casa', 'Trabalho', 'Outro'];
/** Teto de telefones e de endereços por pessoa (RN-021, RN-022). Quem decide é o servidor. */
const MAXIMO_POR_LISTA = 5;
const tmpId = () => `novo_${Math.random().toString(36).slice(2, 8)}`;
const ehNovo = (id: string) => id.startsWith('novo_');

/** O que vai para a API: item novo sai sem `id`, e o servidor cria. */
const telefonesParaEnvio = (lista: Telefone[]): EdicaoDoPerfil['telefones'] => lista.map(({ id, ...t }) => (ehNovo(id) ? t : { id, ...t }));
const enderecosParaEnvio = (lista: Endereco[]): EdicaoDoPerfil['enderecos'] =>
  lista.map(({ id, ...e }) => ({ ...(ehNovo(id) ? {} : { id }), ...e, complemento: e.complemento?.trim() ? e.complemento : null }));

// ---------- Meus dados ----------
export function ProfilePage() {
  const me = useMe();
  if (!me.data) return <p className={styles.muted}>Carregando…</p>;
  return <ProfileForm me={me.data} />;
}

function ProfileForm({ me }: { me: Perfil }) {
  const [nome, setNome] = useState(me.nome);
  // CPF e telefone ficam no estado só com dígitos, como trafegam (RN-020, RN-021); a máscara é
  // aplicada na hora de mostrar.
  const [cpf, setCpf] = useState(me.cpf ?? '');
  const [telefones, setTelefones] = useState<Telefone[]>(me.telefones);
  const save = useSaveProfile();
  const e = errMap(save.error);
  useEffect(() => setTelefones(me.telefones), [me.telefones]);

  // RN-023: marcar um como principal desmarca os outros.
  const setTelefone = (i: number, patch: Partial<Telefone>) => setTelefones((ts) => ts.map((t, j) => (j === i ? { ...t, ...patch } : patch.principal ? { ...t, principal: false } : t)));

  return (
    <form
      className={styles.section}
      aria-labelledby="dados"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.mutate({ nome, cpf: cpf || null, telefones: telefonesParaEnvio(telefones), enderecos: enderecosParaEnvio(me.enderecos) });
      }}
      noValidate
    >
      <h2 id="dados" className={styles.h2}>
        Meus dados
      </h2>
      <div className={styles.card}>
        <div className={styles.grid2}>
          <TextField label="Nome completo" autoComplete="name" value={nome} onChange={(ev) => setNome(ev.target.value)} error={e.nome} />
          <TextField label="E-mail" value={me.email} disabled hint="Para trocar o e-mail, fale com o suporte." />
          <TextField label="CPF (para a nota fiscal)" mono inputMode="numeric" value={maskCpf(cpf)} onChange={(ev) => setCpf(onlyDigits(ev.target.value).slice(0, 11))} error={e.cpf} />
          <div className={styles.passwordBox}>
            <span className={styles.label}>Senha</span>
            <Link to="/conta/nova-senha">{me.tem_senha ? 'Trocar senha' : 'Criar senha'}</Link>
          </div>
        </div>
      </div>

      <fieldset className={styles.card}>
        <legend className={styles.h3}>Telefones</legend>
        {telefones.length === 0 && <p className={styles.muted}>Nenhum telefone ainda.</p>}
        {e.telefones && (
          <p className={styles.muted} role="alert">
            {e.telefones}
          </p>
        )}
        <ul className={styles.list}>
          {telefones.map((t, i) => (
            <li key={t.id} className={styles.phoneRow} aria-label={`Telefone ${i + 1}`}>
              <TextField
                label="Número"
                type="tel"
                mono
                value={maskPhone(t.numero)}
                onChange={(ev) => setTelefone(i, { numero: onlyDigits(ev.target.value).slice(0, 11) })}
                error={e[`telefones[${i}].numero`]}
                className={styles.phoneNumber}
              />
              <label className={styles.selectField}>
                <span className={styles.label}>Tipo</span>
                <select value={t.rotulo} onChange={(ev) => setTelefone(i, { rotulo: ev.target.value })} className={styles.select}>
                  {/* Rótulo gravado fora da lista continua aparecendo, em vez de virar outro em silêncio. */}
                  {[...new Set([...PHONE_LABELS, t.rotulo])].map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={t.whatsapp} onChange={(ev) => setTelefone(i, { whatsapp: ev.target.checked })} />
                WhatsApp
              </label>
              <label className={styles.check}>
                <input type="radio" name="tel-principal" checked={t.principal} onChange={() => setTelefone(i, { principal: true })} />
                Principal
              </label>
              <Button variant="ghost" size="sm" onClick={() => setTelefones((ts) => ts.filter((_, j) => j !== i))}>
                Remover<span className="visually-hidden"> telefone {maskPhone(t.numero)}</span>
              </Button>
            </li>
          ))}
        </ul>
        {telefones.length < MAXIMO_POR_LISTA ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setTelefones((ts) => [...ts, { id: tmpId(), numero: '', rotulo: 'Celular', whatsapp: true, principal: ts.length === 0 }])}
          >
            <Icon name="plus" size={16} /> Adicionar telefone
          </Button>
        ) : (
          <p className={styles.muted}>Você pode guardar até {MAXIMO_POR_LISTA} telefones.</p>
        )}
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

const emptyAddress = (nome: string, first: boolean): Endereco => ({
  id: tmpId(),
  rotulo: first ? 'Casa' : 'Outro',
  destinatario: nome,
  cep: '',
  logradouro: '',
  numero: '',
  complemento: null,
  bairro: '',
  cidade: '',
  uf: '' as Endereco['uf'],
  principal: first,
});

/** O que a consulta de CEP disse sobre cada endereço da tela, para o aviso embaixo do campo. */
type SituacaoDoCep = 'buscando' | 'nao-encontrado' | 'indisponivel';
const AVISO_DO_CEP: Record<SituacaoDoCep, string> = {
  buscando: 'Buscando o endereço…',
  'nao-encontrado': 'Não achamos este CEP. Preencha o endereço à mão.',
  indisponivel: 'Não deu para buscar o endereço agora. Preencha à mão.',
};

function AddressesForm({ me }: { me: Perfil }) {
  const qc = useQueryClient();
  const [list, setList] = useState<Endereco[]>(me.enderecos);
  const [ceps, setCeps] = useState<Record<string, SituacaoDoCep | undefined>>({});
  const save = useSaveProfile();
  const e = errMap(save.error);
  useEffect(() => setList(me.enderecos), [me.enderecos]);
  const set = (i: number, patch: Partial<Endereco>) => setList((as) => as.map((a, j) => (j === i ? { ...a, ...patch } : patch.principal ? { ...a, principal: false } : a)));
  const setById = (id: string, patch: Partial<Endereco>) => setList((as) => as.map((a) => (a.id === id ? { ...a, ...patch } : a)));

  /**
   * RN-025: com os 8 dígitos, o servidor consulta o endereço e a tela preenche rua, bairro,
   * cidade e UF. É só ajuda: se o CEP não for achado ou o serviço falhar, a pessoa digita, e o
   * endereço salva do mesmo jeito. Número e complemento nunca são tocados.
   */
  async function onCep(id: string, digitado: string) {
    const cep = onlyDigits(digitado).slice(0, 8);
    setById(id, { cep });
    if (cep.length !== 8) {
      setCeps((s) => ({ ...s, [id]: undefined }));
      return;
    }
    setCeps((s) => ({ ...s, [id]: 'buscando' }));
    try {
      const achado = await qc.fetchQuery(consultaDeCep(cep));
      // CEP único de cidade vem sem rua nem bairro: só entra o que veio preenchido.
      setById(id, {
        ...(achado.logradouro ? { logradouro: achado.logradouro } : {}),
        ...(achado.bairro ? { bairro: achado.bairro } : {}),
        ...(achado.cidade ? { cidade: achado.cidade } : {}),
        ...((UFS as readonly string[]).includes(achado.uf) ? { uf: achado.uf as Endereco['uf'] } : {}),
      });
      setCeps((s) => ({ ...s, [id]: undefined }));
    } catch (erro) {
      setCeps((s) => ({ ...s, [id]: erro instanceof ApiError && erro.status === 404 ? 'nao-encontrado' : 'indisponivel' }));
    }
  }

  return (
    <form
      className={styles.section}
      aria-labelledby="enderecos"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.mutate({ nome: me.nome, cpf: me.cpf, telefones: telefonesParaEnvio(me.telefones), enderecos: enderecosParaEnvio(list) });
      }}
      noValidate
    >
      <h2 id="enderecos" className={styles.h2}>
        Endereços de entrega
      </h2>
      <p className={styles.muted}>O principal vem preenchido no checkout. Você escolhe outro na hora da compra.</p>
      {list.length === 0 && <p className={styles.muted}>Nenhum endereço ainda.</p>}
      {e.enderecos && (
        <p className={styles.muted} role="alert">
          {e.enderecos}
        </p>
      )}
      <ul className={styles.list}>
        {list.map((a, i) => {
          const campo = (nome: string) => e[`enderecos[${i}].${nome}`];
          const situacao = ceps[a.id];
          return (
            <li key={a.id} className={styles.card} aria-label={`Endereço: ${a.rotulo}`}>
              <div className={styles.addrHead}>
                <label className={styles.selectField}>
                  <span className={styles.label}>Nome do endereço</span>
                  <input value={a.rotulo} onChange={(ev) => set(i, { rotulo: ev.target.value })} className={styles.select} placeholder="Casa, Trabalho…" maxLength={30} aria-invalid={campo('rotulo') ? true : undefined} />
                </label>
                <label className={styles.check}>
                  <input type="radio" name="end-principal" checked={a.principal} onChange={() => set(i, { principal: true })} />
                  Principal
                </label>
                <Button variant="ghost" size="sm" onClick={() => setList((as) => as.filter((_, j) => j !== i))}>
                  Remover<span className="visually-hidden"> endereço {a.rotulo}</span>
                </Button>
              </div>
              <div className={styles.grid3}>
                <TextField label="Quem recebe" value={a.destinatario} onChange={(ev) => set(i, { destinatario: ev.target.value })} error={campo('destinatario')} className={styles.span2} />
                <TextField
                  label="CEP"
                  mono
                  inputMode="numeric"
                  autoComplete="postal-code"
                  value={maskCep(a.cep)}
                  onChange={(ev) => void onCep(a.id, ev.target.value)}
                  error={campo('cep')}
                  hint={situacao ? <span role="status">{AVISO_DO_CEP[situacao]}</span> : undefined}
                />
                <TextField label="Rua" value={a.logradouro} onChange={(ev) => set(i, { logradouro: ev.target.value })} error={campo('logradouro')} className={styles.span2} />
                <TextField label="Número" value={a.numero} onChange={(ev) => set(i, { numero: ev.target.value })} error={campo('numero')} />
                <TextField label="Complemento" value={a.complemento ?? ''} onChange={(ev) => set(i, { complemento: ev.target.value })} error={campo('complemento')} />
                <TextField label="Bairro" value={a.bairro} onChange={(ev) => set(i, { bairro: ev.target.value })} error={campo('bairro')} />
                <TextField label="Cidade" value={a.cidade} onChange={(ev) => set(i, { cidade: ev.target.value })} error={campo('cidade')} />
                <label className={styles.selectField}>
                  <span className={styles.label}>Estado</span>
                  <select value={a.uf} onChange={(ev) => set(i, { uf: ev.target.value as Endereco['uf'] })} className={styles.select} aria-invalid={campo('uf') ? true : undefined}>
                    <option value="">UF</option>
                    {UFS.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                  {campo('uf') && <span className={styles.err}>{campo('uf')}</span>}
                </label>
              </div>
            </li>
          );
        })}
      </ul>
      <div className={styles.saveBar}>
        {list.length < MAXIMO_POR_LISTA ? (
          <Button variant="secondary" onClick={() => setList((as) => [...as, emptyAddress(me.nome, as.length === 0)])}>
            <Icon name="plus" size={16} /> Adicionar endereço
          </Button>
        ) : (
          <p className={styles.muted}>Você pode guardar até {MAXIMO_POR_LISTA} endereços.</p>
        )}
        <Button type="submit" loading={save.isPending}>
          Salvar endereços
        </Button>
      </div>
    </form>
  );
}
