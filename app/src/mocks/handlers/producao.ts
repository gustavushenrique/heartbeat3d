// Mock do módulo 9 (produção): pedidos no admin, lotes, arquivo de impressão e fila pública.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { publicQueue } from '../extras';
import { paletasDaApi } from '../catalogoDaApi';
import { adminRows, getOrderDetail, setOrderStatus } from '../db';
import { API, latency, problem } from './comum';
import type { OrderStatus, ProductionBatch } from '@/api/types';

const STATUSES: OrderStatus[] = ['aguardando_pagamento', 'pago', 'fila', 'imprimindo', 'enviado', 'entregue', 'atrasado', 'cancelado'];

export const producaoHandlers = [
  http.get(`${API}/admin/orders`, async ({ request }) => {
    await latency();
    const status = new URL(request.url).searchParams.get('status');
    return HttpResponse.json(status ? adminRows.filter((r) => r.status === status) : adminRows);
  }),

  http.get(`${API}/admin/orders/:id`, async ({ params }) => {
    await latency();
    const o = getOrderDetail(String(params.id));
    return o ? HttpResponse.json(o) : problem(404, 'Pedido não encontrado');
  }),

  http.patch(`${API}/admin/orders/:id/status`, async ({ params, request }) => {
    await latency();
    const { status } = (await request.json()) as { status: OrderStatus };
    if (!STATUSES.includes(status)) return problem(422, 'Status inválido', undefined, { status: ['Status desconhecido.'] });
    return setOrderStatus(String(params.id), status) ? new HttpResponse(null, { status: 204 }) : problem(404, 'Pedido não encontrado');
  }),

  http.get(`${API}/admin/production/batches`, async ({ request }) => {
    await latency();
    const pending = adminRows.filter((r) => r.status === 'pago' || r.status === 'fila');
    // Lote = mesmas cores (paleta ou cores livres) + mesmo acabamento (placa de impressão).
    // TODO(decisão): tempo e gramas por peça (estimatedMinutes / estimatedGrams) ainda não foram passados.
    // TODO(decisão): um pedido com vários itens de cores/acabamentos diferentes entra pelo 1º item.
    const groups = new Map<string, ProductionBatch>();
    for (const r of pending) {
      const colorKey = r.paletteId ?? (r.colors ? `${r.colors.base}/${r.colors.text}/${r.colors.accent}` : '?');
      const key = `${colorKey}|${r.finish?.id ?? '?'}`;
      const b = groups.get(key) ?? {
        ...(r.paletteId ? { paletteId: r.paletteId } : {}),
        ...(r.colors ? { colors: r.colors } : {}),
        ...(r.finish ? { finish: r.finish } : {}),
        orderIds: [],
        pieces: 0,
      };
      b.orderIds.push(r.id);
      b.pieces += 1;
      groups.set(key, b);
    }
    // Ordem das paletas do catálogo real (GET /paletas), para os lotes saírem na mesma ordem da loja.
    const order = (await paletasDaApi(request.url)).map((p) => p.slug);
    const batches = [...groups.values()].sort(
      (a, b) => b.pieces - a.pieces || order.indexOf(a.paletteId ?? 'zz') - order.indexOf(b.paletteId ?? 'zz'),
    );
    return HttpResponse.json(batches);
  }),

  http.post(`${API}/admin/orders/:id/svg`, async ({ params }) => {
    await latency();
    if (!adminRows.some((r) => r.id === String(params.id))) return problem(404, 'Pedido não encontrado');
    return HttpResponse.json({ jobId: `job_${String(params.id).replace('ord_', '')}_${Date.now().toString(36)}` }, { status: 202 });
  }),

  http.get(`${API}/queue/public`, async () => {
    await latency();
    return HttpResponse.json(publicQueue());
  }),
];
