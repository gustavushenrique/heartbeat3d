// Mock do módulo 13 (pedidos para empresas): pedido de orçamento e a lista do admin.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { newId } from '../accounts';
import { isValidPhone } from '@/lib/validators';
import { extras } from '../extras';
import { API, latency, problem, req, EMAIL } from './comum';
import type { Quote, QuoteRequest } from '@/api/types';
import type { Errors } from './comum';

const QUOTE_KINDS = ['sala_reuniao', 'brinde_time', 'porta_escritorio', 'evento', 'outro'];
const QUOTE_STATUSES = ['novo', 'em_contato', 'proposta_enviada', 'fechado', 'perdido'];

export const orcamentosHandlers = [
  http.post(`${API}/b2b/quotes`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<QuoteRequest>;
    const e: Errors = {};
    req(e, 'company', !!b.company?.trim(), 'Informe a empresa.');
    req(e, 'contactName', !!b.contactName?.trim(), 'Informe seu nome.');
    req(e, 'email', EMAIL.test(b.email ?? ''), 'E-mail inválido.');
    req(e, 'phone', isValidPhone(b.phone ?? ''), 'Telefone inválido. Use DDD + número.');
    req(e, 'kind', QUOTE_KINDS.includes(b.kind ?? ''), 'Escolha o tipo de pedido.');
    req(e, 'quantity', Number.isInteger(b.quantity) && b.quantity! >= 1, 'Quantidade a partir de 1.');
    req(e, 'message', (b.message ?? '').trim().length >= 10, 'Conte um pouco do que precisa (pelo menos 10 caracteres).');
    if (b.neededBy) req(e, 'neededBy', /^\d{4}-\d{2}-\d{2}$/.test(b.neededBy), 'Data inválida.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const { attachment, ...rest } = b as QuoteRequest;
    const q: Quote = {
      ...rest,
      id: newId('orc'),
      number: String(extras.quotes.reduce((m, x) => Math.max(m, Number(x.number)), 0) + 1).padStart(4, '0'),
      createdAt: new Date().toISOString(),
      status: 'novo',
      ...(attachment ? { attachmentUrl: attachment.dataUrl } : {}),
    };
    extras.quotes.unshift(q);
    return HttpResponse.json(q, { status: 201 });
  }),

  http.get(`${API}/admin/quotes`, async () => {
    await latency();
    return HttpResponse.json(extras.quotes);
  }),

  http.patch(`${API}/admin/quotes/:id`, async ({ params, request }) => {
    await latency();
    const q = extras.quotes.find((x) => x.id === String(params.id));
    if (!q) return problem(404, 'Orçamento não encontrado');
    const { status } = (await request.json()) as { status?: string };
    if (!QUOTE_STATUSES.includes(status ?? '')) return problem(422, 'Status inválido');
    q.status = status as Quote['status'];
    return HttpResponse.json(q);
  }),
];
