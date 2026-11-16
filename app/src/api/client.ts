import type { ProblemDetails } from './types';

/** Base da API. Vazio = mesma origem (proxy do Vite no desenvolvimento, mesmo domínio na produção). */
export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/**
 * Envelope da API real (docs/api/conventions.md §1). Os módulos que ainda estão no mock
 * respondem o dado direto e, no erro, problem+json: o cliente entende os dois e entrega a
 * mesma coisa para as telas. Quando o último módulo migrar, o ramo do problem+json sai (DT-04).
 */
interface Envelope {
  success: boolean;
  message: string;
  data: unknown;
  error: string | null;
}

function isEnvelope(body: unknown): body is Envelope {
  if (typeof body !== 'object' || body === null) return false;
  const b = body as Record<string, unknown>;
  return typeof b.success === 'boolean' && typeof b.message === 'string' && 'data' in b && 'error' in b;
}

const UNEXPECTED_RESPONSE = 'O servidor respondeu de um jeito inesperado. Tente de novo em instantes.';

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails;
  /** Código `ERR_*` da API real. A tela decide o comportamento por ele; ausente nas respostas do mock. */
  readonly code?: string;

  constructor(problem: ProblemDetails, code?: string) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.problem = problem;
    this.code = code;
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

/** Lê o corpo como JSON. Devolve `undefined` quando não é JSON ou está malformado. */
async function readJson(res: Response): Promise<unknown> {
  if (!(res.headers.get('content-type') ?? '').includes('json')) return undefined;
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

/** `data.campos` do envelope (`{ campo: 'mensagem' }`) no formato que as telas já leem (`{ campo: ['mensagem'] }`). */
function fieldErrorsFromEnvelope(data: unknown): Record<string, string[]> | undefined {
  const campos = (data as { campos?: unknown } | null)?.campos;
  if (typeof campos !== 'object' || campos === null) return undefined;
  return Object.fromEntries(Object.entries(campos).map(([campo, mensagem]) => [campo, [String(mensagem)]]));
}

function toApiError(res: Response, body: unknown): ApiError {
  if (isEnvelope(body)) {
    const errors = fieldErrorsFromEnvelope(body.data);
    return new ApiError({ title: body.message, status: res.status, detail: body.message, ...(errors ? { errors } : {}) }, body.error ?? undefined);
  }
  if (typeof body === 'object' && body !== null) {
    const data = body as Partial<ProblemDetails>;
    return new ApiError({
      type: data.type,
      title: data.title ?? res.statusText ?? 'Erro',
      status: data.status ?? res.status,
      detail: data.detail,
      errors: data.errors,
    });
  }
  // Resposta que não é JSON não veio da API: é a borda (bloqueio ou limite do Cloudflare) ou um
  // proxy fora do ar. O texto dela não é para a pessoa ler (docs/infra/cloudflare.md §11).
  return new ApiError({ title: res.statusText || 'Erro na requisição', status: res.status, detail: UNEXPECTED_RESPONSE });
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
    const error = toApiError(res, await readJson(res));
    // Token vencido/inválido em rota de conta: limpa a sessão local.
    if (res.status === 401 && getToken() && path.startsWith('/me')) onUnauthorized();
    throw error;
  }
  // O mock responde 204 em operação sem retorno; a API real não tem 204 e manda `data: null`.
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T;
  const body: unknown = await res.json();
  return (isEnvelope(body) ? body.data : body) as T;
}
