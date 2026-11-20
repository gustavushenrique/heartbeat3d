// Mock do módulo 7 (pedidos): criação e consulta de pedido, e "meus pedidos".
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { accountFromRequest, ensureAccountFromOrder } from '../accounts';
import type { Kit, Produto } from '@/api/endpoints';
import { cotacaoDaApi, kitsDaApi, opcoesDaPlacaDaApi, produtoDaApiPorId } from '../catalogoDaApi';
import { adminRows, BUILDER_TITLE, buildTimeline, priceBuild, getOrderDetail, nextOrderNumber, saveOrder } from '../db';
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
    // O frete é o que a API cotou (módulo 6, RN-160): o mock lê a cotação pelo id e acha a opção
    // escolhida. TODO(decisão): conferir os itens pela assinatura da cotação entra no módulo 7, com
    // o pedido de verdade.
    const { cotacao, erro } = body?.quoteId ? await cotacaoDaApi(body.quoteId, request.url) : { erro: undefined };
    if (erro === 'ERR_COTACAO_EXPIRADA') return problem(422, 'Cotação vencida', 'A cotação de frete venceu. Calcule o frete de novo.', { shippingOptionId: ['A cotação de frete venceu. Calcule o frete de novo.'] });
    const opcao = cotacao?.opcoes.find((o) => o.id === body?.shippingOptionId);
    const ship = opcao && { id: opcao.id, label: opcao.transportadora ? `${opcao.nome} · ${opcao.transportadora}` : opcao.nome, priceCents: opcao.valor_centavos };
    if (!ship) errors.shippingOptionId = ['Escolha uma opção de frete.'];
    if (ship && opcao?.servico !== 'RETIRADA' && (!body.address || !validCep(body.address.cep))) errors['address.cep'] = ['CEP inválido.'];
    if (!body?.items?.length) errors.items = ['O carrinho está vazio.'];
    if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos destacados.', errors);

    // O catálogo vem da API (módulo 3): o mock confere e calcula sobre os dados reais.
    const origem = request.url;
    const [kits, placa] = await Promise.all([kitsDaApi(origem), body.items.some((it) => it.build) ? opcoesDaPlacaDaApi(origem) : undefined]);
    const produtos = new Map<string, Produto | undefined>();
    for (const it of body.items) {
      if (!it.kitId && !it.build && !produtos.has(it.productId)) produtos.set(it.productId, await produtoDaApiPorId(it.productId, origem));
    }

    body.items.forEach((it, i) => {
      if (it.kitId) {
        if (!kits.some((k) => k.id === it.kitId)) errors[`items[${i}].kitId`] = ['Kit não encontrado.'];
        return;
      }
      if (it.build) {
        const r = placa ? priceBuild(placa, it.build) : { errors: ['Montador indisponível.'] };
        if ('errors' in r) errors[`items[${i}].build`] = r.errors;
        return;
      }
      const prod = produtos.get(it.productId);
      if (!prod) {
        errors[`items[${i}].productId`] = ['Produto não encontrado.'];
        return;
      }
      // RN-032: em breve não vende.
      if (prod.disponibilidade === 'EM_BREVE') {
        errors[`items[${i}].productId`] = [`${prod.titulo} ainda não está à venda.`];
        return;
      }
      if (!it.paletteId) errors[`items[${i}].paletteId`] = ['Escolha uma paleta.'];
      if (!prod.opcoes.some((o) => o.id === it.optionId)) errors[`items[${i}].optionId`] = ['Escolha uma das opções.'];
      if (!prod.materiais.some((m) => m.slug === it.materialId)) errors[`items[${i}].materialId`] = ['Material indisponível neste produto.'];
    });
    if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os itens do carrinho.', errors);

    // O servidor recalcula o preço; o valor enviado pelo front nunca vale.
    const items: OrderItem[] = body.items.map((it) => {
      if (it.kitId) {
        const k = kits.find((x) => x.id === it.kitId) as Kit;
        return { ...it, title: k.titulo, unitPriceCents: k.preco_centavos, previewLines: k.itens[0]?.linhas_previa ?? [] };
      }
      if (it.build) {
        const r = priceBuild(placa!, it.build) as { unitPriceCents: number; lines: string[] };
        return { ...it, title: BUILDER_TITLE, unitPriceCents: r.unitPriceCents, previewLines: r.lines };
      }
      const p = produtos.get(it.productId)!;
      const opcao = p.opcoes.find((o) => o.id === it.optionId)!;
      const material = p.materiais.find((m) => m.slug === it.materialId)!;
      return { ...it, title: p.titulo, unitPriceCents: opcao.preco_centavos + material.acrescimo_centavos, previewLines: p.linhas_previa };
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
            finish: { id: first.build.textureId, name: placa?.montador.acabamentos.find((t) => t.slug === first.build!.textureId)?.nome ?? first.build.textureId },
          }
        : (() => {
            const f = first && produtos.get(first.productId)?.acabamento;
            return f ? { finish: { id: f.slug, name: f.nome } } : {};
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
