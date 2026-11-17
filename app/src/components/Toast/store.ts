import { create } from 'zustand';

/**
 * Avisos no estilo "Status HTTP": cada um começa com o código que representaria. O estado
 * guarda os visíveis (no máximo 3), a fila dos que esperam e o histórico da sessão, que o
 * sininho do cabeçalho mostra.
 */

/** Código HTTP do aviso, ou `ERR` quando não houve resposta (falha de rede). */
export type Codigo = number | 'ERR';
export type Tom = 'marinho' | 'verde' | 'warn' | 'danger';
export type Papel = 'status' | 'alert';

export interface AcaoDoAviso {
  label: string;
  /** Rota interna: vira link. */
  to?: string;
  onClick?: () => void;
  /**
   * Ação que desfaz o que o aviso conta. Aviso com "Desfazer" só fecha à mão: sumir sozinho
   * tiraria a chance de desfazer de quem demorou para ler.
   */
  desfazer?: boolean;
}

export interface OpcoesDoAviso {
  code: Codigo;
  title: string;
  description?: string;
  /** Até 2: a primeira em destaque, a segunda discreta. */
  actions?: AcaoDoAviso[];
  /** Aviso com a mesma key de um que já aparece atualiza o existente e soma o contador. */
  key?: string;
  /** Tempo em ms, no lugar do calculado. */
  duration?: number;
  /** Só fecha à mão. */
  persistent?: boolean;
}

export interface Aviso extends OpcoesDoAviso {
  id: string;
  /** Quantas vezes o mesmo aviso (mesma key) aconteceu: aparece como ×N. */
  count: number;
  /** Muda a cada atualização: reinicia o tempo e a barra. */
  versao: number;
  /** Fechando: a animação de saída roda antes de o aviso sair da lista. */
  saindo: boolean;
}

export interface ItemDoHistorico {
  id: string;
  code: Codigo;
  title: string;
  description?: string;
  count: number;
  em: number;
}

// ---------- Regras puras ----------

/** Frases curtas dos códigos usados. Só entram no chip as de até 10 caracteres. */
const FRASES: Record<number, string> = {
  100: 'Continue',
  102: 'Processing',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  301: 'Moved',
  304: 'Not Modified',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/** Texto do chip: o código e, se for curta, a frase ("200 OK", "422", "ERR"). */
export function textoDoChip(code: Codigo): string {
  if (code === 'ERR') return 'ERR';
  const frase = FRASES[code];
  return frase && frase.length <= 10 ? `${code} ${frase}` : String(code);
}

export interface Classificacao {
  tom: Tom;
  papel: Papel;
  fechaSozinho: boolean;
  /** Multiplica o tempo: avisos de atenção ficam o dobro. */
  multiplicador: number;
  /** 1xx: mostra o spinner e espera a promise. */
  processando: boolean;
}

/** Tom, papel ARIA e se o aviso fecha sozinho, pela faixa do código. */
export function classificarCodigo(code: Codigo): Classificacao {
  if (code === 'ERR' || code >= 500) return { tom: 'danger', papel: 'alert', fechaSozinho: false, multiplicador: 1, processando: false };
  if (code < 200) return { tom: 'marinho', papel: 'status', fechaSozinho: false, multiplicador: 1, processando: true };
  if (code < 300) return { tom: 'verde', papel: 'status', fechaSozinho: true, multiplicador: 1, processando: false };
  if (code < 400) return { tom: 'marinho', papel: 'status', fechaSozinho: true, multiplicador: 1, processando: false };
  // 400 e 422 são erro de dados: a pessoa precisa corrigir, então o aviso espera ela fechar.
  if (code === 400 || code === 422) return { tom: 'danger', papel: 'alert', fechaSozinho: false, multiplicador: 1, processando: false };
  // 401, 403, 404, 409, 429 e o resto dos 4xx: atenção, com o dobro do tempo para ler.
  return { tom: 'warn', papel: 'alert', fechaSozinho: true, multiplicador: 2, processando: false };
}

const BASE_MS = 4000;
const POR_CARACTERE_MS = 60;
const TETO_MS = 10_000;

/** Tempo na tela: 4 s mais 60 ms por caractere de título e descrição, com teto de 10 s. */
export function duracaoDoAviso(title: string, description = '', multiplicador = 1): number {
  return Math.min(BASE_MS + POR_CARACTERE_MS * (title.length + description.length), TETO_MS) * multiplicador;
}

/** Se o aviso fecha sozinho e depois de quanto tempo. `null` = só fecha à mão. */
export function tempoDoAviso(a: Pick<Aviso, 'code' | 'title' | 'description' | 'duration' | 'persistent' | 'actions'>): number | null {
  const c = classificarCodigo(a.code);
  if (a.persistent || !c.fechaSozinho || a.actions?.some((x) => x.desfazer)) return null;
  return a.duration ?? duracaoDoAviso(a.title, a.description, c.multiplicador);
}

// ---------- Estado ----------

export const MAX_VISIVEIS = 3;
const MAX_HISTORICO = 20;
const MAX_FILA = 20;
/** Duração da animação de saída, em ms. */
export const SAIDA_MS = 160;

interface Estado {
  visiveis: Aviso[];
  fila: Aviso[];
  historico: ItemDoHistorico[];
  naoLidos: number;
  adicionar: (opcoes: OpcoesDoAviso) => string;
  atualizar: (id: string, opcoes: Partial<OpcoesDoAviso>) => void;
  fechar: (id?: string) => void;
  marcarComoLidos: () => void;
  limparHistorico: () => void;
}

let sequencia = 0;
const novoId = () => `aviso-${++sequencia}`;

/** Processando (1xx) não entra no histórico: entra o resultado. */
const vaiParaOHistorico = (code: Codigo) => code === 'ERR' || code >= 200;

function noHistorico(historico: ItemDoHistorico[], a: Aviso): { historico: ItemDoHistorico[]; novo: boolean } {
  const item: ItemDoHistorico = { id: a.id, code: a.code, title: a.title, description: a.description, count: a.count, em: Date.now() };
  const existe = historico.some((h) => h.id === a.id);
  if (existe) return { historico: [item, ...historico.filter((h) => h.id !== a.id)], novo: false };
  return { historico: [item, ...historico].slice(0, MAX_HISTORICO), novo: true };
}

export const useAvisos = create<Estado>()((set, get) => ({
  visiveis: [],
  fila: [],
  historico: [],
  naoLidos: 0,

  adicionar: (opcoes) => {
    const { visiveis, fila } = get();
    // Agrupamento: mesma key de um aviso que aparece (ou espera) atualiza ele, sem empilhar.
    const igual = opcoes.key ? [...visiveis, ...fila].find((a) => a.key === opcoes.key && !a.saindo) : undefined;
    if (igual) {
      const muda = (a: Aviso): Aviso => (a.id === igual.id ? { ...a, ...opcoes, count: a.count + 1, versao: a.versao + 1 } : a);
      set((s) => ({ visiveis: s.visiveis.map(muda), fila: s.fila.map(muda) }));
      const atual = [...get().visiveis, ...get().fila].find((a) => a.id === igual.id)!;
      if (vaiParaOHistorico(atual.code)) set((s) => ({ historico: noHistorico(s.historico, atual).historico }));
      return igual.id;
    }

    const aviso: Aviso = { ...opcoes, id: novoId(), count: 1, versao: 1, saindo: false };
    const ativos = visiveis.filter((a) => !a.saindo).length;
    set((s) => (ativos < MAX_VISIVEIS ? { visiveis: [...s.visiveis, aviso] } : { fila: [...s.fila, aviso].slice(-MAX_FILA) }));
    if (vaiParaOHistorico(aviso.code)) {
      set((s) => {
        const r = noHistorico(s.historico, aviso);
        return { historico: r.historico, naoLidos: s.naoLidos + (r.novo ? 1 : 0) };
      });
    }
    return aviso.id;
  },

  atualizar: (id, opcoes) => {
    const muda = (a: Aviso): Aviso => (a.id === id ? { ...a, ...opcoes, versao: a.versao + 1, saindo: false } : a);
    const antes = [...get().visiveis, ...get().fila].find((a) => a.id === id);
    if (!antes) return;
    set((s) => ({ visiveis: s.visiveis.map(muda), fila: s.fila.map(muda) }));
    const depois = [...get().visiveis, ...get().fila].find((a) => a.id === id)!;
    if (vaiParaOHistorico(depois.code)) {
      set((s) => {
        const r = noHistorico(s.historico, depois);
        return { historico: r.historico, naoLidos: s.naoLidos + (r.novo ? 1 : 0) };
      });
    }
  },

  fechar: (id) => {
    const alvos = id ? [id] : get().visiveis.map((a) => a.id);
    // Quem estava na fila e é fechado sai sem animação.
    set((s) => ({
      visiveis: s.visiveis.map((a) => (alvos.includes(a.id) ? { ...a, saindo: true } : a)),
      fila: id ? s.fila.filter((a) => a.id !== id) : [],
    }));
    setTimeout(() => {
      set((s) => {
        const restantes = s.visiveis.filter((a) => !(alvos.includes(a.id) && a.saindo));
        const vagas = MAX_VISIVEIS - restantes.filter((a) => !a.saindo).length;
        return { visiveis: [...restantes, ...s.fila.slice(0, Math.max(vagas, 0))], fila: s.fila.slice(Math.max(vagas, 0)) };
      });
    }, SAIDA_MS);
  },

  marcarComoLidos: () => set({ naoLidos: 0 }),
  limparHistorico: () => set({ historico: [], naoLidos: 0 }),
}));

/** Volta ao estado inicial (testes). */
export function resetAvisos() {
  useAvisos.setState({ visiveis: [], fila: [], historico: [], naoLidos: 0 });
}
