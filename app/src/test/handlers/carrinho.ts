// Handlers de teste do módulo 6 (carrinho e frete), no formato da API v1. As contas são as da
// API, de forma simples, só para as telas reagirem: as de verdade são testadas na API, contra o
// banco (api/cmd/api/carrinho_test.go). O Melhor Envio aqui é fixo: PAC e SEDEX para qualquer
// CEP válido, e CEP 00000000 sem entrega.
import { http, HttpResponse } from 'msw';
import type { CarrinhoCalculado, CotacaoDeFrete, ItemCalculado, ItemDoCarrinho } from '@/api/endpoints';
import { kitsDeTeste, opcoesDaPlacaDeTeste, produtoDaOpcaoDeTeste } from './catalogo';
import { aplicarCupomDeTeste } from './cupons';
import { contaDoToken } from './acesso';
import { comCondicoesDeTeste } from './pagamento';

const V1 = '/api/v1';
/** RN-074 (PN-050): o mesmo valor provisório da API. */
const EMBRULHO = 500;
/** RN-159. */
const FRETE_GRATIS = 30000;
/** RN-072. */
const VALIDADE_MS = 30 * 60_000;

let cotacoes = new Map<string, { cotacao: CotacaoDeFrete; criadaEm: number }>();
let contador = 0;
let agora = () => Date.now();

export function resetCarrinhoDeTeste() {
  cotacoes = new Map();
  contador = 0;
  agora = () => Date.now();
}

/** Adianta o relógio das cotações, para o teste ver a vencida (RN-072). */
/** A cotação guardada e se ela já venceu (RN-072), para o simulador de pedidos. */
export function cotacaoDeTeste(id: string): { cotacao: CotacaoDeFrete; vencida: boolean } | undefined {
  const guardada = cotacoes.get(id);
  return guardada && { cotacao: guardada.cotacao, vencida: agora() >= Date.parse(guardada.cotacao.expira_em) };
}

export const adiantarCotacoes = (ms: number) => {
  const antes = agora;
  agora = () => antes() + ms;
};

function indisponivel(i: number, item: ItemDoCarrinho, codigo: string, mensagem: string, campo?: string): ItemCalculado {
  return {
    indice: i,
    desconto_centavos: 0,
    tipo: item.tipo,
    titulo: '',
    descricao: '',
    quantidade: item.quantidade,
    preco_unitario_centavos: 0,
    total_centavos: 0,
    dias_producao: 0,
    disponivel: false,
    problema: { codigo: codigo as 'ERR_ITEM_INDISPONIVEL', mensagem, ...(campo ? { campos: { [campo]: mensagem } } : {}) },
  };
}

function linha(i: number, item: ItemDoCarrinho, titulo: string, preco: number, dias: number, descricao = ''): ItemCalculado {
  return {
    indice: i,
    desconto_centavos: 0,
    tipo: item.tipo,
    titulo,
    descricao,
    quantidade: item.quantidade,
    preco_unitario_centavos: preco,
    total_centavos: preco * item.quantidade,
    dias_producao: dias,
    disponivel: true,
    problema: null,
  };
}

function calcularItem(item: ItemDoCarrinho, i: number): ItemCalculado {
  if (item.tipo === 'KIT') {
    const k = kitsDeTeste().find((x) => x.id === item.kit_id);
    if (!k) return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', 'Este kit não está mais à venda');
    if (!k.paletas.includes(item.paleta ?? '')) return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', 'Esta paleta não está disponível neste kit', 'paleta');
    return linha(i, item, k.titulo, k.preco_centavos, k.dias_producao);
  }
  if (item.tipo === 'PLACA_MONTADA') {
    const { montador: m } = opcoesDaPlacaDeTeste();
    const p = item.placa!;
    const acrescimo = (lista: { slug: string; acrescimo_centavos: number }[], slug: string) => lista.find((x) => x.slug === slug)?.acrescimo_centavos;
    const partes = [acrescimo(m.formatos, p.formato), acrescimo(m.acabamentos, p.acabamento), acrescimo(m.materiais, p.material)];
    if (partes.some((x) => x === undefined)) return indisponivel(i, item, 'ERR_PLACA_INVALIDA', 'Esta escolha não está disponível', 'placa');
    if (p.cor_texto === p.cor_base) return indisponivel(i, item, 'ERR_PLACA_INVALIDA', 'O texto some: escolha uma cor diferente da base', 'placa.cor_texto');
    const nome = (lista: { slug: string; nome: string }[], slug: string) => lista.find((x) => x.slug === slug)?.nome ?? slug;
    const descricao = [nome(m.formatos, p.formato), nome(m.acabamentos, p.acabamento), nome(m.materiais, p.material)].join(' · ');
    return linha(i, item, 'Placa montada', m.preco_base_centavos + partes.reduce<number>((s, x) => s + (x ?? 0), 0), m.dias_producao, descricao);
  }
  const produto = produtoDaOpcaoDeTeste(item.produto_opcao_id ?? '');
  if (!produto) return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', 'Este produto não está mais à venda');
  if (produto.disponibilidade !== 'DISPONIVEL') return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', `${produto.titulo} ainda não está à venda`);
  const opcao = produto.opcoes.find((o) => o.id === item.produto_opcao_id)!;
  const material = produto.materiais.find((m) => m.slug === item.material);
  if (!material) return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', 'Este material não está disponível', 'material');
  const paleta = produto.paletas_oferecidas.find((x) => x.slug === item.paleta);
  if (!paleta?.materiais.includes(material.slug)) return indisponivel(i, item, 'ERR_ITEM_INDISPONIVEL', 'Esta paleta não está disponível', 'paleta');
  return linha(i, item, produto.titulo, opcao.preco_centavos + material.acrescimo_centavos, produto.dias_producao);
}

/** O mesmo cálculo da rota, para o simulador de pedidos cobrar o que o carrinho mostrou. */
export function calcularDeTeste(itens: ItemDoCarrinho[], embrulho: boolean): CarrinhoCalculado {
  const calculados = itens.map(calcularItem);
  const vendaveis = calculados.filter((x) => x.disponivel);
  const subtotal = vendaveis.reduce((s, x) => s + x.total_centavos, 0);
  const embrulhoCentavos = embrulho ? EMBRULHO : 0;
  return {
    itens: calculados,
    subtotal_centavos: subtotal,
    desconto_centavos: 0,
    cupom_aplicado: null,
    cupom_recusado: null,
    primeira_compra_no_checkout: false,
    embrulho_centavos: embrulhoCentavos,
    embrulho_preco_centavos: EMBRULHO,
    total_estimado_centavos: subtotal + embrulhoCentavos,
    dias_producao: Math.max(0, ...vendaveis.map((x) => x.dias_producao)),
    avisos: [],
    pagamento: comCondicoesDeTeste({ itens: calculados, total_estimado_centavos: subtotal + embrulhoCentavos } as CarrinhoCalculado).pagamento,
  };
}

const ok = (data: unknown) => HttpResponse.json({ success: true, message: 'ok', data, error: null });
const falha = (status: number, error: string, message: string, campos?: Record<string, string>) =>
  HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });

export const carrinhoDeTeste = [
  http.post(`${V1}/carrinho/calcular`, async ({ request }) => {
    const corpo = (await request.json()) as { itens?: ItemDoCarrinho[]; embrulho?: boolean; cupom?: string; cpf?: string; cotacao_id?: string };
    if (!corpo.itens?.length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { itens: 'Campo obrigatório' });
    // RN-064: a primeira compra aparece para quem está logado ou já informou o CPF.
    const conhecido = !!corpo.cpf || !!contaDoToken(request);
    const cotacao = corpo.cotacao_id ? cotacoes.get(corpo.cotacao_id)?.cotacao : undefined;
    const frete = cotacao?.opcoes.find((o) => o.servico === 'ENTREGA')?.valor_original_centavos;
    return ok(aplicarCupomDeTeste(calcularDeTeste(corpo.itens, !!corpo.embrulho), corpo.cupom, conhecido, frete));
  }),

  http.post(`${V1}/frete/cotacao`, async ({ request }) => {
    const corpo = (await request.json()) as { cep?: string; itens?: ItemDoCarrinho[] };
    const cep = (corpo.cep ?? '').replace(/\D/g, '');
    if (cep.length !== 8 || cep === '00000000') {
      return falha(422, 'ERR_CEP_INVALIDO', 'Não encontramos entrega para este CEP. Confira os números', { cep: 'Não encontramos entrega para este CEP. Confira os números' });
    }
    const carrinho = calcularDeTeste(corpo.itens ?? [], false);
    if (!carrinho.itens.some((x) => x.disponivel)) return falha(422, 'ERR_ITEM_INDISPONIVEL', 'Nenhum item do carrinho está disponível para envio agora');
    const gratis = carrinho.subtotal_centavos >= FRETE_GRATIS;
    const id = `019c0000-0000-7000-8000-${String(++contador).padStart(12, '0')}`;
    const cotacao: CotacaoDeFrete = {
      cotacao_id: id,
      cep,
      expira_em: new Date(agora() + VALIDADE_MS).toISOString(),
      subtotal_centavos: carrinho.subtotal_centavos,
      frete_gratis_a_partir_de_centavos: FRETE_GRATIS,
      opcoes: [
        { id: 'me-1', servico: 'ENTREGA', transportadora: 'Correios', nome: 'PAC', prazo_dias: 8, valor_centavos: gratis ? 0 : 2290, valor_original_centavos: 2290, gratis },
        { id: 'me-2', servico: 'ENTREGA', transportadora: 'Correios', nome: 'SEDEX', prazo_dias: 3, valor_centavos: 3890, valor_original_centavos: 3890, gratis: false },
        { id: 'retirada', servico: 'RETIRADA', transportadora: '', nome: 'Retirar em Uberlândia/MG', prazo_dias: null, valor_centavos: 0, valor_original_centavos: 0, gratis: false },
      ],
    };
    cotacoes.set(id, { cotacao, criadaEm: agora() });
    return ok(cotacao);
  }),

  http.get(`${V1}/frete/cotacao/:id`, ({ params }) => {
    const guardada = cotacoes.get(String(params.id));
    if (!guardada) return falha(404, 'ERR_COTACAO_NAO_ENCONTRADA', 'Cotação de frete não encontrada. Calcule o frete de novo');
    if (agora() >= Date.parse(guardada.cotacao.expira_em)) return falha(422, 'ERR_COTACAO_EXPIRADA', 'A cotação de frete venceu. Calcule o frete de novo');
    return ok(guardada.cotacao);
  }),
];
