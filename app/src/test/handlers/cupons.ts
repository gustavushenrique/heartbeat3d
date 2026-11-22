// Handlers de teste do módulo 7.2 (cupons), no formato da API v1: o cadastro do admin e uma
// versão simples do cálculo, só para as telas reagirem. As regras de verdade (escopo, limites
// simultâneos, primeira compra por conta e CPF) são testadas na API, contra o banco
// (api/cmd/api/cupons_test.go).
import { http, HttpResponse } from 'msw';
import type { CarrinhoCalculado, CupomDoAdmin, EdicaoDeCupom } from '@/api/endpoints';
import { comCondicoesDeTeste } from './pagamento';

const V1 = '/api/v1';

let cupons: CupomDoAdmin[] = [];
let contador = 0;

export function resetCuponsDeTeste() {
  cupons = [];
  contador = 0;
}

/** Cadastra um cupom direto no simulador, como o admin faria. */
export function criarCupomDeTeste(edicao: Partial<EdicaoDeCupom> & { codigo: string }): CupomDoAdmin {
  const c = paraCupom(`019f0000-0000-7000-8000-${String(++contador).padStart(12, '0')}`, {
    descricao: 'Cupom de teste',
    tipo: 'PERCENTUAL',
    percentual: '10',
    aplicacao: 'CODIGO',
    escopo: 'PEDIDO',
    valido_de: '2026-01-01',
    ativo: true,
    ...edicao,
  } as EdicaoDeCupom);
  cupons.push(c);
  return c;
}

function paraCupom(id: string, e: EdicaoDeCupom, usos = { usos_reservados: 0, usos_confirmados: 0 }): CupomDoAdmin {
  return {
    id,
    codigo: e.codigo.trim().toUpperCase(),
    descricao: e.descricao,
    texto_destaque: e.texto_destaque || null,
    tipo: e.tipo,
    percentual: e.tipo === 'PERCENTUAL' ? Number((e.percentual ?? '0').replace(',', '.')).toFixed(2) : null,
    valor_centavos: e.tipo === 'VALOR_FIXO' ? (e.valor_centavos ?? null) : null,
    desconto_maximo_centavos: e.desconto_maximo_centavos || null,
    aplicacao: e.aplicacao,
    escopo: e.escopo,
    produto_ids: e.produto_ids ?? [],
    categorias: e.categorias ?? [],
    valor_minimo_centavos: e.valor_minimo_centavos || null,
    limite_usos_total: e.limite_usos_total || null,
    limite_usos_cliente: e.limite_usos_cliente || null,
    so_primeira_compra: !!e.so_primeira_compra,
    aceita_kit: !!e.aceita_kit,
    destacar_no_produto: !!e.destacar_no_produto,
    valido_de: e.valido_de,
    valido_ate: e.valido_ate || null,
    ativo: !!e.ativo,
    ...usos,
  };
}

/**
 * O cupom no cálculo do simulador: o digitado e o automático de primeira compra (para quem tem
 * CPF ou sessão), vence o maior. Escopo e limites ficam de fora: são da API.
 */
export function aplicarCupomDeTeste(c: CarrinhoCalculado, codigo: string | undefined, conhecido: boolean, freteMaisBarato?: number): CarrinhoCalculado {
  const subtotal = c.subtotal_centavos;
  const desconto = (cp: CupomDoAdmin) =>
    cp.tipo === 'PERCENTUAL' ? Math.floor((subtotal * Number(cp.percentual)) / 100) : cp.tipo === 'VALOR_FIXO' ? Math.min(cp.valor_centavos ?? 0, subtotal) : (freteMaisBarato ?? 0);
  const digitado = codigo ? cupons.find((cp) => cp.codigo === codigo.toUpperCase() && cp.ativo) : undefined;
  const automatico = cupons.find((cp) => cp.aplicacao === 'AUTOMATICA' && cp.ativo);
  let recusado: CarrinhoCalculado['cupom_recusado'] = null;
  if (codigo && !digitado) recusado = { codigo: codigo.toUpperCase(), erro: 'ERR_CUPOM_INVALIDO', mensagem: 'Cupom não encontrado. Confira o código' };
  if (digitado?.valor_minimo_centavos && subtotal < digitado.valor_minimo_centavos) {
    recusado = { codigo: digitado.codigo, erro: 'ERR_CUPOM_VALOR_MINIMO', mensagem: 'Faltam R$ para usar este cupom' };
  }
  const candidatos = [digitado && !recusado ? digitado : undefined, conhecido ? automatico : undefined].filter((x): x is CupomDoAdmin => !!x);
  const vencedor = candidatos.sort((a, b) => desconto(b) - desconto(a))[0];
  if (digitado && vencedor && vencedor !== digitado && !recusado) {
    recusado = { codigo: digitado.codigo, erro: 'ERR_CUPOM_SUPERADO', mensagem: 'Outro desconto é maior e foi aplicado no lugar' };
  }
  const itensDesconto = vencedor && vencedor.tipo !== 'FRETE_GRATIS' ? desconto(vencedor) : 0;
  return comCondicoesDeTeste({
    ...c,
    desconto_centavos: itensDesconto,
    total_estimado_centavos: c.subtotal_centavos - itensDesconto + c.embrulho_centavos,
    itens: c.itens.map((i, n) => ({ ...i, desconto_centavos: n === 0 ? itensDesconto : 0 })),
    cupom_aplicado: vencedor
      ? { codigo: vencedor.codigo, tipo: vencedor.tipo, automatico: vencedor.aplicacao === 'AUTOMATICA', desconto_centavos: desconto(vencedor), frete_gratis: vencedor.tipo === 'FRETE_GRATIS' }
      : null,
    cupom_recusado: recusado,
    primeira_compra_no_checkout: !conhecido && !!automatico,
  });
}

/** Os cupons em destaque de um produto (escopo do pedido todo, no simulador). */
export const destaquesDeTeste = () => cupons.filter((c) => c.destacar_no_produto && c.ativo).map((c) => ({ codigo: c.codigo, texto: c.texto_destaque ?? '' }));

const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, message: 'ok', data, error: null }, { status });
const falha = (status: number, error: string, message: string, campos?: Record<string, string>) =>
  HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });

export const cuponsDeTeste = [
  http.get(`${V1}/admin/cupons`, () => ok({ itens: [...cupons].reverse() })),
  http.post(`${V1}/admin/cupons`, async ({ request }) => {
    const e = (await request.json()) as EdicaoDeCupom;
    if (e.aplicacao === 'AUTOMATICA' && !e.so_primeira_compra) {
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { aplicacao: 'Cupom automático só existe para a primeira compra' });
    }
    if (cupons.some((c) => c.codigo === e.codigo.trim().toUpperCase())) {
      return falha(409, 'ERR_CODIGO_CUPOM_EM_USO', 'Outro cupom já usa este código', { codigo: 'Outro cupom já usa este código' });
    }
    const c = paraCupom(`019f0000-0000-7000-8000-${String(++contador).padStart(12, '0')}`, e);
    cupons.push(c);
    return ok(c, 201);
  }),
  http.put(`${V1}/admin/cupons/:id`, async ({ params, request }) => {
    const i = cupons.findIndex((c) => c.id === params.id);
    if (i < 0) return falha(404, 'ERR_CUPOM_NAO_ENCONTRADO', 'Cupom não encontrado');
    const atual = cupons[i]!;
    cupons[i] = paraCupom(atual.id, (await request.json()) as EdicaoDeCupom, { usos_reservados: atual.usos_reservados, usos_confirmados: atual.usos_confirmados });
    return ok(cupons[i]);
  }),
  http.post(`${V1}/admin/cupons/:id/desativar`, ({ params }) => {
    const c = cupons.find((x) => x.id === params.id);
    if (!c) return falha(404, 'ERR_CUPOM_NAO_ENCONTRADO', 'Cupom não encontrado');
    c.ativo = false;
    return ok(c);
  }),
  http.delete(`${V1}/admin/cupons/:id`, ({ params }) => {
    const c = cupons.find((x) => x.id === params.id);
    if (!c) return falha(404, 'ERR_CUPOM_NAO_ENCONTRADO', 'Cupom não encontrado');
    if (c.usos_reservados + c.usos_confirmados > 0) return falha(409, 'ERR_CUPOM_COM_USO', 'Este cupom já foi usado');
    cupons = cupons.filter((x) => x !== c);
    return ok(null);
  }),
  http.get(`${V1}/admin/cupons/:id/usos`, () => ok({ itens: [], total: 0, pagina: 1, por_pagina: 20 })),
];
