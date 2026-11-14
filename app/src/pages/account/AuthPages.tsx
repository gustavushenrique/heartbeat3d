import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { login, register, requestCode, setMyPassword, verifyCode } from '@/api/endpoints';
import type { AuthSession } from '@/api/types';
import { Button, Icon, TextField } from '@/components/ds';
import { accountKeys } from '@/features/account/queries';
import { useSession } from '@/features/account/session';
import { toast } from '@/features/toast/toast';
import styles from './Auth.module.css';

/** Destino depois de entrar: só caminhos internos (evita redirecionamento aberto). */
function safeBack(v: string | null) {
  return v && v.startsWith('/') && !v.startsWith('//') ? v : '/conta';
}

function useSignIn() {
  const signIn = useSession((s) => s.signIn);
  const qc = useQueryClient();
  return (s: AuthSession) => {
    signIn(s.token, s.customer.name);
    qc.setQueryData(accountKeys.me, s.customer);
    void qc.invalidateQueries({ queryKey: ['me'] });
  };
}

function AuthCard({ eyebrow, title, lead, children, footer }: { eyebrow: string; title: string; lead?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.card} aria-labelledby="auth-title">
        <span className="eyebrow">{eyebrow}</span>
        <h1 id="auth-title" className={styles.title}>
          {title}
        </h1>
        {lead && <p className={styles.lead}>{lead}</p>}
        {children}
      </section>
      {footer && <div className={styles.footer}>{footer}</div>}
    </main>
  );
}

const fieldErrors = (e: unknown) => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {});

// ---------- Entrar ----------
export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signIn = useSignIn();
  const token = useSession((s) => s.token);
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [password, setPassword] = useState('');
  const back = safeBack(params.get('voltar'));

  const m = useMutation({
    mutationFn: () => login(email, password),
    onSuccess: (s) => {
      signIn(s);
      toast({ tone: 'success', title: `Oi, ${s.customer.name.split(' ')[0]}!` });
      navigate(back, { replace: true });
    },
    onError: async (e) => {
      // Conta criada no checkout, sem senha: manda o código e segue para o fluxo de criar senha.
      if (e instanceof ApiError && e.status === 409) {
        const sent = await requestCode(email).catch(() => null);
        navigate(`/conta/codigo?${new URLSearchParams({ email, motivo: 'primeiro-acesso', ...(sent?.devCode ? { dev: sent.devCode } : {}) })}`);
      }
    },
  });

  if (token) return <Navigate to={back} replace />;
  // Sempre explica o que houve: senha errada (401) ou qualquer outra falha (servidor/mock fora do ar).
  const err =
    m.error instanceof ApiError && m.error.status === 409
      ? null
      : m.error instanceof ApiError && m.error.status === 401
        ? m.error.message
        : m.error
          ? `Não foi possível entrar agora (${m.error instanceof ApiError && m.error.status ? `erro ${m.error.status}` : 'sem conexão'}). Recarregue a página e tente de novo.`
          : null;

  return (
    <AuthCard
      eyebrow="ssh voce@minha-conta"
      title="Entrar"
      lead="Acompanhe seus pedidos, salve endereços e fale com a gente quando precisar."
      footer={
        <p>
          Ainda não tem conta? <Link to={`/conta/cadastro${params.get('voltar') ? `?voltar=${encodeURIComponent(back)}` : ''}`}>Criar conta</Link>
          <br />
          Comprou sem cadastro? Sua conta já existe: use <Link to={`/conta/esqueci${email ? `?email=${encodeURIComponent(email)}` : ''}`}>esqueci minha senha</Link> para criar a senha.
        </p>
      }
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          m.mutate();
        }}
        noValidate
      >
        {err && (
          <p className={styles.alert} role="alert">
            <Icon name="alert" size={16} /> {err}
          </p>
        )}
        <TextField label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <TextField label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <Link to={`/conta/esqueci${email ? `?email=${encodeURIComponent(email)}` : ''}`} className={styles.forgot}>
          Esqueci minha senha
        </Link>
        <Button type="submit" block loading={m.isPending} disabled={!email || !password}>
          Entrar
        </Button>
      </form>
    </AuthCard>
  );
}

// ---------- Criar conta ----------
export function RegisterPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signIn = useSignIn();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const m = useMutation({
    mutationFn: () => register(f),
    onSuccess: (s) => {
      signIn(s);
      toast({ tone: 'success', title: 'Conta criada.', detail: `Bem-vindo(a), ${s.customer.name.split(' ')[0]}.` });
      navigate(safeBack(params.get('voltar')), { replace: true });
    },
  });
  const e = fieldErrors(m.error);
  return (
    <AuthCard eyebrow="useradd --nova-conta" title="Criar conta" footer={<p>Já tem conta? <Link to="/conta/entrar">Entrar</Link></p>}>
      <form
        className={styles.form}
        onSubmit={(ev) => {
          ev.preventDefault();
          m.mutate();
        }}
        noValidate
      >
        <TextField label="Nome completo" autoComplete="name" value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} error={e.name} />
        <TextField label="E-mail" type="email" autoComplete="email" value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} error={e.email} />
        <TextField
          label="Senha"
          type="password"
          autoComplete="new-password"
          value={f.password}
          onChange={(ev) => setF({ ...f, password: ev.target.value })}
          error={e.password}
          hint="Pelo menos 8 caracteres."
        />
        {e.email?.includes('Esqueci') && (
          <Link to={`/conta/esqueci?email=${encodeURIComponent(f.email)}`} className={styles.forgot}>
            Criar senha com código
          </Link>
        )}
        <Button type="submit" block loading={m.isPending}>
          Criar conta
        </Button>
      </form>
    </AuthCard>
  );
}

// ---------- Esqueci minha senha ----------
export function ForgotPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const m = useMutation({
    mutationFn: () => requestCode(email),
    onSuccess: (r) => navigate(`/conta/codigo?${new URLSearchParams({ email: r.sentTo, ...(r.devCode ? { dev: r.devCode } : {}) })}`),
  });
  const e = fieldErrors(m.error);
  return (
    <AuthCard
      eyebrow="passwd --reset"
      title="Esqueci minha senha"
      lead="Digite o e-mail da sua conta. Vamos mandar um código de 6 dígitos para você entrar e criar uma senha nova."
      footer={<Link to="/conta/entrar">Voltar para entrar</Link>}
    >
      <form
        className={styles.form}
        onSubmit={(ev) => {
          ev.preventDefault();
          m.mutate();
        }}
        noValidate
      >
        <TextField label="E-mail cadastrado" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} />
        <Button type="submit" block loading={m.isPending} disabled={!email}>
          Enviar código
        </Button>
      </form>
    </AuthCard>
  );
}

// ---------- Código de 6 dígitos ----------
export function CodePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signIn = useSignIn();
  const email = params.get('email') ?? '';
  const firstAccess = params.get('motivo') === 'primeiro-acesso';
  const [devCode, setDevCode] = useState(params.get('dev'));
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const verify = useMutation({
    mutationFn: (c: string) => verifyCode(email, c),
    onSuccess: (r) => {
      signIn(r);
      if (!r.hasPassword) navigate('/conta/nova-senha?primeiro=1', { replace: true });
      else setVerified(true);
    },
    onError: () => {
      setCode('');
      inputRef.current?.focus();
    },
  });
  const resend = useMutation({
    mutationFn: () => requestCode(email),
    onSuccess: (r) => {
      setDevCode(r.devCode ?? null);
      verify.reset();
      toast({ tone: 'info', title: 'Enviamos um código novo.', detail: r.sentTo });
    },
  });

  if (!email) return <Navigate to="/conta/esqueci" replace />;

  if (verified) {
    return (
      <AuthCard eyebrow="200 OK" title="Código confirmado" lead="Você já está dentro. Quer trocar a senha agora?">
        <div className={styles.form}>
          <Button block onClick={() => navigate('/conta/nova-senha')}>
            Criar nova senha
          </Button>
          <Button block variant="secondary" onClick={() => navigate('/conta')}>
            Entrar sem trocar a senha
          </Button>
        </div>
      </AuthCard>
    );
  }

  const e = fieldErrors(verify.error);
  const onChange = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && !verify.isPending) verify.mutate(digits);
  };

  return (
    <AuthCard
      eyebrow={firstAccess ? 'primeiro acesso' : 'verificação'}
      title="Digite o código"
      lead={
        <>
          {firstAccess && <>Sua conta foi criada na compra e ainda não tem senha. </>}
          Mandamos um código de 6 dígitos para <strong>{email}</strong>. Ele vale por 10 minutos.
        </>
      }
      footer={
        <p>
          Não chegou? Veja o spam ou{' '}
          <button type="button" className={styles.linkBtn} onClick={() => resend.mutate()} disabled={resend.isPending}>
            mande um código novo
          </button>
          . <Link to={`/conta/esqueci?email=${encodeURIComponent(email)}`}>Trocar e-mail</Link>
        </p>
      }
    >
      <form
        className={styles.form}
        onSubmit={(ev: FormEvent) => {
          ev.preventDefault();
          if (code.length === 6) verify.mutate(code);
        }}
        noValidate
      >
        {devCode && (
          <p className={styles.dev} role="note">
            <Icon name="info" size={16} /> Ambiente de teste (sem e-mail de verdade): o código é <code>{devCode}</code>
          </p>
        )}
        <div className={styles.codeWrap}>
          <label htmlFor="codigo" className={styles.codeLabel}>
            Código de 6 dígitos
          </label>
          <div className={styles.codeBoxes} aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} className={i === code.length ? `${styles.codeBox} ${styles.codeBoxActive}` : styles.codeBox}>
                {code[i] ?? ''}
              </span>
            ))}
          </div>
          <input
            ref={inputRef}
            id="codigo"
            className={styles.codeInput}
            value={code}
            onChange={(ev) => onChange(ev.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            aria-invalid={e.code ? true : undefined}
            aria-describedby={e.code ? 'codigo-err' : undefined}
          />
          {e.code && (
            <p id="codigo-err" className={styles.err} role="alert">
              <Icon name="alert" size={14} /> {e.code}
            </p>
          )}
        </div>
        <Button type="submit" block loading={verify.isPending} disabled={code.length !== 6}>
          Confirmar
        </Button>
      </form>
    </AuthCard>
  );
}

// ---------- Nova senha ----------
export function NewPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = useSession((s) => s.token);
  const qc = useQueryClient();
  const location = useLocation();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const first = params.get('primeiro') === '1';
  const m = useMutation({
    mutationFn: () => setMyPassword(pw),
    onSuccess: (c) => {
      qc.setQueryData(accountKeys.me, c);
      toast({ tone: 'success', title: first ? 'Senha criada. Bem-vindo(a)!' : 'Senha alterada.' });
      navigate('/conta', { replace: true });
    },
  });
  if (!token) return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(location.pathname)}`} replace />;
  const e = fieldErrors(m.error);
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <AuthCard
      eyebrow={first ? 'primeiro acesso' : 'passwd'}
      title={first ? 'Crie sua senha' : 'Nova senha'}
      lead={first ? 'Da próxima vez, é só entrar com o e-mail e esta senha.' : 'Escolha uma senha nova para a sua conta.'}
    >
      <form
        className={styles.form}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!mismatch && pw.length >= 8) m.mutate();
        }}
        noValidate
      >
        <TextField label="Nova senha" type="password" autoComplete="new-password" value={pw} onChange={(ev) => setPw(ev.target.value)} hint="Pelo menos 8 caracteres." error={e.password} />
        <TextField
          label="Repita a senha"
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(ev) => setPw2(ev.target.value)}
          error={mismatch ? 'As senhas não são iguais.' : undefined}
        />
        <Button type="submit" block loading={m.isPending} disabled={pw.length < 8 || pw !== pw2}>
          Salvar senha
        </Button>
      </form>
    </AuthCard>
  );
}
