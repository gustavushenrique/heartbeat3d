// Mock do módulo 3 (catálogo): paletas, cores, profissões, montador, produtos e kits.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { findKit, listKits } from '../extras';
import { getBuilderOptions, listPalettes, listProfessions, productSummaries, registry, findProductDetail } from '../db';
import { API, latency, problem } from './comum';
import type { CategoryId } from '@/api/types';

export const catalogoHandlers = [
  http.get(`${API}/palettes`, async () => {
    await latency();
    return HttpResponse.json(listPalettes());
  }),

  http.get(`${API}/filaments`, async () => {
    await latency();
    return HttpResponse.json(registry.filaments);
  }),

  http.get(`${API}/professions`, async () => {
    await latency();
    return HttpResponse.json(listProfessions());
  }),

  http.get(`${API}/builder`, async () => {
    await latency();
    return HttpResponse.json(getBuilderOptions());
  }),

  http.get(`${API}/products`, async ({ request }) => {
    await latency();
    const url = new URL(request.url);
    const category = url.searchParams.get('category') as CategoryId | null;
    const profession = url.searchParams.get('profession');
    const q = url.searchParams.get('q')?.trim().toLowerCase();
    const list = productSummaries.filter(
      (p) =>
        (!category || p.category === category) &&
        (!profession || !!p.professions?.includes(profession)) &&
        (!q || [p.title, p.typeLabel ?? '', ...p.previewLines].join(' ').toLowerCase().includes(q)),
    );
    return HttpResponse.json(list);
  }),

  http.get(`${API}/products/:slug`, async ({ params }) => {
    await latency();
    const p = findProductDetail(String(params.slug));
    return p ? HttpResponse.json(p) : problem(404, 'Produto não encontrado', `Não existe produto com o slug "${String(params.slug)}".`);
  }),

  http.get(`${API}/kits`, async () => {
    await latency();
    return HttpResponse.json(listKits());
  }),

  http.get(`${API}/kits/:slug`, async ({ params }) => {
    await latency();
    const k = findKit(String(params.slug));
    return k ? HttpResponse.json(k) : problem(404, 'Kit não encontrado');
  }),
];
