import { create } from 'zustand';
import { ApiError, configureAuth } from '@/api/client';
import { renovarSessao as pedirRenovacao, type Sessao, type Usuario } from '@/api/endpoints';

/**
 * Sessão do cliente, **só em memória** (PT-032). O token de acesso nunca vai para o
 * localStorage, onde qualquer script da página o leria. Quem sobrevive ao F5 é o cookie de
 * refresh, HttpOnly: ao abrir, o app pede a renovação e recebe um token novo (RN-011, RN-012).
 */
export type StatusDaSessao = 'carregando' | 'anonimo' | 'autenticado';

interface SessionState {
  /** `carregando` só existe enquanto a abertura do app espera a renovação. */
  status: StatusDaSessao;
  token: string | null;
  usuario: Usuario | null;
  /** Primeiro nome, para o header ("Oi, Ana"). */
  firstName: string | null;
  /**
   * A pessoa clicou em "Sair". As telas protegidas mandam para a home, e não para o login: a
   * navegação do roteador é uma transição e chega depois da sessão vazia, e sem esta marca a tela
   * protegida veria a sessão vazia primeiro e abriria o login.
   */
  saiuPorVontade: boolean;
  signIn: (sessao: Sessao) => void;
  /** `porVontade`: saída pedida pela pessoa ("Sair"); sem ela, é sessão expirada ou derrubada. */
  signOut: (porVontade?: boolean) => void;
  /** Troca os dados do usuário sem mexer no token (ex.: depois de definir a senha). */
  setUsuario: (usuario: Usuario) => void;
  /** O nome é editado em "Meus dados", que ainda é mock (módulo 2). */
  rename: (nome: string) => void;
}

/**
 * Marca, sem nenhum segredo, de que este navegador tem (ou teve) uma sessão. Evita pedir a
 * renovação em toda visita de quem nunca entrou, e avisa as outras abas de um logout.
 */
export const SESSION_FLAG = 'hb3d-sessao';
/** Chave da sessão antiga do mock, que guardava o token. É apagada na abertura. */
const CHAVE_ANTIGA = 'pn-session';

const armazenamento = {
  tem: () => {
    try {
      return localStorage.getItem(SESSION_FLAG) === '1';
    } catch {
      return false;
    }
  },
  marcar: () => {
    try {
      localStorage.setItem(SESSION_FLAG, '1');
    } catch {
      /* sem armazenamento: a sessão vale até fechar a aba */
    }
  },
  limpar: () => {
    try {
      localStorage.removeItem(SESSION_FLAG);
      localStorage.removeItem(CHAVE_ANTIGA);
    } catch {
      /* ignore */
    }
  },
};

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;
const ANONIMO = { status: 'anonimo' as const, token: null, usuario: null, firstName: null, saiuPorVontade: false };

export const useSession = create<SessionState>()((set) => ({
  ...ANONIMO,
  signIn: (sessao) => {
    armazenamento.marcar();
    set({ status: 'autenticado', token: sessao.access_token, usuario: sessao.usuario, firstName: primeiroNome(sessao.usuario.nome), saiuPorVontade: false });
  },
  signOut: (porVontade = false) => {
    armazenamento.limpar();
    set({ ...ANONIMO, saiuPorVontade: porVontade });
  },
  setUsuario: (usuario) => set({ usuario, firstName: primeiroNome(usuario.nome) }),
  rename: (nome) => set((s) => (s.usuario ? { usuario: { ...s.usuario, nome }, firstName: primeiroNome(nome) } : s)),
}));

/**
 * Só uma aba renova por vez. O refresh é rotativo: se duas abas mandassem o mesmo cookie, a
 * segunda chegaria com o refresh já trocado, e o servidor encerraria a sessão como roubo
 * (RN-012). Com a trava, a segunda espera e manda o cookie que a primeira acabou de receber.
 */
function comTravaEntreAbas<T>(tarefa: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('hb3d-refresh', tarefa);
  return tarefa();
}

let renovacaoEmAndamento: Promise<boolean> | null = null;

/**
 * Renova a sessão pelo cookie de refresh. Devolve se há sessão depois da tentativa. Chamadas
 * simultâneas na mesma aba dividem uma única requisição.
 */
export function renovarSessao(): Promise<boolean> {
  renovacaoEmAndamento ??= comTravaEntreAbas(async () => {
    try {
      useSession.getState().signIn(await pedirRenovacao());
      return true;
    } catch (erro) {
      // 401: o refresh não vale mais (venceu, foi revogado ou não existe). Falha de rede ou do
      // servidor não encerra nada: a marca fica, e a próxima abertura tenta de novo.
      if (erro instanceof ApiError && erro.status === 401) useSession.getState().signOut();
      return false;
    }
  }).finally(() => {
    renovacaoEmAndamento = null;
  });
  return renovacaoEmAndamento;
}

/**
 * Abertura do app: quem tem a marca recupera a sessão antes de as telas protegidas decidirem
 * se mandam para o login. É chamada uma vez, em `main.tsx`.
 */
export async function restaurarSessao(): Promise<void> {
  try {
    localStorage.removeItem(CHAVE_ANTIGA);
  } catch {
    /* ignore */
  }
  if (!armazenamento.tem()) return;
  useSession.setState({ status: 'carregando' });
  await renovarSessao();
  if (useSession.getState().status === 'carregando') useSession.setState({ status: 'anonimo' });
}

// Sair numa aba derruba a sessão em memória das outras; entrar numa aba recupera nas outras.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (evento) => {
    if (evento.key !== SESSION_FLAG) return;
    const { token, status } = useSession.getState();
    if (evento.newValue === null && token) useSession.setState(ANONIMO);
    if (evento.newValue === '1' && !token && status !== 'carregando') void renovarSessao();
  });
}

configureAuth({
  getToken: () => useSession.getState().token,
  refreshSession: renovarSessao,
  onUnauthorized: () => useSession.getState().signOut(),
});
