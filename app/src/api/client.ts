import type { ProblemDetails } from './types';

/** Base da API. Vazio = mesma origem; com a API .NET, defina VITE_API_URL. */
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.problem = problem;
  }

  /** Erros de validação por campo (422), se houver. */
  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

// Sessão do cliente: a camada de conta registra de onde vem o token e o que fazer com um 401.
let getToken: () => string | null = () => null;
let onUnauthorized: () => void = () => {};
export function configureAuth(opts: { getToken: () => string | null; onUnauthorized: () => void }) {
  getToken = opts.getToken;
  onUnauthorized = opts.onUnauthorized;
}

interface RequestOptions {
  method?: Method;
  body?: unknown;
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== '') qs.set(k, v);
  }
  const s = qs.toString();
  return `${API_BASE}/api${path}${s ? `?${s}` : ''}`;
}

async function toProblem(res: Response): Promise<ProblemDetails> {
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('json')) {
    try {
      const data = (await res.json()) as Partial<ProblemDetails>;
      return {
        type: data.type,
        title: data.title ?? res.statusText ?? 'Erro',
        status: data.status ?? res.status,
        detail: data.detail,
        errors: data.errors,
      };
    } catch {
      // corpo inválido: cai no genérico abaixo
    }
  }
  return { title: res.statusText || 'Erro na requisição', status: res.status };
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers: {
        Accept: 'application/json, application/problem+json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError({ title: 'Sem conexão', status: 0, detail: 'Não foi possível falar com o servidor.' });
  }

  if (!res.ok) {
    const problem = await toProblem(res);
    // Token vencido/inválido em rota de conta: limpa a sessão local.
    if (res.status === 401 && getToken() && path.startsWith('/me')) onUnauthorized();
    throw new ApiError(problem);
  }
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T;
  return (await res.json()) as T;
}
