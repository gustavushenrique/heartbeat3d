// Mock do módulo 7 (pedidos): criação e consulta de pedido, e "meus pedidos".
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { accountFromRequest, ensureAccountFromOrder } from '../accounts';
import { findKit } from '../extras';
import { adminRows, BUILDER_TITLE, registry, buildTimeline, priceBuild, findProductById, getOrderDetail, nextOrderNumber, saveOrder, shippingOptions } from '../db';
import { API, latency, problem, onlyDigits, validCep, unauthorized } from './comum';
import type { CustomerOrderSummary, CreateOrderRequest, OrderDetail, OrderItem, OrderStatus } from '@/api/types';

// TODO(decisão): valor do embrulho de presente.
export const GIFT_WRAP_CENTS = 500;

export const pedidosHandlers = [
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
];
