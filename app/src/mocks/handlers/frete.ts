// Mock do módulo 6 (frete): cotação de frete.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { shippingOptions } from '../db';
import { API, latency, problem, validCep } from './comum';
import type { ShippingQuoteRequest } from '@/api/types';

export const freteHandlers = [
  http.post(`${API}/shipping/quote`, async ({ request }) => {
    await latency();
    const body = (await request.json()) as ShippingQuoteRequest;
    if (!body?.cep || !validCep(body.cep)) {
      return problem(422, 'CEP inválido', 'Confira o CEP: são 8 números.', { cep: ['CEP inválido.'] });
    }
    return HttpResponse.json(shippingOptions);
  }),
];
