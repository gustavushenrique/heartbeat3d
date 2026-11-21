// Mock do módulo 10 (suporte): chamados do cliente e do admin.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { accountFromRequest, newId, nextTicketNumber, persistAccounts, store, TICKET_CATEGORIES } from '../accounts';
import { isValidPhone } from '@/lib/validators';
import { pedidoDaApi } from '../catalogoDaApi';
import { API, latency, problem, req, unauthorized } from './comum';
import type { NewTicketRequest, Ticket, TicketCategory, TicketReplyRequest, TicketStatus } from '@/api/types';
import type { Errors } from './comum';

const MAX_ATTACHMENTS = 5;

export const suporteHandlers = [
  http.get(`${API}/me/tickets`, async ({ request }) => {
    await latency();
    const a = accountFromRequest(request);
    if (!a) return unauthorized();
    return HttpResponse.json(store.tickets.filter((t) => t.customer.id === a.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt)));
  }),

  http.get(`${API}/me/tickets/:id`, async ({ request, params }) => {
    await latency();
    const a = accountFromRequest(request);
    if (!a) return unauthorized();
    const t = store.tickets.find((x) => x.id === String(params.id) && x.customer.id === a.id);
    return t ? HttpResponse.json(t) : problem(404, 'Chamado não encontrado');
  }),

  http.post(`${API}/me/tickets`, async ({ request }) => {
    await latency();
    const a = accountFromRequest(request);
    if (!a) return unauthorized();
    const b = (await request.json()) as Partial<NewTicketRequest>;
    const e: Errors = {};
    req(e, 'category', TICKET_CATEGORIES.includes(b.category as TicketCategory), 'Escolha o tipo do problema.');
    req(e, 'message', (b.message ?? '').trim().length >= 10, 'Conte o que aconteceu (pelo menos 10 caracteres).');
    req(e, 'attachments', (b.attachments ?? []).length <= MAX_ATTACHMENTS, `No máximo ${MAX_ATTACHMENTS} fotos.`);
    if (b.prefersWhatsapp) req(e, 'whatsappNumber', isValidPhone(b.whatsappNumber ?? ''), 'Informe um WhatsApp válido.');
    // O pedido é da API desde o módulo 7: ela só o devolve ao dono da sessão.
    const order = b.orderId ? await pedidoDaApi(b.orderId, request) : undefined;
    if (b.orderId) req(e, 'orderId', !!order, 'Pedido não encontrado na sua conta.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const now = new Date().toISOString();
    const t: Ticket = {
      id: newId('tkt'),
      number: nextTicketNumber(),
      createdAt: now,
      updatedAt: now,
      category: b.category!,
      status: 'aberto',
      ...(order ? { orderId: order.id, orderNumber: String(order.numero).padStart(4, '0') } : {}),
      message: b.message!.trim(),
      attachments: (b.attachments ?? []).map((x) => ({ id: newId('arq'), name: x.name, url: x.dataUrl })),
      prefersWhatsapp: !!b.prefersWhatsapp,
      ...(b.prefersWhatsapp ? { whatsappNumber: b.whatsappNumber } : {}),
      messages: [],
      customer: { id: a.id, name: a.name, email: a.email },
    };
    store.tickets.push(t);
    persistAccounts();
    return HttpResponse.json(t, { status: 201 });
  }),

  http.get(`${API}/admin/tickets`, async ({ request }) => {
    await latency();
    const u = new URL(request.url);
    const cat = u.searchParams.get('category');
    const st = u.searchParams.get('status');
    return HttpResponse.json(
      store.tickets.filter((t) => (!cat || t.category === cat) && (!st || t.status === st)).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)),
    );
  }),

  http.post(`${API}/admin/tickets/:id/replies`, async ({ params, request }) => {
    await latency();
    const t = store.tickets.find((x) => x.id === String(params.id));
    if (!t) return problem(404, 'Chamado não encontrado');
    const b = (await request.json()) as Partial<TicketReplyRequest>;
    const e: Errors = {};
    req(e, 'channel', ['site', 'whatsapp', 'telefone', 'email'].includes(b.channel ?? ''), 'Escolha o canal.');
    req(e, 'text', (b.text ?? '').trim().length >= 3, 'Escreva a resposta ou um resumo do contato.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const now = new Date().toISOString();
    t.messages.push({ id: newId('msg'), from: 'loja', channel: b.channel!, text: b.text!.trim(), at: now });
    t.status = b.status ?? 'respondido';
    t.updatedAt = now;
    persistAccounts();
    return HttpResponse.json(t, { status: 201 });
  }),

  http.patch(`${API}/admin/tickets/:id`, async ({ params, request }) => {
    await latency();
    const t = store.tickets.find((x) => x.id === String(params.id));
    if (!t) return problem(404, 'Chamado não encontrado');
    const { status } = (await request.json()) as { status?: TicketStatus };
    if (!['aberto', 'em_analise', 'respondido', 'resolvido'].includes(status ?? '')) return problem(422, 'Status inválido');
    t.status = status!;
    t.updatedAt = new Date().toISOString();
    persistAccounts();
    return HttpResponse.json(t);
  }),
];
