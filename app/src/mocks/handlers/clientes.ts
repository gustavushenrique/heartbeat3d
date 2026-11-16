// Mock do módulo 2 (dados do cliente): leitura e edição da conta.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { accountFromRequest, newId, persistAccounts, publicCustomer } from '../accounts';
import { isValidPhone } from '@/lib/validators';
import { API, latency, problem, req, unauthorized } from './comum';
import type { CustomerUpdate } from '@/api/types';
import type { Errors } from './comum';

export const clientesHandlers = [
  http.get(`${API}/me`, async ({ request }) => {
    await latency();
    const a = accountFromRequest(request);
    return a ? HttpResponse.json(publicCustomer(a)) : unauthorized();
  }),

  http.put(`${API}/me`, async ({ request }) => {
    await latency();
    const a = accountFromRequest(request);
    if (!a) return unauthorized();
    const b = (await request.json()) as Partial<CustomerUpdate>;
    const e: Errors = {};
    req(e, 'name', (b.name ?? '').trim().split(/\s+/).length >= 2, 'Informe nome e sobrenome.');
    (b.phones ?? []).forEach((p, i) => req(e, `phones[${i}].number`, isValidPhone(p.number), 'Telefone inválido. Use DDD + número.'));
    (b.addresses ?? []).forEach((x, i) => {
      req(e, `addresses[${i}].cep`, /^\d{5}-?\d{3}$/.test(x.cep), 'CEP inválido.');
      req(e, `addresses[${i}].street`, !!x.street?.trim(), 'Informe a rua.');
      req(e, `addresses[${i}].number`, !!x.number?.trim(), 'Informe o número.');
      req(e, `addresses[${i}].city`, !!x.city?.trim(), 'Informe a cidade.');
      req(e, `addresses[${i}].state`, /^[A-Z]{2}$/.test(x.state ?? ''), 'UF inválida.');
    });
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const onePrimary = <T extends { primary: boolean }>(list: T[]) => list.map((x, i) => ({ ...x, primary: list.some((y) => y.primary) ? x.primary && list.findIndex((y) => y.primary) === i : i === 0 }));
    a.name = b.name!.trim();
    if (b.cpf !== undefined) a.cpf = b.cpf;
    a.phones = onePrimary((b.phones ?? []).map((p) => ({ ...p, id: p.id || newId('tel') })));
    a.addresses = onePrimary((b.addresses ?? []).map((x) => ({ ...x, id: x.id || newId('end') })));
    persistAccounts();
    return HttpResponse.json(publicCustomer(a));
  }),
];
