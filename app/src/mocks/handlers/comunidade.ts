// Mock do módulo 12 (comunidade): changelog, newsletter e lista de espera.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { changelog, extras, waitlistSummary } from '../extras';
import { produtoDaApi } from '../catalogoDaApi';
import { API, latency, problem, req, EMAIL } from './comum';
import type { NewsletterRequest, NewsletterResponse, WaitlistResponse } from '@/api/types';
import type { Errors } from './comum';

// TODO(decisão): cupom de boas-vindas real.
const NEWSLETTER_COUPON = 'CHANGELOG10';

export const comunidadeHandlers = [
  http.get(`${API}/changelog`, async () => {
    await latency();
    return HttpResponse.json(changelog());
  }),

  http.post(`${API}/newsletter`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<NewsletterRequest>;
    const e: Errors = {};
    req(e, 'email', EMAIL.test(b.email ?? ''), 'E-mail inválido.');
    req(e, 'consent', b.consent === true, 'Marque que aceita receber os e-mails.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const isNew = !extras.newsletter.has(b.email!.toLowerCase());
    extras.newsletter.add(b.email!.toLowerCase());
    const body: NewsletterResponse = { coupon: NEWSLETTER_COUPON };
    return HttpResponse.json(body, { status: isNew ? 201 : 200 });
  }),

  http.post(`${API}/products/:slug/notify`, async ({ params, request }) => {
    await latency();
    // O produto vem da API (módulo 3); a lista de espera continua mock até o módulo 12.
    const p = await produtoDaApi(String(params.slug), request.url);
    if (!p) return problem(404, 'Produto não encontrado');
    if (p.disponibilidade !== 'EM_BREVE') return problem(422, 'Produto já disponível', 'Este produto já pode ser comprado.');
    const { email = '' } = (await request.json()) as { email?: string };
    if (!EMAIL.test(email)) return problem(422, 'E-mail inválido', undefined, { email: ['E-mail inválido.'] });
    const set = extras.waitlist.get(p.slug) ?? new Set<string>();
    set.add(email.toLowerCase());
    extras.waitlist.set(p.slug, set);
    const body: WaitlistResponse = { count: set.size };
    return HttpResponse.json(body, { status: 201 });
  }),

  http.get(`${API}/admin/waitlist`, async () => {
    await latency();
    return HttpResponse.json(waitlistSummary());
  }),
];
