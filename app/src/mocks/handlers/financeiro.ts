// Mock do módulo 11 (financeiro): faturamento, estoque, compras, pesagens e custos.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { daysAgo, DEFAULT_SETTINGS, finance, salesReport, stockReport, ymd } from '../finance';
import { coresDaApi } from '../catalogoDaApi';
import { API, latency, problem, req, MATERIALS } from './comum';
import type { CostSettings, FilamentPurchase, FilamentPurchaseInput, StockAdjustment, StockAdjustmentInput } from '@/api/types';
import type { Errors } from './comum';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export const financeiroHandlers = [
  http.get(`${API}/admin/reports/sales`, async ({ request }) => {
    await latency();
    const u = new URL(request.url);
    const to = u.searchParams.get('to') ?? ymd(daysAgo(0));
    const from = u.searchParams.get('from') ?? ymd(daysAgo(29));
    if (!ISO_DAY.test(from) || !ISO_DAY.test(to) || from > to) return problem(422, 'Período inválido', 'Use from ≤ to no formato AAAA-MM-DD.');
    return HttpResponse.json(salesReport(from, to));
  }),

  http.get(`${API}/admin/stock`, async () => {
    await latency();
    return HttpResponse.json(stockReport());
  }),

  http.get(`${API}/admin/purchases`, async () => {
    await latency();
    return HttpResponse.json(finance.purchases);
  }),

  http.post(`${API}/admin/purchases`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<FilamentPurchaseInput>;
    const e: Errors = {};
    req(e, 'date', ISO_DAY.test(b.date ?? ''), 'Informe a data.');
    // A cor é do catálogo real (GET /cores); o estoque continua mock até o módulo 11.
    req(e, 'colorId', (await coresDaApi(request.url)).some((f) => f.slug === b.colorId), 'Escolha uma cor cadastrada.');
    req(e, 'material', MATERIALS.includes(b.material ?? ''), 'Escolha PLA ou PETG.');
    req(e, 'spools', Number.isInteger(b.spools) && b.spools! > 0, 'Quantidade de rolos maior que zero.');
    req(e, 'kgPerSpool', (b.kgPerSpool ?? 0) > 0 && (b.kgPerSpool ?? 0) <= 5, 'Peso do rolo entre 0,1 e 5 kg.');
    req(e, 'totalCents', Number.isInteger(b.totalCents) && b.totalCents! > 0, 'Informe quanto custou.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const item: FilamentPurchase = { ...(b as FilamentPurchaseInput), id: `cmp_${Date.now().toString(36)}` };
    finance.purchases.unshift(item);
    finance.purchases.sort((x, y) => y.date.localeCompare(x.date));
    return HttpResponse.json(item, { status: 201 });
  }),

  http.delete(`${API}/admin/purchases/:id`, async ({ params }) => {
    await latency();
    const i = finance.purchases.findIndex((p) => p.id === String(params.id));
    if (i < 0) return problem(404, 'Compra não encontrada');
    finance.purchases.splice(i, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(`${API}/admin/stock-adjustments`, async () => {
    await latency();
    return HttpResponse.json(finance.adjustments);
  }),

  http.post(`${API}/admin/stock-adjustments`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<StockAdjustmentInput>;
    const e: Errors = {};
    req(e, 'date', ISO_DAY.test(b.date ?? ''), 'Informe a data.');
    // A cor é do catálogo real (GET /cores); o estoque continua mock até o módulo 11.
    req(e, 'colorId', (await coresDaApi(request.url)).some((f) => f.slug === b.colorId), 'Escolha uma cor cadastrada.');
    req(e, 'material', MATERIALS.includes(b.material ?? ''), 'Escolha PLA ou PETG.');
    req(e, 'remainingG', Number.isFinite(b.remainingG) && b.remainingG! >= 0, 'Informe quantos gramas sobraram.');
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    const item: StockAdjustment = { ...(b as StockAdjustmentInput), id: `aj_${Date.now().toString(36)}` };
    finance.adjustments.unshift(item);
    return HttpResponse.json(item, { status: 201 });
  }),

  http.get(`${API}/admin/settings/costs`, async () => {
    await latency();
    return HttpResponse.json(finance.settings);
  }),

  http.put(`${API}/admin/settings/costs`, async ({ request }) => {
    await latency();
    const b = (await request.json()) as Partial<CostSettings>;
    const e: Errors = {};
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof CostSettings)[])
      req(e, k, typeof b[k] === 'number' && Number.isFinite(b[k]) && (b[k] as number) >= 0, 'Use um número maior ou igual a zero.');
    if (!e.marginPct && (b.feesPct ?? 0) + (b.taxPct ?? 0) + (b.marginPct ?? 0) >= 100)
      e.marginPct = ['Taxas + impostos + margem precisam somar menos de 100%.'];
    if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
    finance.settings = { ...DEFAULT_SETTINGS, ...(b as CostSettings) };
    return HttpResponse.json(finance.settings);
  }),
];
