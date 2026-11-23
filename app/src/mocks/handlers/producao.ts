// Mock do módulo 9 (produção): os lotes e a fila pública, até a entrega 9.3. Os pedidos do admin
// saíram na 9.1 (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { publicQueue } from '../extras';
import { paletasDaApi } from '../catalogoDaApi';
import { adminRows } from '../db';
import { API, latency } from './comum';
import type { ProductionBatch } from '@/api/types';

export const producaoHandlers = [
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

  http.get(`${API}/queue/public`, async () => {
    await latency();
    return HttpResponse.json(publicQueue());
  }),
];
