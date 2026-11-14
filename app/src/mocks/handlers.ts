import { delay, http, HttpResponse } from 'msw';
import { daysAgo, DEFAULT_SETTINGS, finance, salesReport, stockReport, ymd } from './finance';
import {
  accountFromRequest,
  checkCode,
  CODE_TTL_SECONDS,
  endSession,
  ensureAccountFromOrder,
  findByEmail,
  issueCode,
  newId,
  nextTicketNumber,
  persistAccounts,
  publicCustomer,
  register as registerAccount,
  setPassword,
  startSession,
  store,
  TICKET_CATEGORIES,
} from './accounts';
import { isValidPhone } from '@/lib/validators';
import { changelog, extras, findKit, listKits, publicQueue, waitlistSummary } from './extras';
import type {
  CategoryId,
  NewsletterRequest,
  NewsletterResponse,
  Quote,
  QuoteRequest,
  WaitlistResponse,
  CodeSent,
  CodeVerified,
  CustomerOrderSummary,
  CustomerUpdate,
  NewTicketRequest,
  RegisterRequest,
  Ticket,
  TicketCategory,
  TicketReplyRequest,
  TicketStatus,
  CostSettings,
  FilamentPurchase,
  FilamentPurchaseInput,
  StockAdjustment,
  StockAdjustmentInput,
  FilamentColorInput,
  PlateShapeInput,
  PlateTextureInput,
  CreateOrderRequest,
  OrderDetail,
  OrderItem,
  OrderStatus,
  ProblemDetails,
  ProductionBatch,
  ShippingQuoteRequest,
} from '@/api/types';
import {
  adminRows,
  BUILDER_TITLE,
  allShapes,
  getBuilderOptions,
  listPalettes,
  listProfessions,
  palettesUsing,
  productSummaries,
  registry,
  slugify,
  withAspect,
  buildTimeline,
  priceBuild,
  findProductById,
  findProductDetail,
  getOrderDetail,
  nextOrderNumber,
  saveOrder,
  setOrderStatus,
  shippingOptions,
} from './db';

const API = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;

/** Latência de 300 a 600 ms (zerada nos testes). */
const latency = () => (import.meta.env.MODE === 'test' ? Promise.resolve() : delay(300 + Math.random() * 300));

function problem(status: number, title: string, detail?: string, errors?: Record<string, string[]>) {
  const body: ProblemDetails = { type: `https://httpstatuses.io/${status}`, title, status, detail, ...(errors ? { errors } : {}) };
  return HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } });
}

const onlyDigits = (s: string) => s.replace(/\D/g, '');
const validCep = (cep: string) => /^\d{8}$/.test(onlyDigits(cep)) && onlyDigits(cep) !== '00000000';

const STATUSES: OrderStatus[] = ['aguardando_pagamento', 'pago', 'fila', 'imprimindo', 'enviado', 'entregue', 'atrasado', 'cancelado'];

export const handlers = [
  http.get(`${API}/palettes`, async () => {
    await latency();
    return HttpResponse.json(listPalettes());
  }),

  http.get(`${API}/filaments`, async () => {
    await latency();
    return HttpResponse.json(registry.filaments);
  }),

  ...adminRegistryHandlers(),
  ...financeHandlers(),
  ...accountHandlers(),
  ...personalityHandlers(),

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

  http.post(`${API}/shipping/quote`, async ({ request }) => {
    await latency();
    const body = (await request.json()) as ShippingQuoteRequest;
    if (!body?.cep || !validCep(body.cep)) {
      return problem(422, 'CEP inválido', 'Confira o CEP: são 8 números.', { cep: ['CEP inválido.'] });
    }
    return HttpResponse.json(shippingOptions);
  }),

  http.post(`${API}/orders`, async ({ request }) => {
    await latency();
    const body = (await request.json()) as CreateOrderRequest;
    const errors: Record<string, string[]> = {};
    if (!body?.customer?.name?.trim()) errors['customer.name'] = ['Informe o nome.'];
    if (!/^\S+@\S+\.\S+$/.test(body?.customer?.email ?? '')) errors['customer.email'] = ['E-mail inválido.'];
    if (onlyDigits(body?.customer?.cpf ?? '').length !== 11) errors['customer.cpf'] = ['CPF inválido.'];
    const ship = shippingOptions.find((s) => s.id === body?.shippingOptionId);
    if (!ship) errors.shippingOptionId = ['Escolha uma opção de frete.'];
    if (ship && ship.id !== 'retirada' && (!body.address || !validCep(body.address.cep))) errors['address.cep'] = ['CEP inválido.'];
    if (!body?.items?.length) errors.items = ['O carrinho está vazio.'];
    if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos destacados.', errors);

    body.items.forEach((it, i) => {
      if (it.kitId) {
        if (!findKit(it.kitId)) errors[`items[${i}].kitId`] = ['Kit não encontrado.'];
        return;
      }
      const prod = findProductById(it.productId) as { availability?: string; title?: string } | undefined;
      if (prod?.availability === 'em_breve') {
        errors[`items[${i}].productId`] = [`${prod.title} ainda não está à venda.`];
        return;
      }
      if (it.build) {
        const r = priceBuild(it.build);
        if ('errors' in r) errors[`items[${i}].build`] = r.errors;
      } else if (!it.paletteId) errors[`items[${i}].paletteId`] = ['Escolha uma paleta.'];
      else {
        const p = findProductById(it.productId);
        if (p?.tiers?.length && !p.tiers.some((t) => t.id === it.tierId)) errors[`items[${i}].tierId`] = ['Escolha uma das 3 opções.'];
      }
    });
    if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os itens do carrinho.', errors);

    // O servidor recalcula o preço; o valor enviado pelo front nunca vale.
    const items: OrderItem[] = body.items.map((it) => {
      if (it.kitId) {
        const k = findKit(it.kitId)!;
        return { ...it, title: k.title, unitPriceCents: k.priceCents, previewLines: k.items[0]?.previewLines ?? [] };
      }
      if (it.build) {
        const r = priceBuild(it.build) as { unitPriceCents: number; lines: string[] };
        return { ...it, title: BUILDER_TITLE, unitPriceCents: r.unitPriceCents, previewLines: r.lines };
      }
      const p = findProductById(it.productId);
      const size = p?.sizes?.find((s) => s.id === it.sizeId);
      const mat = p?.materials?.find((m) => m.id === it.materialId);
      const tier = p?.tiers?.find((t) => t.id === it.tierId);
      const unit = (p?.basePriceCents ?? 0) + (size?.priceDeltaCents ?? 0) + (mat?.priceDeltaCents ?? 0) + (tier?.priceDeltaCents ?? 0);
      return { ...it, title: p?.title ?? it.productId, unitPriceCents: unit, previewLines: p?.previewLines ?? [] };
    });
    const subtotal = items.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);
    const gift = body.gift ? { wrap: !!body.gift.wrap, ...(body.gift.message?.trim() ? { message: body.gift.message.trim().slice(0, 200) } : {}) } : undefined;
    const giftWrapCents = gift?.wrap ? GIFT_WRAP_CENTS : 0;
    const number = nextOrderNumber();
    const createdAt = new Date().toISOString();
    // TODO(decisão): status inicial por forma de pagamento. No mock, todo pedido nasce aguardando pagamento.
    const status: OrderStatus = 'aguardando_pagamento';
    // TODO(decisão): desconto do Pix ([X]%). No mock, sem desconto.
    const order: OrderDetail = {
      id: `ord_${number}`,
      number,
      status,
      createdAt,
      customer: { name: body.customer.name, email: body.customer.email },
      items,
      subtotalCents: subtotal,
      shippingCents: ship!.priceCents,
      discountCents: 0,
      totalCents: subtotal + ship!.priceCents + giftWrapCents,
      ...(gift ? { gift, giftWrapCents } : {}),
      paymentMethod: body.paymentMethod,
      shippingLabel: ship!.label,
      timeline: buildTimeline(status, createdAt),
      ...(body.paymentMethod === 'pix'
        ? { pix: { qrCode: 'data:mock', copyPaste: '00020126PIXFICTICIO5204000053039865802BR', expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() } }
        : {}),
    };
    const first = items[0];
    // Compra sem cadastro: o pedido cria (ou completa) a conta pelo e-mail, sem senha.
    ensureAccountFromOrder(body);
    saveOrder(order, {
      id: order.id,
      number,
      customerName: body.customer.name,
      productTitle: first?.title ?? '',
      ...(first?.paletteId ? { paletteId: first.paletteId } : {}),
      // frase própria do montador aparece na coluna "Texto" do admin, para conferir antes de imprimir
      ...(first?.build?.phraseId === 'custom' && first.build.customLines?.length ? { customText: first.build.customLines.filter(Boolean).join(' / ') } : {}),
      ...(first?.build
        ? {
            colors: { base: first.build.baseColor, text: first.build.textColor, accent: first.build.accentColor },
            finish: { id: first.build.textureId, name: registry.finishes.find((t) => t.id === first.build!.textureId)?.name ?? first.build.textureId },
          }
        : (() => {
            const f = first && findProductById(first.productId)?.finish;
            return f ? { finish: f } : {};
          })()),
      ...(first?.customText ? { customText: first.customText } : {}),
      status,
      dueDate: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      ...(gift ? { gift: true } : {}),
    });
    return HttpResponse.json(order, { status: 201 });
  }),

  http.get(`${API}/orders/:id`, async ({ params }) => {
    await latency();
    const o = getOrderDetail(String(params.id));
    return o ? HttpResponse.json(o) : problem(404, 'Pedido não encontrado');
  }),

  // Admin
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

  http.get(`${API}/admin/production/batches`, async () => {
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
    const order = listPalettes().map((p) => p.id as string);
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
];

// ---------- Admin: cadastro de cores, formatos e acabamentos (v0.4) ----------

const HEX = /^#[0-9a-f]{6}$/i;
const MATERIALS = ['pla', 'petg'];

type Errors = Record<string, string[]>;
const req = (e: Errors, field: string, ok: boolean, msg: string) => {
  if (!ok) e[field] = [msg];
};

function validateFilament(b: Partial<FilamentColorInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome da cor.');
  req(e, 'hex', HEX.test(b.hex ?? ''), 'Use o formato #rrggbb.');
  req(e, 'materials', Array.isArray(b.materials) && b.materials.length > 0 && b.materials.every((m) => MATERIALS.includes(m)), 'Marque PLA, PETG ou os dois.');
  return e;
}

function validateShape(b: Partial<PlateShapeInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome do formato.');
  req(e, 'widthCm', (b.widthCm ?? 0) > 0 && (b.widthCm ?? 0) <= 30, 'Largura entre 1 e 30 cm.');
  req(e, 'heightCm', (b.heightCm ?? 0) > 0 && (b.heightCm ?? 0) <= 30, 'Altura entre 1 e 30 cm.');
  req(e, 'maxLines', Number.isInteger(b.maxLines) && b.maxLines! >= 1 && b.maxLines! <= 6, 'De 1 a 6 linhas.');
  req(e, 'maxCharsPerLine', Number.isInteger(b.maxCharsPerLine) && b.maxCharsPerLine! >= 4 && b.maxCharsPerLine! <= 40, 'De 4 a 40 caracteres.');
  req(e, 'priceDeltaCents', Number.isInteger(b.priceDeltaCents), 'Valor inválido.');
  return e;
}

function validateFinish(b: Partial<PlateTextureInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome do acabamento.');
  req(e, 'hint', !!b.hint?.trim(), 'Escreva uma descrição curta.');
  req(e, 'priceDeltaCents', Number.isInteger(b.priceDeltaCents), 'Valor inválido.');
  return e;
}

function adminRegistryHandlers() {
  type Kind = 'filaments' | 'shapes' | 'finishes';
  const label: Record<Kind, string> = { filaments: 'Cor', shapes: 'Formato', finishes: 'Acabamento' };
  const validate = { filaments: validateFilament, shapes: validateShape, finishes: validateFinish } as Record<Kind, (b: never) => Errors>;
  const list = (k: Kind) => registry[k] as { id: string; name: string }[];
  const out = (k: Kind) => (k === 'shapes' ? allShapes() : registry[k]);
  const inUse = (k: Kind, id: string): string | null => {
    if (k === 'filaments') {
      const ps = palettesUsing(id);
      return ps.length ? `Usada nas paletas ${ps.join(', ')}. Marque como indisponível em vez de excluir.` : null;
    }
    if (k === 'finishes') {
      const prods = productSummaries.filter((p) => p.finish?.id === id).map((p) => p.title);
      return prods.length ? `Usado em ${prods.length} produto(s), ex.: ${prods.slice(0, 3).join(', ')}. Marque como indisponível em vez de excluir.` : null;
    }
    return null;
  };

  return (['filaments', 'shapes', 'finishes'] as Kind[]).flatMap((k) => [
    http.get(`${API}/admin/${k}`, async () => {
      await latency();
      return HttpResponse.json(out(k));
    }),

    http.post(`${API}/admin/${k}`, async ({ request }) => {
      await latency();
      const body = (await request.json()) as Record<string, unknown>;
      const errors = validate[k](body as never);
      const id = slugify(String(body.name ?? ''));
      if (!errors.name && list(k).some((x) => x.id === id)) errors.name = [`Já existe ${label[k].toLowerCase()} com esse nome.`];
      if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos.', errors);
      const item = { ...body, id, name: String(body.name).trim(), ...(k === 'filaments' ? { hex: String(body.hex).toLowerCase() } : {}) };
      (registry[k] as unknown[]).push(item);
      return HttpResponse.json(k === 'shapes' ? withAspect(item as never) : item, { status: 201 });
    }),

    http.patch(`${API}/admin/${k}/:id`, async ({ params, request }) => {
      await latency();
      const idx = list(k).findIndex((x) => x.id === String(params.id));
      if (idx < 0) return problem(404, `${label[k]} não encontrado(a)`);
      const merged = { ...list(k)[idx], ...((await request.json()) as object), id: String(params.id) } as Record<string, unknown>;
      delete merged.aspectRatio;
      const errors = validate[k](merged as never);
      if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos.', errors);
      if (k === 'filaments') merged.hex = String(merged.hex).toLowerCase();
      (registry[k] as unknown[])[idx] = merged;
      return HttpResponse.json(k === 'shapes' ? withAspect(merged as never) : merged);
    }),

    http.delete(`${API}/admin/${k}/:id`, async ({ params }) => {
      await latency();
      const idx = list(k).findIndex((x) => x.id === String(params.id));
      if (idx < 0) return problem(404, `${label[k]} não encontrado(a)`);
      const reason = inUse(k, String(params.id));
      if (reason) return problem(409, 'Em uso', reason);
      (registry[k] as unknown[]).splice(idx, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  ]);
}

// ---------- Admin: financeiro (v0.5) — estimativas para o dia a dia ----------
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function financeHandlers() {
  return [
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
      req(e, 'colorId', registry.filaments.some((f) => f.id === b.colorId), 'Escolha uma cor cadastrada.');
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
      req(e, 'colorId', registry.filaments.some((f) => f.id === b.colorId), 'Escolha uma cor cadastrada.');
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
}

// ---------- v0.6 · Minha conta e suporte ----------
const EMAIL = /^\S+@\S+\.\S+$/;
const MAX_ATTACHMENTS = 5;

function accountHandlers() {
  const unauthorized = () => problem(401, 'Sessão expirada', 'Entre de novo para continuar.');

  return [
    // --- Autenticação ---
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

    // --- Conta ---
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

    http.put(`${API}/me/password`, async ({ request }) => {
      await latency();
      const a = accountFromRequest(request);
      if (!a) return unauthorized();
      const { password = '' } = (await request.json()) as { password?: string };
      if (password.length < 8) return problem(422, 'Senha fraca', undefined, { password: ['A senha precisa ter pelo menos 8 caracteres.'] });
      setPassword(a, password);
      return HttpResponse.json(publicCustomer(a));
    }),

    http.get(`${API}/me/orders`, async ({ request }) => {
      await latency();
      const a = accountFromRequest(request);
      if (!a) return unauthorized();
      const list: CustomerOrderSummary[] = adminRows
        .map((r) => getOrderDetail(r.id))
        .filter((o): o is NonNullable<typeof o> => !!o && o.customer.email.toLowerCase() === a.email)
        .map((o) => ({ id: o.id, number: o.number, createdAt: o.createdAt, status: o.status, totalCents: o.totalCents, items: o.items.map((i) => ({ title: i.title, quantity: i.quantity })) }))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt) || y.number.localeCompare(x.number));
      return HttpResponse.json(list);
    }),

    // --- Suporte (cliente) ---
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
      const order = b.orderId ? getOrderDetail(b.orderId) : undefined;
      if (b.orderId) req(e, 'orderId', !!order && order.customer.email.toLowerCase() === a.email, 'Pedido não encontrado na sua conta.');
      if (Object.keys(e).length) return problem(422, 'Dados inválidos', 'Confira os campos.', e);
      const now = new Date().toISOString();
      const t: Ticket = {
        id: newId('tkt'),
        number: nextTicketNumber(),
        createdAt: now,
        updatedAt: now,
        category: b.category!,
        status: 'aberto',
        ...(order ? { orderId: order.id, orderNumber: order.number } : {}),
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

    // --- Suporte (admin) ---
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
}

// ---------- v0.9 · Personalidade: fila pública, kits, changelog, newsletter, lista de espera, orçamentos ----------
// TODO(decisão): valor do embrulho de presente e cupom de boas-vindas reais.
export const GIFT_WRAP_CENTS = 500;
const NEWSLETTER_COUPON = 'CHANGELOG10';
const QUOTE_KINDS = ['sala_reuniao', 'brinde_time', 'porta_escritorio', 'evento', 'outro'];
const QUOTE_STATUSES = ['novo', 'em_contato', 'proposta_enviada', 'fechado', 'perdido'];

function personalityHandlers() {
  return [
    http.get(`${API}/queue/public`, async () => {
      await latency();
      return HttpResponse.json(publicQueue());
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
      const p = findProductDetail(String(params.slug));
      if (!p) return problem(404, 'Produto não encontrado');
      if ((p as { availability?: string }).availability !== 'em_breve') return problem(422, 'Produto já disponível', 'Este produto já pode ser comprado.');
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
}
