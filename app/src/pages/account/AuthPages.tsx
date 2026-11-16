import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { cadastrar, entrar, entrarComCodigo, pedirCodigo, reenviarCodigoDeCadastro, trocarSenha, verificarCadastro, type EnvioDeCodigo, type Sessao } from '@/api/endpoints';
import { Button, Icon, TextField } from '@/components/ds';
import { PasswordChecklist } from '@/features/account/PasswordChecklist';
import { senhaAtendeAPolitica } from '@/features/account/senha';
import { useSession } from '@/features/account/session';
import { useTurnstile } from '@/features/account/useTurnstile';
import { toast } from '@/features/toast/toast';
import styles from './Auth.module.css';

/** Destino depois de entrar: só caminhos internos (evita redirecionamento aberto). */
function safeBack(v: string | null) {
  return v && v.startsWith('/') && !v.startsWith('//') ? v : '/conta';
}

function useSignIn() {
  const signIn = useSession((s) => s.signIn);
  const qc = useQueryClient();
  return (s: Sessao) => {
    signIn(s);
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

const fieldErrors = (e: unknown): Record<string, string> => (e instanceof ApiError ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, v[0] ?? ''])) : {});
const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : undefined);

/**
 * Mensagem do erro que não pertence a um campo. A tela decide o comportamento pelo código
 * `ERR_*` e mostra a mensagem que o servidor mandou (docs/front/integracao-com-a-api.md).
 */
function formError(e: unknown, campos: string[]): string | null {
  if (!e) return null;
  if (!(e instanceof ApiError)) return 'Algo deu errado. Recarregue a página e tente de novo.';
  if (campos.some((campo) => e.fieldErrors[campo])) return null;
  return e.message;
}

function FormAlert({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p className={styles.alert} role="alert">
      <Icon name="alert" size={16} /> {children}
    </p>
  );
}

/** O que a tela do código precisa saber de quem a chamou. */
interface CodeState {
  envio?: EnvioDeCodigo;
}

type Motivo = 'cadastro' | 'primeiro-acesso';

function codePath(email: string, opts: { motivo?: Motivo | null; voltar?: string | null } = {}) {
  const q = new URLSearchParams({ email });
  if (opts.motivo) q.set('motivo', opts.motivo);
  if (opts.voltar) q.set('voltar', opts.voltar);
  return `/conta/codigo?${q}`;
}

// ---------- Entrar ----------
export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const signIn = useSignIn();
  const token = useSession((s) => s.token);
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [senha, setSenha] = useState('');
  const humano = useTurnstile('login');
  const back = safeBack(params.get('voltar'));

  const m = useMutation({
    mutationFn: () => entrar({ email: email.trim(), senha, turnstile_token: humano.token ?? '' }),
    onSuccess: (s) => {
      signIn(s);
      toast({ tone: 'success', title: `Oi, ${s.usuario.nome.split(' ')[0]}!` });
      navigate(back, { replace: true });
    },
    onError: (e) => {
      // O token do Turnstile é de uso único: cada tentativa precisa de outro.
      humano.reset();
      // RN-010: conta criada numa compra, ainda sem senha. O caminho é entrar com código.
      if (codeOf(e) === 'ERR_CONTA_SEM_SENHA') navigate(`/conta/esqueci?${new URLSearchParams({ email: email.trim(), motivo: 'primeiro-acesso' })}`);
      // RN-004: a senha está certa, mas falta o código do cadastro.
      if (codeOf(e) === 'ERR_EMAIL_NAO_VERIFICADO') navigate(codePath(email.trim(), { motivo: 'cadastro', voltar: params.get('voltar') }), { state: { envio: { reenvio_em_segundos: 0, validade_em_minutos: 15 } } satisfies CodeState });
    },
  });

  if (token) return <Navigate to={back} replace />;
  const redirected = codeOf(m.error) === 'ERR_CONTA_SEM_SENHA' || codeOf(m.error) === 'ERR_EMAIL_NAO_VERIFICADO';
  const e = fieldErrors(m.error);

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
        onSubmit={(ev) => {
          ev.preventDefault();
          m.mutate();
        }}
        noValidate
      >
        <FormAlert>{redirected ? null : formError(m.error, ['email', 'senha'])}</FormAlert>
        <TextField label="E-mail" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} required />
        <TextField label="Senha" type="password" autoComplete="current-password" value={senha} onChange={(ev) => setSenha(ev.target.value)} error={e.senha} required />
        <Link to={`/conta/esqueci${email ? `?email=${encodeURIComponent(email)}` : ''}`} className={styles.forgot}>
          Esqueci minha senha
        </Link>
        {humano.widget}
        <Button type="submit" block loading={m.isPending} disabled={!email || !senha || !humano.token}>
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
  const token = useSession((s) => s.token);
  const [f, setF] = useState({ nome: '', email: '', senha: '' });
  const [senhaFraca, setSenhaFraca] = useState(false);
  const humano = useTurnstile('cadastro');
  const voltar = params.get('voltar');

  const m = useMutation({
    mutationFn: () => cadastrar({ nome: f.nome.trim(), email: f.email.trim(), senha: f.senha, turnstile_token: humano.token ?? '' }),
    // RN-004: o cadastro tem duas etapas. A conta só existe depois do código.
    onSuccess: (envio) => navigate(codePath(f.email.trim(), { motivo: 'cadastro', voltar }), { state: { envio } satisfies CodeState }),
    onError: () => humano.reset(),
  });

  if (token) return <Navigate to={safeBack(voltar)} replace />;
  const e = fieldErrors(m.error);

  return (
    <AuthCard eyebrow="useradd --nova-conta" title="Criar conta" footer={<p>Já tem conta? <Link to="/conta/entrar">Entrar</Link></p>}>
      <form
        className={styles.form}
        onSubmit={(ev) => {
          ev.preventDefault();
          // Resposta rápida para quem digita; quem decide é o servidor (RN-150).
          const fraca = !senhaAtendeAPolitica(f.senha);
          setSenhaFraca(fraca);
          if (!fraca) m.mutate();
        }}
        noValidate
      >
        <FormAlert>{formError(m.error, ['nome', 'email', 'senha'])}</FormAlert>
        <TextField label="Nome completo" autoComplete="name" value={f.nome} onChange={(ev) => setF({ ...f, nome: ev.target.value })} error={e.nome} />
        <TextField label="E-mail" type="email" autoComplete="email" value={f.email} onChange={(ev) => setF({ ...f, email: ev.target.value })} error={e.email} />
        <TextField
          label="Senha"
          type="password"
          autoComplete="new-password"
          value={f.senha}
          onChange={(ev) => {
            setF({ ...f, senha: ev.target.value });
            setSenhaFraca(false);
          }}
          error={senhaFraca ? 'A senha ainda não atende a todos os requisitos.' : e.senha}
        />
        <PasswordChecklist senha={f.senha} />
        {humano.widget}
        <Button type="submit" block loading={m.isPending} disabled={!f.nome || !f.email || !f.senha || !humano.token}>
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
  const firstAccess = params.get('motivo') === 'primeiro-acesso';
  const humano = useTurnstile('codigo');

  const m = useMutation({
    mutationFn: () => pedirCodigo({ email: email.trim(), turnstile_token: humano.token ?? '' }),
    // RN-006: a resposta é a mesma, exista ou não o e-mail. A tela seguinte também.
    onSuccess: (envio) => navigate(codePath(email.trim(), { motivo: firstAccess ? 'primeiro-acesso' : null }), { state: { envio } satisfies CodeState }),
    onError: () => humano.reset(),
  });
  const e = fieldErrors(m.error);

  return (
    <AuthCard
      eyebrow={firstAccess ? 'primeiro acesso' : 'passwd --reset'}
      title={firstAccess ? 'Sua conta ainda não tem senha' : 'Esqueci minha senha'}
      lead={
        firstAccess
          ? 'Ela foi criada na sua compra. Vamos mandar um código de 6 dígitos para o seu e-mail: com ele você entra e cria a senha.'
          : 'Digite o e-mail da sua conta. Vamos mandar um código de 6 dígitos para você entrar e criar uma senha nova.'
      }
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
        <FormAlert>{formError(m.error, ['email'])}</FormAlert>
        <TextField label="E-mail cadastrado" type="email" autoComplete="email" value={email} onChange={(ev) => setEmail(ev.target.value)} error={e.email} />
        {humano.widget}
        <Button type="submit" block loading={m.isPending} disabled={!email || !humano.token}>
          Enviar código
        </Button>
      </form>
    </AuthCard>
  );
}

/** Contagem regressiva, em segundos, até poder pedir outro código (RN-005). */
function useCountdown(inicial: number) {
  const [restante, setRestante] = useState(inicial);
  useEffect(() => {
    if (restante <= 0) return;
    const id = window.setTimeout(() => setRestante((r) => r - 1), 1000);
    return () => window.clearTimeout(id);
  }, [restante]);
  return [restante, setRestante] as const;
}

// ---------- Código de 6 dígitos ----------
export function CodePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSignIn();
  const email = params.get('email') ?? '';
  const motivo = params.get('motivo');
  const isSignup = motivo === 'cadastro';
  const firstAccess = motivo === 'primeiro-acesso';
  const envio = (location.state as CodeState | null)?.envio;
  const [validade, setValidade] = useState(envio?.validade_em_minutos ?? 15);
  const [espera, setEspera] = useCountdown(envio?.reenvio_em_segundos ?? 60);
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // O reenvio é um formulário público como os outros: também leva Turnstile (RN-158).
  const humano = useTurnstile(isSignup ? 'reenvio' : 'codigo');

  const verify = useMutation({
    mutationFn: (codigo: string) => (isSignup ? verificarCadastro({ email, codigo }) : entrarComCodigo({ email, codigo })),
    onSuccess: (s) => {
      signIn(s);
      if (isSignup) {
        toast({ tone: 'success', title: 'Conta criada.', detail: `Bem-vindo(a), ${s.usuario.nome.split(' ')[0]}.` });
        navigate(safeBack(params.get('voltar')), { replace: true });
      } else if (!s.usuario.tem_senha) navigate('/conta/nova-senha?primeiro=1', { replace: true });
      else setVerified(true);
    },
    onError: () => {
      setCode('');
      inputRef.current?.focus();
    },
  });
  const resend = useMutation({
    mutationFn: () => {
      const body = { email, turnstile_token: humano.token ?? '' };
      return isSignup ? reenviarCodigoDeCadastro(body) : pedirCodigo(body);
    },
    onSuccess: (novo) => {
      verify.reset();
      setValidade(novo.validade_em_minutos);
      setEspera(novo.reenvio_em_segundos);
      toast({ tone: 'info', title: 'Enviamos um código novo.', detail: email });
    },
    onError: (e) => toast({ tone: 'error', title: 'Não deu para reenviar.', detail: e.message }),
    onSettled: () => humano.reset(),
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
  // RN-005: código vencido, usado ou morto por cinco erros. Só um novo resolve.
  const dead = codeOf(verify.error) === 'ERR_CODIGO_EXPIRADO';
  const onChange = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && !verify.isPending) verify.mutate(digits);
  };

  return (
    <AuthCard
      eyebrow={isSignup ? 'confirme seu e-mail' : firstAccess ? 'primeiro acesso' : 'verificação'}
      title="Digite o código"
      lead={
        <>
          {firstAccess && <>Sua conta foi criada na compra e ainda não tem senha. </>}
          {isSignup && <>Falta só confirmar o seu e-mail. </>}
          Mandamos um código de 6 dígitos para <strong>{email}</strong>. Ele vale por {validade} minutos.
        </>
      }
      footer={
        <p>
          Não chegou? Veja o spam ou{' '}
          <button type="button" className={styles.linkBtn} onClick={() => resend.mutate()} disabled={espera > 0 || resend.isPending || !humano.token}>
            {espera > 0 ? `mande um código novo em ${espera} s` : 'mande um código novo'}
          </button>
          . <Link to={isSignup ? '/conta/cadastro' : `/conta/esqueci?email=${encodeURIComponent(email)}`}>Trocar e-mail</Link>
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
        <FormAlert>{formError(verify.error, ['codigo'])}</FormAlert>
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
            aria-invalid={e.codigo ? true : undefined}
            aria-describedby={e.codigo ? 'codigo-err' : undefined}
          />
          {e.codigo && (
            <p id="codigo-err" className={styles.err} role="alert">
              <Icon name="alert" size={14} /> {e.codigo}
            </p>
          )}
        </div>
        {humano.widget}
        {dead ? (
          <Button type="button" block loading={resend.isPending} disabled={espera > 0 || !humano.token} onClick={() => resend.mutate()}>
            {espera > 0 ? `Pedir outro código em ${espera} s` : 'Pedir outro código'}
          </Button>
        ) : (
          <Button type="submit" block loading={verify.isPending} disabled={code.length !== 6}>
            Confirmar
          </Button>
        )}
      </form>
    </AuthCard>
  );
}

// ---------- Nova senha ----------
export function NewPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const status = useSession((s) => s.status);
  const token = useSession((s) => s.token);
  const setUsuario = useSession((s) => s.setUsuario);
  const location = useLocation();
  const [atual, setAtual] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  // RN-009: a senha atual é dispensada na conta sem senha e nos 15 minutos depois de entrar com
  // código. Quem sabe se a janela ainda vale é o servidor: o campo só aparece se ele pedir.
  const [pedeAtual, setPedeAtual] = useState(false);
  const first = params.get('primeiro') === '1';

  const m = useMutation({
    mutationFn: () => trocarSenha({ nova_senha: pw, ...(pedeAtual ? { senha_atual: atual } : {}) }),
    onSuccess: (usuario) => {
      setUsuario(usuario);
      toast({ tone: 'success', title: first ? 'Senha criada. Bem-vindo(a)!' : 'Senha alterada.' });
      navigate('/conta', { replace: true });
    },
    onError: (e) => {
      if (codeOf(e) === 'ERR_SENHA_ATUAL_INCORRETA') setPedeAtual(true);
    },
  });

  if (status === 'carregando') return <AuthCard eyebrow="passwd" title="Carregando…">{null}</AuthCard>;
  if (!token) return <Navigate to={`/conta/entrar?voltar=${encodeURIComponent(location.pathname)}`} replace />;
  const e = fieldErrors(m.error);
  const mismatch = pw2.length > 0 && pw !== pw2;
  const ok = senhaAtendeAPolitica(pw) && pw === pw2 && (!pedeAtual || atual.length > 0);
  // Na primeira recusa o campo ainda não existia: a mensagem explica por que ele apareceu.
  const erroDaAtual = e.senha_atual ? (atual ? e.senha_atual : 'Para trocar a senha agora, informe a senha atual.') : undefined;

  return (
    <AuthCard
      eyebrow={first ? 'primeiro acesso' : 'passwd'}
      title={first ? 'Crie sua senha' : 'Nova senha'}
      lead={first ? 'Da próxima vez, é só entrar com o e-mail e esta senha.' : 'Escolha uma senha nova para a sua conta. Os outros aparelhos em que você entrou serão desconectados.'}
    >
      <form
        className={styles.form}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (ok) m.mutate();
        }}
        noValidate
      >
        <FormAlert>{formError(m.error, ['nova_senha', 'senha_atual'])}</FormAlert>
        {pedeAtual && <TextField label="Senha atual" type="password" autoComplete="current-password" value={atual} onChange={(ev) => setAtual(ev.target.value)} error={erroDaAtual} />}
        <TextField label="Nova senha" type="password" autoComplete="new-password" value={pw} onChange={(ev) => setPw(ev.target.value)} error={e.nova_senha} />
        <PasswordChecklist senha={pw} />
        <TextField
          label="Repita a senha"
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(ev) => setPw2(ev.target.value)}
          error={mismatch ? 'As senhas não são iguais.' : undefined}
        />
        <Button type="submit" block loading={m.isPending} disabled={!ok}>
          Salvar senha
        </Button>
      </form>
    </AuthCard>
  );
}
