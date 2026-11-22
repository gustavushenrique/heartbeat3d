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
  /** Segundos do `Retry-After` (429): o aviso diz quanto falta para tentar de novo. */
  readonly retryAfter?: number;
  /** O `data` do envelope de erro, quando ele leva mais que os campos (o pedido já feito, no ERR_PEDIDO_DUPLICADO). */
  readonly data?: unknown;

  constructor(problem: ProblemDetails, code?: string, retryAfter?: number, data?: unknown) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
    this.status = problem.status;
    this.problem = problem;
    this.code = code;
    this.retryAfter = retryAfter;
    this.data = data;
  }

  /** Erros de validação por campo (422), se houver. */
  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

// Sessão do cliente: a camada de conta registra de onde vem o token, como renová-lo e o que
// fazer quando a sessão acabou. O cliente HTTP não conhece a store, para não criar ciclo.
let getToken: () => string | null = () => null;
let refreshSession: () => Promise<boolean> = () => Promise.resolve(false);
let onUnauthorized: () => void = () => {};
export function configureAuth(opts: { getToken: () => string | null; refreshSession: () => Promise<boolean>; onUnauthorized: () => void }) {
  getToken = opts.getToken;
  refreshSession = opts.refreshSession;
  onUnauthorized = opts.onUnauthorized;
}

// As rotas de /auth não renovam nem encerram a sessão por conta própria: quem cuida do
// resultado delas é a própria camada de conta (um 401 no refresh não pode pedir outro refresh).
const ROTAS_DE_AUTH = '/v1/auth/';

interface RequestOptions {
  method?: Method;
  /** JSON, ou `FormData` na rota com arquivo: o navegador monta o multipart com a fronteira. */
  body?: unknown;
  /** `blob` para a rota que devolve o próprio arquivo, sem envelope (a imagem do banner no admin). */
  resposta?: 'json' | 'blob';
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
  /** Cabeçalhos da rota, como o Idempotency-Key do checkout (RN-079). */
  headers?: Record<string, string>;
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

/** `Retry-After` em segundos, quando vem como número (é o que a API e o mock mandam). */
function retryAfterDe(res: Response): number | undefined {
  const segundos = Number(res.headers.get('Retry-After'));
  return Number.isFinite(segundos) && segundos > 0 ? segundos : undefined;
}

function toApiError(res: Response, body: unknown): ApiError {
  if (isEnvelope(body)) {
    const errors = fieldErrorsFromEnvelope(body.data);
    return new ApiError({ title: body.message, status: res.status, detail: body.message, ...(errors ? { errors } : {}) }, body.error ?? undefined, retryAfterDe(res), body.data);
  }
  if (typeof body === 'object' && body !== null) {
    const data = body as Partial<ProblemDetails>;
    return new ApiError({
      type: data.type,
      title: data.title ?? res.statusText ?? 'Erro',
      status: data.status ?? res.status,
      detail: data.detail,
      errors: data.errors,
    }, undefined, retryAfterDe(res));
  }
  // Resposta que não é JSON não veio da API: é a borda (bloqueio ou limite do Cloudflare) ou um
  // proxy fora do ar. O texto dela não é para a pessoa ler (docs/infra/cloudflare.md §11).
  return new ApiError({ title: res.statusText || 'Erro na requisição', status: res.status, detail: UNEXPECTED_RESPONSE });
}

export function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return send<T>(path, opts, true);
}

async function send<T>(path: string, opts: RequestOptions, canRefresh: boolean): Promise<T> {
  const token = getToken();
  const arquivo = opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      headers: {
        Accept: opts.resposta === 'blob' ? '*/*' : 'application/json, application/problem+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        // No FormData, o Content-Type fica com o navegador: ele põe a fronteira do multipart.
        ...(opts.body !== undefined && !arquivo ? { 'Content-Type': 'application/json' } : {}),
        ...opts.headers,
      },
      body: opts.body === undefined ? undefined : arquivo ? (opts.body as FormData) : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError({ title: 'Sem conexão', status: 0, detail: 'Não foi possível falar com o servidor.' });
  }

  if (!res.ok) {
    const error = toApiError(res, await readJson(res));
    if (res.status === 401 && token && !path.startsWith(ROTAS_DE_AUTH)) {
      // O token de acesso dura 15 minutos (RN-011): vencido, renova uma vez e repete.
      if (error.code === 'ERR_SESSAO_EXPIRADA' && canRefresh) {
        if (await refreshSession()) return send<T>(path, opts, false);
      } else {
        // Sessão encerrada no servidor (logout, troca de senha, reuso de refresh), ou 401 de
        // rota de conta que ainda é mock: a sessão local não vale mais.
        onUnauthorized();
      }
    }
    throw error;
  }
  if (opts.resposta === 'blob') return (await res.blob()) as T;
  // O mock responde 204 em operação sem retorno; a API real não tem 204 e manda `data: null`.
  if (res.status === 204 || res.headers.get('content-length') === '0') return undefined as T;
  const body: unknown = await res.json();
  return (isEnvelope(body) ? body.data : body) as T;
}
