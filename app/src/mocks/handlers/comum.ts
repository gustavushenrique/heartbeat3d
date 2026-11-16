// O que os mocks de mais de um módulo usam. Sai junto com o último mock.
import { delay, HttpResponse } from 'msw';
import type { ProblemDetails } from '@/api/types';

export const API = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;

/** Latência de 300 a 600 ms (zerada nos testes). */
export const latency = () => (import.meta.env.MODE === 'test' ? Promise.resolve() : delay(300 + Math.random() * 300));

export function problem(status: number, title: string, detail?: string, errors?: Record<string, string[]>) {
  const body: ProblemDetails = { type: `https://httpstatuses.io/${status}`, title, status, detail, ...(errors ? { errors } : {}) };
  return HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } });
}

export const unauthorized = () => problem(401, 'Sessão expirada', 'Entre de novo para continuar.');

export const onlyDigits = (s: string) => s.replace(/\D/g, '');
export const validCep = (cep: string) => /^\d{8}$/.test(onlyDigits(cep)) && onlyDigits(cep) !== '00000000';

export const EMAIL = /^\S+@\S+\.\S+$/;
export const MATERIALS = ['pla', 'petg'];

export type Errors = Record<string, string[]>;
export const req = (e: Errors, field: string, ok: boolean, msg: string) => {
  if (!ok) e[field] = [msg];
};
