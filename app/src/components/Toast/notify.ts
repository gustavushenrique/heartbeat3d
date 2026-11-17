import { ApiError } from '@/api/client';
import type { ProblemDetails } from '@/api/types';
import { useAvisos, type Codigo, type OpcoesDoAviso } from './store';

type Atalho = Omit<OpcoesDoAviso, 'code' | 'title'>;
/** Na promise, cada etapa aceita só o título ou o aviso inteiro (sem o código, que tem padrão). */
type Etapa<T> = string | (Partial<OpcoesDoAviso> & { title: string }) | ((valor: T) => string | (Partial<OpcoesDoAviso> & { title: string }));

const doEstado = () => useAvisos.getState();

/** Mostra um aviso e devolve o id, para atualizar ou fechar depois. */
export function notify(opcoes: OpcoesDoAviso): string {
  return doEstado().adicionar(opcoes);
}

notify.ok = (title: string, opts: Atalho = {}) => notify({ ...opts, code: 200, title });
notify.created = (title: string, opts: Atalho = {}) => notify({ ...opts, code: 201, title });
notify.accepted = (title: string, opts: Atalho = {}) => notify({ ...opts, code: 202, title });
notify.update = (id: string, opts: Partial<OpcoesDoAviso>) => doEstado().atualizar(id, opts);
notify.dismiss = (id?: string) => doEstado().fechar(id);

function resolverEtapa<T>(etapa: Etapa<T>, valor: T, padrao: Codigo): OpcoesDoAviso {
  const r = typeof etapa === 'function' ? etapa(valor) : etapa;
  return typeof r === 'string' ? { code: padrao, title: r } : { code: padrao, ...r };
}

/**
 * Mostra o 102 enquanto a promise corre e transforma o mesmo aviso no resultado, sem empilhar
 * outro. Sem `error`, a falha vira aviso pelo `notifyFromProblem`. Devolve a própria promise:
 * quem chama decide o que fazer com o valor ou com o erro.
 */
notify.promise = <T>(promise: Promise<T>, etapas: { loading: string; success: Etapa<T>; error?: Etapa<unknown> }): Promise<T> => {
  const id = notify({ code: 102, title: etapas.loading });
  promise.then(
    (valor) => {
      const final = resolverEtapa(etapas.success, valor, 200);
      // O 102 não tinha descrição nem ações: o resultado não herda nada dele.
      notify.update(id, { description: undefined, actions: undefined, ...final });
    },
    (erro: unknown) => {
      const final = etapas.error ? resolverEtapa(etapas.error, erro, 500) : opcoesDoProblema(erro);
      notify.update(id, { description: undefined, actions: undefined, ...final });
    },
  );
  return promise;
};

const SEM_CONEXAO: OpcoesDoAviso = { code: 'ERR', title: 'Sem conexão com o servidor', description: 'Confira a internet e tente de novo em instantes.' };

/** O aviso que um erro da API representa, sem mostrar. */
export function opcoesDoProblema(erro: unknown): OpcoesDoAviso {
  if (erro instanceof ApiError) {
    // status 0: o fetch não teve resposta (rede caiu, servidor fora do ar).
    if (erro.status === 0) return SEM_CONEXAO;
    if (erro.status === 429) return avisoDeMuitasTentativas(erro.retryAfter);
    const { title, detail } = erro.problem;
    // A API v1 manda a mesma mensagem como título e detalhe: não repete.
    return { code: erro.status, title, ...(detail && detail !== title ? { description: detail } : {}) };
  }
  if (eProblema(erro)) {
    if (erro.status === 429) return avisoDeMuitasTentativas();
    return { code: erro.status, title: erro.title, ...(erro.detail ? { description: erro.detail } : {}) };
  }
  if (erro instanceof TypeError) return SEM_CONEXAO;
  return { code: 500, title: 'Algo deu errado do nosso lado', description: 'Tente de novo em instantes.' };
}

function eProblema(x: unknown): x is ProblemDetails {
  return typeof x === 'object' && x !== null && typeof (x as ProblemDetails).status === 'number' && typeof (x as ProblemDetails).title === 'string';
}

function avisoDeMuitasTentativas(segundos?: number): OpcoesDoAviso {
  return {
    code: 429,
    title: 'Calma, dev: muitas tentativas',
    description: segundos ? `Tente de novo em ${segundos} s.` : 'Espere um pouco e tente de novo.',
  };
}

/**
 * Converte um erro da API num aviso: `application/problem+json` (RFC 7807) do mock ou o
 * `ApiError` do cliente, com código = status, título = title e descrição = detail. As opções
 * sobrescrevem o que veio, como um título com o contexto da tela ("Não deu para salvar.").
 * O cliente HTTP não chama isto sozinho: erro de formulário aparece no campo, e o aviso só
 * resume.
 */
export function notifyFromProblem(problema: unknown, opts: Partial<OpcoesDoAviso> = {}): string {
  const base = opcoesDoProblema(problema);
  const { title, description, ...resto } = opts;
  // Sem conexão e muitas tentativas já dizem o que fazer: o título da tela não passa na frente.
  if (base.code === 'ERR' || base.code === 429) return notify({ ...base, ...resto });
  // Com um título de contexto da tela, o que a API disse vira a descrição.
  const doServidor = base.description ?? (title && base.title !== title ? base.title : undefined);
  return notify({ ...base, ...resto, title: title ?? base.title, description: description ?? doServidor });
}
