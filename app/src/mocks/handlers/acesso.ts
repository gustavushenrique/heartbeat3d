// Mock do módulo 1 (acesso): cadastro, login, código e troca de senha.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { accountFromRequest, checkCode, CODE_TTL_SECONDS, endSession, findByEmail, issueCode, publicCustomer, register as registerAccount, setPassword, startSession } from '../accounts';
import { API, latency, problem, req, EMAIL, unauthorized } from './comum';
import type { CodeSent, CodeVerified, RegisterRequest } from '@/api/types';
import type { Errors } from './comum';

export const acessoHandlers = [
  http.post(`${API}/auth/register`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<RegisterRequest>;
    const e: Errors = {};
    req(e, 'name', (b.name ?? '').trim().split(/\s+/).length >= 2, 'Informe nome e sobrenome.');
    req(e, 'email', EMAIL.test(b.email ?? ''), 'E-mail inválido.');
    req(e, 'password', (b.password ?? '').length >= 8, 'A senha precisa ter pelo menos 8 caracteres.');
    if (!e.email && findByEmail(b.email!)) {
      const existing = findByEmail(b.email!)!;
      e.email = [existing.hasPassword ? 'Já existe conta com esse e-mail. Entre ou recupere a senha.' : 'Você já tem conta (criada numa compra). Use "Esqueci minha senha" para criar a senha.'];
    }
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    return HttpResponse.json(startSession(registerAccount(b.name!, b.email!, b.password!)), { status: 201 });
  }),

  http.post(`${API}/auth/login`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as { email?: string; password?: string };
    const a = findByEmail(b.email ?? '');
    if (a && !a.hasPassword)
      return HttpResponse.json(
        { type: 'https://placas.dev/problemas/sem-senha', title: 'Conta sem senha', status: 409, detail: 'Sua conta foi criada na compra e ainda não tem senha. Vamos mandar um código para você criar uma.' },
        { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
      );
    if (!a || a.password !== b.password) return problem(401, 'E-mail ou senha incorretos', 'Confira os dados ou use "Esqueci minha senha".');
    return HttpResponse.json(startSession(a));
  }),

  http.post(`${API}/auth/logout`, async ({ request }) => {
    endSession(request);
    return new HttpResponse(null, { status: 204 });
  }),

  // Não revela se o e-mail existe: sempre 202. Só gera código para conta existente.
  http.post(`${API}/auth/password/code`, async ({ request }) => {
    await latency();
    const { email = '' } = (await request.json()) as { email?: string };
    if (!EMAIL.test(email)) return problem(422, 'E-mail inválido', undefined, { email: ['E-mail inválido.'] });
    const a = findByEmail(email);
    const code = a ? issueCode(email) : undefined;
    const body: CodeSent = { sentTo: email.trim().toLowerCase(), expiresInSeconds: CODE_TTL_SECONDS, ...(code ? { devCode: code } : {}) };
    return HttpResponse.json(body, { status: 202 });
  }),

  http.post(`${API}/auth/password/verify`, async ({ request }) => {
    await latency();
    const { email = '', code = '' } = (await request.json()) as { email?: string; code?: string };
    const r = checkCode(email, code);
    if (r === 'expired') return problem(410, 'Código expirado', 'Peça um código novo.', { code: ['Código expirado. Peça um novo.'] });
    if (r === 'blocked') return problem(429, 'Muitas tentativas', 'Peça um código novo.', { code: ['Muitas tentativas. Peça um código novo.'] });
    if (r === 'invalid') return problem(422, 'Código incorreto', undefined, { code: ['Código incorreto. Confira o e-mail.'] });
    const a = findByEmail(email)!;
    const body: CodeVerified = { ...startSession(a), hasPassword: a.hasPassword };
    return HttpResponse.json(body);
  }),

  http.put(`${API}/me/password`, async ({ request }) => {
    await latency();
    const a = accountFromRequest(request);
    if (!a) return unauthorized();
    const { password = '' } = (await request.json()) as { password?: string };
    if (password.length < 8) return problem(422, 'Senha fraca', undefined, { password: ['A senha precisa ter pelo menos 8 caracteres.'] });
    setPassword(a, password);
    return HttpResponse.json(publicCustomer(a));
  }),
];
