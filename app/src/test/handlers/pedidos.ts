// Handlers de teste do módulo 7.1 (pedido), no formato da API v1. As regras são as da API, de
// forma simples, só para as telas reagirem: as de verdade são testadas na API, contra o banco
// (api/cmd/api/pedidos_test.go), inclusive os cliques simultâneos.
import { http, HttpResponse } from 'msw';
import type {
  Cobranca,
  Estorno,
  ItemDoCarrinho,
  ItemDoPedido,
  ListaDePedidosDoAdmin,
  NovoPedido,
  PagamentoDoPedido,
  Pedido,
  PedidoCriado,
  PedidoDoAdmin,
  ResumoDosPagamentos,
  StatusDoPedido,
} from '@/api/endpoints';
import { contaDoToken } from './acesso';
import { calcularDeTeste, cotacaoDeTeste } from './carrinho';
import { aplicarCupomDeTeste } from './cupons';
import { descontoPixDeTeste, parcelasDeTeste } from './pagamento';

const V1 = '/api/v1';
const CORRIGIVEIS: StatusDoPedido[] = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'NA_FILA'];

interface Guardado {
  pedido: Pedido;
  token: string;
  dono: string;
  chave: string;
  corpo: string;
  cotacaoId: string;
  /** As cobranças do pedido, da primeira à última (módulo 8). */
  pagamentos: PagamentoDoPedido[];
  /** Os estornos do admin (módulo 9.1). */
  estornos?: Estorno[];
}

/** RN-077: as mudanças que o admin faz à mão em cada status (as do envio entram na 9.2). */
const ACOES: Partial<Record<StatusDoPedido, StatusDoPedido[]>> = {
  PAGO: ['CANCELADO'],
  NA_FILA: ['IMPRIMINDO', 'CANCELADO'],
  AGUARDANDO_RETIRADA: ['ENTREGUE'],
};

function doAdmin(g: Guardado): PedidoDoAdmin {
  return { ...g.pedido, cliente_cpf: '52998224725', cliente_telefone: '34991234567', cpf_em_outra_conta: false, acoes: ACOES[g.pedido.status] ?? [] };
}

/** Tira o texto digitado dos itens, como se o cliente tivesse deixado o padrão da placa (RN-075). */
export function semTextoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (g) g.pedido = { ...g.pedido, itens: g.pedido.itens.map((i) => ({ ...i, texto_personalizado: null })) };
}

/** Marca o pedido como atrasado, como se a previsão tivesse passado (RN-077). */
export function atrasarPedidoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (g) g.pedido = { ...g.pedido, atrasado: true };
}

const CANCELAVEIS: StatusDoPedido[] = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'NA_FILA'];

/** Pedido de exemplo da Ana (#0013), aberto pelo link com o token, como no e-mail. */
export const PEDIDO_DA_ANA = { id: '019e0000-0000-7000-8000-000000009013', token: 'token-da-ana' };

function exemplo(id: string, numero: number, nome: string, email: string, token: string): Guardado {
  const agora = '2026-11-11T14:00:00Z';
  const pedido: Pedido = {
    id,
    numero,
    numero_exibido: `#${String(numero).padStart(4, '0')}`,
    status: 'NA_FILA',
    criado_em: agora,
    cliente: { nome, email },
    entrega: { destinatario: nome, cep: '38400000', logradouro: 'Rua dos Testes', numero: '42', complemento: '', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' },
    frete: { id: 'me-1', servico: 'ENTREGA', transportadora: 'Correios', nome: 'PAC', prazo_dias: 8, valor_centavos: 2290, valor_original_centavos: 2290, gratis: false },
    subtotal_centavos: 9990,
    desconto_centavos: 0,
    desconto_pagamento_centavos: 0,
    frete_centavos: 2290,
    embrulho_centavos: 0,
    total_centavos: 12280,
    forma_pagamento: 'PIX',
    cupom_codigo: null,
    dias_producao: 5,
    presente: null,
    texto_corrigivel: true,
    pagamento_expira_em: '2026-11-11T14:15:00Z',
    pago_em: '2026-11-11T14:05:00Z',
    parcelas: parcelasDeTeste(12280),
    pode_cancelar: true,
    envio_previsto_em: '2026-11-18',
    nova_previsao_envio_em: null,
    atrasado: false,
    itens: [
      {
        id: `${id.slice(0, -4)}0001`,
        tipo: 'PRODUTO',
        titulo: 'HTTP/1.1 200 OK',
        descricao: '24 × 12 cm · porta · PLA',
        opcao_nome: '24 × 12 cm · porta',
        material: 'pla',
        acabamento: 'Texturizada',
        paleta: 'deep',
        linhas_previa: ['HTTP/1.1 200 OK', 'Location: /sala-de-estar'],
        texto_personalizado: 'Location: /quarto',
        regra_do_texto: { obrigatorio: false, max_caracteres: 28, max_linhas: 0 },
        texto_corrigido_em: null,
        placa: null,
        pecas: [],
        quantidade: 1,
        preco_unitario_centavos: 9990,
        desconto_centavos: 0,
        desconto_pagamento_centavos: 0,
        total_centavos: 9990,
      },
    ],
    historico: [{ status_anterior: null, status_novo: 'AGUARDANDO_PAGAMENTO', observacao: 'Pedido criado', criado_em: agora }],
  };
  return { pedido, token, dono: email, chave: `exemplo-${numero}`, corpo: '', cotacaoId: `exemplo-${numero}`, pagamentos: [] };
}

let pedidos: Guardado[] = [];
let numero = 0;
let recusarProximo: string | null = null;

/** Volta ao estado inicial: os dois pedidos de exemplo (da Marina e da Ana) e o contador zerado. */
export function resetPedidosDeTeste() {
  pedidos = [
    exemplo('019e0000-0000-7000-8000-000000009012', 12, 'Marina Costa', 'marina@exemplo.com', 'token-da-marina'),
    exemplo(PEDIDO_DA_ANA.id, 13, 'Ana Souza', 'ana@exemplo.com', PEDIDO_DA_ANA.token),
  ];
  numero = 0;
  recusarProximo = null;
}
resetPedidosDeTeste();

/** Quantos pedidos o checkout criou no teste (sem contar os de exemplo). */
export const pedidosCriados = () => numero;

/** Muda o status, como o admin (módulo 9) ou o pagamento (módulo 8) fariam. */
export function mudarStatusDeTeste(id: string, status: StatusDoPedido) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (g) g.pedido = { ...g.pedido, status, texto_corrigivel: CORRIGIVEIS.includes(status), pode_cancelar: CANCELAVEIS.includes(status) };
}

/** O aviso do gateway (RN-081): a última cobrança aprovada leva o pedido à fila. */
export function aprovarPagamentoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  const ultimo = g?.pagamentos.at(-1);
  if (!g || !ultimo) return;
  g.pagamentos[g.pagamentos.length - 1] = { ...ultimo, situacao: 'APROVADO', pix: null };
  mudarStatusDeTeste(id, 'NA_FILA');
  g.pedido = { ...g.pedido, pago_em: new Date().toISOString() };
}

/**
 * Um pedido novo, aguardando pagamento na forma pedida, como o checkout deixaria: devolve o id e o
 * token do link do e-mail. Atalho dos testes do pagamento, que não precisam passar pelo checkout.
 */
export function pedidoAguardandoDeTeste(forma: Pedido['forma_pagamento']) {
  numero += 1;
  const id = `019e0000-0000-7000-8000-${String(900 + numero).padStart(12, '0')}`;
  const g = exemplo(id, 900 + numero, 'Lucas Prado', 'lucas@exemplo.com', `token-aguardando-${numero}`);
  const descontoPix = forma === 'PIX' ? descontoPixDeTeste(9990) : 0;
  const total = 9990 - descontoPix + 2290;
  g.pedido = {
    ...g.pedido,
    status: 'AGUARDANDO_PAGAMENTO',
    forma_pagamento: forma,
    desconto_pagamento_centavos: descontoPix,
    total_centavos: total,
    pago_em: null,
    pagamento_expira_em: new Date(Date.now() + (forma === 'PIX' ? 15 : 60) * 60_000).toISOString(),
    parcelas: parcelasDeTeste(total),
    itens: g.pedido.itens.map((i) => ({ ...i, desconto_pagamento_centavos: descontoPix })),
  };
  pedidos.push(g);
  return { id, token: g.token, link: `/pedido/${id}?token=${g.token}` };
}

/** O próximo cartão volta recusado com este motivo (RN-082). */
export const recusarProximoCartaoDeTeste = (motivo: string) => {
  recusarProximo = motivo;
};

const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, message: 'ok', data, error: null }, { status });
const falha = (status: number, error: string, message: string, data: unknown = null) => HttpResponse.json({ success: false, message, data, error }, { status });

function temTexto(i: ItemDoCarrinho) {
  return (i.texto_personalizado ?? '').trim() !== '' || (i.placa !== undefined && !i.placa.frase);
}

function itemDoPedido(item: ItemDoCarrinho, calculado: ReturnType<typeof calcularDeTeste>['itens'][number], n: number): ItemDoPedido {
  const placa = item.placa;
  const texto = placa && !placa.frase ? (placa.linhas ?? []).join('\n') : (item.texto_personalizado ?? '').trim();
  return {
    id: `019d0000-0000-7000-8000-${String(n).padStart(12, '0')}`,
    tipo: item.tipo,
    titulo: calculado.titulo,
    descricao: calculado.descricao,
    opcao_nome: '',
    material: item.material ?? placa?.material ?? '',
    acabamento: placa?.acabamento ?? '',
    paleta: item.paleta ?? null,
    linhas_previa: ['HTTP/1.1 200 OK'],
    texto_personalizado: texto || null,
    regra_do_texto: texto ? { obrigatorio: false, max_caracteres: placa ? 20 : 28, max_linhas: placa ? 2 : 0 } : null,
    texto_corrigido_em: null,
    placa: placa
      ? { formato: placa.formato, material: placa.material, acabamento: placa.acabamento, cor_base: placa.cor_base, cor_texto: placa.cor_texto, cor_destaque: placa.cor_destaque, frase: placa.frase ?? null, linhas: placa.linhas ?? [] }
      : null,
    pecas: [],
    quantidade: item.quantidade,
    preco_unitario_centavos: calculado.preco_unitario_centavos,
    desconto_centavos: calculado.desconto_centavos,
    desconto_pagamento_centavos: 0,
    total_centavos: calculado.total_centavos,
  };
}

function acessivel(g: Guardado, request: Request): boolean {
  const conta = contaDoToken(request);
  if (conta && conta.email === g.dono) return true;
  return new URL(request.url).searchParams.get('token') === g.token;
}

export const pedidosDeTeste = [
  http.post(`${V1}/pedidos`, async ({ request }) => {
    const chave = request.headers.get('Idempotency-Key') ?? '';
    if (!chave) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { idempotency_key: 'Falta a chave' } });
    const texto = await request.text();
    const corpo = JSON.parse(texto) as NovoPedido;

    // RN-079: a mesma chave devolve o mesmo pedido; com outro conteúdo, é recusada.
    const repetido = pedidos.find((p) => p.chave === chave);
    if (repetido) {
      return repetido.corpo === texto
        ? ok({ ...repetido.pedido, token_acompanhamento: repetido.token } satisfies PedidoCriado, 201)
        : falha(422, 'ERR_IDEMPOTENCIA_CONFLITO', 'O carrinho mudou desde o último envio. Confira e finalize de novo');
    }
    const daCotacao = pedidos.find((p) => p.cotacaoId === corpo.cotacao_id);
    if (daCotacao) return falha(409, 'ERR_PEDIDO_DUPLICADO', 'Este pedido já foi feito', { pedido_id: daCotacao.pedido.id });

    if (corpo.itens.some(temTexto) && !corpo.texto_conferido) {
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { texto_conferido: 'Confira o texto da placa e marque que está como você quer' } });
    }
    const guardada = cotacaoDeTeste(corpo.cotacao_id);
    if (!guardada) return falha(404, 'ERR_COTACAO_NAO_ENCONTRADA', 'Cotação de frete não encontrada. Calcule o frete de novo');
    if (guardada.vencida) return falha(422, 'ERR_COTACAO_EXPIRADA', 'A cotação de frete venceu. Calcule o frete de novo');
    const opcao = guardada.cotacao.opcoes.find((o) => o.id === corpo.frete_opcao_id);
    if (!opcao) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { frete_opcao_id: 'Escolha uma das opções de frete' } });

    const freteDoCupom = guardada.cotacao.opcoes.find((o) => o.servico === 'ENTREGA')?.valor_original_centavos;
    const carrinho = aplicarCupomDeTeste(calcularDeTeste(corpo.itens, !!corpo.presente?.embrulho), corpo.cupom, true, freteDoCupom);
    // O código digitado que não vale recusa o pedido (o superado, não).
    const recusa = carrinho.cupom_recusado;
    if (recusa && recusa.erro !== 'ERR_CUPOM_SUPERADO') return falha(422, recusa.erro, recusa.mensagem, { campos: { cupom: recusa.mensagem } });
    const recusado = carrinho.itens.find((i) => !i.disponivel);
    if (recusado) return falha(422, recusado.problema!.codigo, 'Há itens do carrinho que não podem ser vendidos', { campos: { [`itens[${recusado.indice}]`]: recusado.problema!.mensagem } });

    numero += 1;
    const id = `019e0000-0000-7000-8000-${String(numero).padStart(12, '0')}`;
    // RN-086: 3% no Pix, sobre os itens já com o cupom; RN-082: 15 minutos no Pix, 1 hora no cartão.
    const itens = corpo.itens.map((item, n) => itemDoPedido(item, carrinho.itens[n]!, n + 1));
    if (corpo.forma_pagamento === 'PIX') {
      for (const i of itens) i.desconto_pagamento_centavos = descontoPixDeTeste(i.total_centavos - i.desconto_centavos);
    }
    const descontoPix = itens.reduce((s, i) => s + i.desconto_pagamento_centavos, 0);
    const total = carrinho.subtotal_centavos - carrinho.desconto_centavos - descontoPix + opcao.valor_centavos + carrinho.embrulho_centavos;
    const prazo = new Date(Date.now() + (corpo.forma_pagamento === 'PIX' ? 15 : 60) * 60_000).toISOString();
    const conta = contaDoToken(request);
    const pedido: Pedido = {
      id,
      numero,
      numero_exibido: `#${String(numero).padStart(4, '0')}`,
      status: 'AGUARDANDO_PAGAMENTO',
      criado_em: new Date().toISOString(),
      cliente: { nome: corpo.cliente.nome, email: corpo.cliente.email },
      entrega: opcao.servico === 'RETIRADA' ? null : { destinatario: corpo.cliente.nome, complemento: '', ...corpo.entrega! },
      frete: opcao,
      subtotal_centavos: carrinho.subtotal_centavos,
      desconto_centavos: carrinho.desconto_centavos,
      desconto_pagamento_centavos: descontoPix,
      frete_centavos: opcao.valor_centavos,
      embrulho_centavos: carrinho.embrulho_centavos,
      total_centavos: total,
      forma_pagamento: corpo.forma_pagamento,
      cupom_codigo: carrinho.cupom_aplicado?.codigo ?? null,
      dias_producao: carrinho.dias_producao,
      presente: corpo.presente ? { mensagem: corpo.presente.mensagem ?? null, embrulho: !!corpo.presente.embrulho } : null,
      texto_corrigivel: true,
      pagamento_expira_em: prazo,
      pago_em: null,
      parcelas: parcelasDeTeste(total),
      pode_cancelar: true,
      envio_previsto_em: null,
      nova_previsao_envio_em: null,
      atrasado: false,
      itens,
      historico: [{ status_anterior: null, status_novo: 'AGUARDANDO_PAGAMENTO', observacao: 'Pedido criado', criado_em: new Date().toISOString() }],
    };
    const g: Guardado = { pedido, token: `token-${numero}`, dono: conta?.email ?? corpo.cliente.email, chave, corpo: texto, cotacaoId: corpo.cotacao_id, pagamentos: [] };
    pedidos.push(g);
    return ok({ ...pedido, token_acompanhamento: g.token } satisfies PedidoCriado, 201);
  }),

  http.get(`${V1}/pedidos/:id`, ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    return g && acessivel(g, request) ? ok(g.pedido) : falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
  }),

  http.put(`${V1}/pedidos/:id/itens/:item/texto`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g || !acessivel(g, request)) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    if (!g.pedido.texto_corrigivel) {
      return falha(409, 'ERR_TEXTO_TRAVADO', 'A impressão já começou: o texto não pode mais ser corrigido. Fale com o suporte', {
        campos: { texto: 'A impressão já começou: o texto não pode mais ser corrigido. Fale com o suporte' },
      });
    }
    const { texto } = (await request.json()) as { texto: string };
    const item = g.pedido.itens.find((i) => i.id === params.item);
    if (!item?.regra_do_texto) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    if (texto.trim().length > item.regra_do_texto.max_caracteres && !item.placa) {
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { texto: `Máximo de ${item.regra_do_texto.max_caracteres} caracteres` } });
    }
    g.pedido = {
      ...g.pedido,
      itens: g.pedido.itens.map((i) => (i.id === item.id ? { ...i, texto_personalizado: texto.trim(), texto_corrigido_em: new Date().toISOString() } : i)),
    };
    return ok(g.pedido);
  }),

  // Módulo 8: cobrar, acompanhar e cancelar.
  http.post(`${V1}/pedidos/:id/pagamento`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g || !acessivel(g, request)) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    if (g.pedido.status !== 'AGUARDANDO_PAGAMENTO') return falha(409, 'ERR_PEDIDO_NAO_AGUARDA_PAGAMENTO', 'Este pedido não está mais aguardando pagamento');
    const corpo = (await request.json()) as Cobranca;
    const pendente = g.pagamentos.find((x) => x.situacao === 'PENDENTE');
    if (pendente) return ok(pendente, 201);
    const cartao = g.pedido.forma_pagamento === 'CARTAO';
    if (cartao && !corpo.token_cartao) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { token_cartao: 'Preencha os dados do cartão' } });
    if (cartao && ((corpo.parcelas ?? 0) < 1 || (corpo.parcelas ?? 0) > 5)) return falha(422, 'ERR_PARCELAS_INVALIDAS', 'Escolha de 1 a 5 parcelas');
    const recusa = cartao ? recusarProximo : null;
    recusarProximo = null;
    const novo: PagamentoDoPedido = {
      id: `019f0000-0000-7000-8000-${String(g.pagamentos.length + 1).padStart(12, '0')}`,
      forma: g.pedido.forma_pagamento,
      situacao: cartao ? (recusa ? 'RECUSADO' : 'APROVADO') : 'PENDENTE',
      situacao_detalhe: recusa,
      valor_centavos: g.pedido.total_centavos,
      parcelas: cartao ? (corpo.parcelas ?? 1) : null,
      valor_cliente_centavos: null,
      pix: cartao ? null : { copia_cola: '00020126580014br.gov.bcb.pix-copia-e-cola', qr_base64: 'iVBORw0KGgo=', expira_em: g.pedido.pagamento_expira_em },
      criado_em: new Date().toISOString(),
    };
    g.pagamentos.push(novo);
    return ok(novo, 201);
  }),

  http.get(`${V1}/pedidos/:id/pagamento`, ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g || !acessivel(g, request)) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    return ok({ status: g.pedido.status, pagamento_expira_em: g.pedido.pagamento_expira_em, pagamento: g.pagamentos.at(-1) ?? null });
  }),

  http.post(`${V1}/pedidos/:id/cancelamento`, ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g || !acessivel(g, request)) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    if (!g.pedido.pode_cancelar) {
      return falha(409, 'ERR_CANCELAMENTO_NAO_PERMITIDO', 'A impressão já começou, e o pedido não pode mais ser cancelado por aqui. Fale com o suporte');
    }
    mudarStatusDeTeste(g.pedido.id, 'CANCELADO');
    return ok(g.pedido);
  }),

  // Módulo 9.1: o admin de pedidos.
  http.get(`${V1}/admin/pedidos`, ({ request }) => {
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const busca = (url.searchParams.get('busca') ?? '').toLowerCase();
    const atrasado = url.searchParams.get('atrasado') === 'true';
    const todos = [...pedidos].reverse();
    const itens = todos.filter(
      ({ pedido: p }) =>
        (!status || p.status === status) &&
        (!atrasado || p.atrasado) &&
        (!busca || [p.numero_exibido, p.cliente.nome, p.cliente.email].some((v) => v.toLowerCase().includes(busca))),
    );
    const porStatus: Record<string, number> = {};
    for (const { pedido: p } of todos) porStatus[p.status] = (porStatus[p.status] ?? 0) + 1;
    return ok({
      itens: itens.map(({ pedido: p }) => ({
        id: p.id,
        numero: p.numero,
        numero_exibido: p.numero_exibido,
        status: p.status,
        criado_em: p.criado_em,
        cliente_nome: p.cliente.nome,
        primeiro_item: p.itens[0]?.titulo ?? '',
        outros_itens: Math.max(p.itens.length - 1, 0),
        paleta: p.itens[0]?.paleta ?? null,
        placa: null,
        acabamento: p.itens[0]?.acabamento ?? '',
        texto: p.itens[0]?.texto_personalizado ?? null,
        atrasado: p.atrasado,
        previsao_de_envio: p.nova_previsao_envio_em ?? p.envio_previsto_em,
        total_centavos: p.total_centavos,
        forma_pagamento: p.forma_pagamento,
        presente: !!p.presente,
        retirada: p.frete.servico === 'RETIRADA',
      })),
      total: itens.length,
      pagina: 1,
      por_pagina: 20,
      contagens: { por_status: porStatus, atrasados: todos.filter((g) => g.pedido.atrasado).length, total: todos.length },
    } satisfies ListaDePedidosDoAdmin);
  }),

  http.get(`${V1}/admin/pedidos/:id`, ({ params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    return g ? ok(doAdmin(g)) : falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
  }),

  http.patch(`${V1}/admin/pedidos/:id/status`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const { status } = (await request.json()) as { status: StatusDoPedido };
    if (!(ACOES[g.pedido.status] ?? []).includes(status)) return falha(422, 'ERR_TRANSICAO_INVALIDA', 'Essa mudança de status não é possível agora. Recarregue o pedido');
    mudarStatusDeTeste(g.pedido.id, status);
    return ok(doAdmin(g));
  }),

  http.put(`${V1}/admin/pedidos/:id/previsao`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const { data } = (await request.json()) as { data: string };
    if (!data) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { data: 'Escolha uma data válida' } });
    g.pedido = { ...g.pedido, nova_previsao_envio_em: data, atrasado: false };
    return ok(doAdmin(g));
  }),

  http.get(`${V1}/admin/contadores`, () =>
    ok({ a_produzir: pedidos.filter((g) => g.pedido.status === 'PAGO' || g.pedido.status === 'NA_FILA').length, atrasados: pedidos.filter((g) => g.pedido.atrasado).length }),
  ),

  http.get(`${V1}/admin/pedidos/:id/pagamentos`, ({ params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const estornos = g.estornos ?? [];
    const pago = g.pedido.status !== 'AGUARDANDO_PAGAMENTO' && g.pedido.status !== 'CANCELADO' ? g.pedido.total_centavos : 0;
    return ok({
      pagamentos: g.pagamentos.map((x) => ({ ...x, gateway: 'MERCADOPAGO', gateway_order_id: 'ORD-TESTE', taxa_centavos: 611, liquido_centavos: x.valor_centavos - 611, aprovado_em: null })),
      estornos,
      valor_estornavel_centavos: pago - estornos.filter((e) => e.situacao !== 'FALHOU').reduce((s, e) => s + e.valor_centavos, 0),
      sugestao_por_item: g.pedido.itens.map((i) => ({ item_id: i.id, titulo: i.titulo, valor_pago_centavos: i.total_centavos - i.desconto_centavos - i.desconto_pagamento_centavos })),
    } satisfies ResumoDosPagamentos);
  }),

  http.post(`${V1}/admin/pedidos/:id/estornos`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const corpo = (await request.json()) as { valor_centavos: number; inclui_frete: boolean; motivo: string };
    const ja = (g.estornos ?? []).reduce((s, e) => s + e.valor_centavos, 0);
    const cabe = g.pedido.total_centavos - ja;
    if (corpo.valor_centavos > cabe) {
      const msg = `O estorno passa do que foi pago. Ainda cabe devolver R$ ${(cabe / 100).toFixed(2).replace('.', ',')}`;
      return falha(422, 'ERR_ESTORNO_ACIMA_DO_PAGO', msg, { campos: { valor_centavos: msg } });
    }
    const e: Estorno = {
      id: `019f1000-0000-7000-8000-${String((g.estornos?.length ?? 0) + 1).padStart(12, '0')}`,
      pagamento_id: g.pagamentos[0]?.id ?? 'sem',
      valor_centavos: corpo.valor_centavos,
      inclui_frete: corpo.inclui_frete,
      motivo: corpo.motivo,
      origem: 'ADMIN',
      situacao: 'CONCLUIDO',
      taxa_devolvida_centavos: 0,
      comprovante: null,
      criado_em: new Date().toISOString(),
    };
    g.estornos = [...(g.estornos ?? []), e];
    return ok(e, 201);
  }),

  http.get(`${V1}/sessao/pedidos`, ({ request }) => {
    const conta = contaDoToken(request);
    if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
    const meus = pedidos.filter((p) => p.dono === conta.email).reverse();
    return ok({
      itens: meus.map(({ pedido: p }) => ({
        id: p.id,
        numero: p.numero,
        numero_exibido: p.numero_exibido,
        status: p.status,
        criado_em: p.criado_em,
        total_centavos: p.total_centavos,
        itens: p.itens.map((i) => ({ titulo: i.titulo, quantidade: i.quantidade })),
      })),
      total: meus.length,
      pagina: 1,
      por_pagina: 20,
    });
  }),
];
