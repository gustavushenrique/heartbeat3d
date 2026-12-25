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
  ConfiguracaoDaLoja,
  ConfiguracaoDeProducao,
  FilaPublica,
  Lote,
  Embalagem,
  Etiqueta,
  Remetente,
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
  /** Quando cada item saiu da impressora, por id do item (RN-179, módulo 9.3). */
  impressos?: Record<string, string>;
  /** As contestações que o gateway avisou (RN-089). */
  contestacoes?: PedidoDoAdmin['contestacoes'];
}

const impressoEm = (g: Guardado, itemId: string) => g.impressos?.[itemId] ?? null;
const tudoImpresso = (g: Guardado) => g.pedido.itens.every((i) => impressoEm(g, i.id));
const pecasPorImprimir = (g: Guardado) => g.pedido.itens.filter((i) => !impressoEm(g, i.id)).reduce((s, i) => s + i.quantidade, 0);
const impressaoAberta = (g: Guardado) => g.pedido.status === 'NA_FILA' || g.pedido.status === 'IMPRIMINDO';

/**
 * RN-077: as mudanças que o admin faz em cada status. A impressão começa pelos itens (RN-179), não
 * por botão; com tudo impresso, a entrega pede a etiqueta e a retirada fica pronta (RN-162, RN-164).
 */
function acoesDe(g: Guardado): StatusDoPedido[] {
  const p = g.pedido;
  switch (p.status) {
    case 'PAGO':
    case 'NA_FILA':
      return ['CANCELADO'];
    case 'IMPRIMINDO':
      if (!tudoImpresso(g)) return [];
      return [p.frete.servico === 'RETIRADA' ? 'AGUARDANDO_RETIRADA' : 'AGUARDANDO_POSTAGEM'];
    case 'AGUARDANDO_RETIRADA':
      return ['ENTREGUE'];
    default:
      return [];
  }
}

function doAdmin(g: Guardado): PedidoDoAdmin {
  return {
    ...g.pedido,
    cliente_cpf: '52998224725',
    cliente_telefone: '34991234567',
    cpf_em_outra_conta: false,
    acoes: acoesDe(g),
    impressao: g.pedido.itens.map((i) => ({ item_id: i.id, impresso_em: impressoEm(g, i.id) })),
    pecas_por_imprimir: pecasPorImprimir(g),
    impressao_aberta: impressaoAberta(g),
    contestacoes: g.contestacoes ?? [],
  };
}

// Módulo 9.3: a capacidade e o prazo base da produção (RN-091), em memória.
const PRODUCAO_PADRAO: ConfiguracaoDeProducao = { pecas_por_dia: 6, prazo_base_dias: 3 };
let producao: ConfiguracaoDeProducao = PRODUCAO_PADRAO;

/** Marca todos os itens do pedido como impressos, como o admin faria na fila (RN-179). */
export function imprimirTudoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (!g) return;
  const agora = new Date().toISOString();
  g.impressos = Object.fromEntries(g.pedido.itens.map((i) => [i.id, agora]));
  if (g.pedido.status === 'NA_FILA') mudarStatusDeTeste(id, 'IMPRIMINDO');
}

/** O gateway avisou uma contestação do pagamento (RN-089). */
export function contestarPedidoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (g) g.contestacoes = [...(g.contestacoes ?? []), { contestacao_id: 'CB-123', aberta_em: '2026-11-25T10:00:00Z' }];
}

/** A chave do lote (RN-090): as cores (paleta ou as da placa), o acabamento e o material. */
function chaveDoLote(i: ItemDoPedido) {
  const cores = i.placa ? `${i.placa.cor_base}/${i.placa.cor_texto}/${i.placa.cor_destaque}` : (i.paleta ?? '');
  return `${cores}|${i.acabamento}|${i.material}`;
}

/** Os lotes dos itens ainda não impressos, do pagamento mais antigo ao mais novo (RN-090). */
function lotesDeTeste(): Lote[] {
  const lotes = new Map<string, Lote>();
  const naFila = pedidos
    .filter((g) => g.pedido.status === 'NA_FILA' || g.pedido.status === 'IMPRIMINDO')
    .sort((a, b) => (a.pedido.pago_em ?? '').localeCompare(b.pedido.pago_em ?? '') || a.pedido.numero - b.pedido.numero);
  for (const g of naFila) {
    for (const i of g.pedido.itens) {
      if (impressoEm(g, i.id)) continue;
      const chave = chaveDoLote(i);
      const lote =
        lotes.get(chave) ??
        ({
          cores: {
            paleta: i.placa ? null : i.paleta,
            base: i.placa?.cor_base ?? null,
            texto: i.placa?.cor_texto ?? null,
            destaque: i.placa?.cor_destaque ?? null,
            rotulo: i.placa ? `${i.placa.cor_base}/${i.placa.cor_texto}/${i.placa.cor_destaque}` : (i.paleta ?? 'Cor padrão'),
          },
          acabamento: i.acabamento,
          material: i.material.toUpperCase(),
          pecas: 0,
          itens: [],
        } satisfies Lote);
      lote.pecas += i.quantidade;
      lote.itens.push({
        pedido_id: g.pedido.id,
        numero_exibido: g.pedido.numero_exibido,
        status_pedido: g.pedido.status,
        item_id: i.id,
        tipo: i.tipo,
        titulo: i.titulo,
        opcao_nome: i.opcao_nome,
        texto_personalizado: i.texto_personalizado,
        linhas_previa: i.linhas_previa,
        placa: i.placa,
        quantidade: i.quantidade,
        pago_em: g.pedido.pago_em,
      });
      lotes.set(chave, lote);
    }
  }
  return [...lotes.values()];
}

/** O "Na fila agora" (RN-092): o que está imprimindo e o prazo atual, sem dado pessoal (RN-091). */
function filaDeTeste(): FilaPublica {
  const naFila = pedidos.filter((g) => ['PAGO', 'NA_FILA', 'IMPRIMINDO'].includes(g.pedido.status));
  const pecas = naFila.reduce((s, g) => s + pecasPorImprimir(g), 0);
  return {
    imprimindo: naFila
      .filter((g) => g.pedido.status === 'IMPRIMINDO')
      .flatMap((g) =>
        g.pedido.itens
          .filter((i) => !impressoEm(g, i.id))
          .map((i) => ({ peca: 'Placa de porta', cores: i.paleta ?? 'Cor padrão', cidade: g.pedido.entrega ? `${g.pedido.entrega.cidade}/${g.pedido.entrega.uf}` : 'Uberlândia/MG' })),
      ),
    pecas_na_fila: pecas,
    prazo_atual_dias: producao.prazo_base_dias + Math.ceil(pecas / producao.pecas_por_dia),
    prazo_base_dias: producao.prazo_base_dias,
    atualizada_em: new Date().toISOString(),
  };
}

// Módulo 9.2: a configuração da loja, as embalagens e as etiquetas, em memória.
const REMETENTE_VAZIO: Remetente = { nome: '', cpf: '', telefone: '', email: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' };
let remetente: Remetente = REMETENTE_VAZIO;
let embalagens: Embalagem[] = [];
let etiquetas = new Map<string, Etiqueta>();
let semSaldo = false;
const remetenteCompleto = (r: Remetente) => Object.entries(r).every(([k, v]) => k === 'complemento' || v !== '');

/** O admin já configurou o remetente e cadastrou a Caixa P (RN-176, RN-177). */
export function envioConfiguradoDeTeste() {
  remetente = { ...REMETENTE_VAZIO, nome: 'Rafael Lima', cpf: '52998224725', telefone: '34991234567', email: 'rafael@exemplo.com', cep: '38400100', logradouro: 'Avenida Afonso Pena', numero: '100', bairro: 'Centro', cidade: 'Uberlândia', uf: 'MG' };
  embalagens = [{ id: '019f2000-0000-7000-8000-000000000001', nome: 'Caixa P', largura_mm: 251, altura_mm: 50, profundidade_mm: 160, peso_g: 120, atualizado_em: '2026-11-22T12:00:00Z' }];
}

/** O pedido vira retirada em Uberlândia, sem endereço (RN-161). */
export function retiradaDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (g) g.pedido = { ...g.pedido, entrega: null, frete: { ...g.pedido.frete, id: 'retirada', servico: 'RETIRADA', transportadora: '', nome: 'Retirada em Uberlândia', prazo_dias: null } };
}

/** A próxima compra de etiqueta esbarra na falta de saldo (RN-178). */
export const semSaldoNoMelhorEnvioDeTeste = (sem = true) => {
  semSaldo = sem;
};

/** O pacote foi postado: o rastreio leva o pedido a ENVIADO (RN-163). */
export function postarPedidoDeTeste(id: string) {
  const g = pedidos.find((p) => p.pedido.id === id);
  if (!g) return;
  g.pedido = {
    ...g.pedido,
    status: 'ENVIADO',
    rastreio: {
      codigo: 'PY65024198BR',
      link: 'https://www.melhorrastreio.com.br/rastreio/PY65024198BR',
      eventos: [
        { evento: 'GERADA', ocorrido_em: '2026-11-23T01:03:37Z' },
        { evento: 'POSTADA', ocorrido_em: '2026-11-24T14:00:00Z' },
      ],
    },
  };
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
    rastreio: null,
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
  remetente = REMETENTE_VAZIO;
  embalagens = [];
  etiquetas = new Map();
  semSaldo = false;
  producao = PRODUCAO_PADRAO;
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
      rastreio: null,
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
    if (status === 'AGUARDANDO_RETIRADA' && g.pedido.status === 'IMPRIMINDO' && !tudoImpresso(g)) return falha(422, 'ERR_PECAS_POR_IMPRIMIR', 'Ainda há peças por imprimir neste pedido. Marque todas como impressas antes');
    if (status === 'AGUARDANDO_POSTAGEM' || !acoesDe(g).includes(status)) return falha(422, 'ERR_TRANSICAO_INVALIDA', 'Essa mudança de status não é possível agora. Recarregue o pedido');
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

  // Módulo 9.2: a etiqueta, a configuração e as embalagens.
  http.get(`${V1}/admin/pedidos/:id/etiqueta`, ({ params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    return ok({ etiqueta: etiquetas.get(g.pedido.id) ?? null, peso_dos_itens_g: 460 });
  }),

  http.post(`${V1}/admin/pedidos/:id/etiqueta`, async ({ request, params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    if (g.pedido.status !== 'IMPRIMINDO' || g.pedido.frete.servico === 'RETIRADA') return falha(422, 'ERR_TRANSICAO_INVALIDA', 'Essa mudança de status não é possível agora. Recarregue o pedido');
    if (!tudoImpresso(g)) return falha(422, 'ERR_PECAS_POR_IMPRIMIR', 'Ainda há peças por imprimir neste pedido. Marque todas como impressas antes');
    if (!remetenteCompleto(remetente)) return falha(422, 'ERR_REMETENTE_INCOMPLETO', 'Preencha o remetente na configuração da loja antes de gerar a etiqueta');
    const { embalagem_id, peso_conteudo_g } = (await request.json()) as { embalagem_id: string; peso_conteudo_g: number };
    const caixa = embalagens.find((e) => e.id === embalagem_id);
    if (!caixa) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { embalagem_id: 'Escolha uma das embalagens cadastradas' } });
    if (!peso_conteudo_g || peso_conteudo_g < 1) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos: { peso_conteudo_g: 'Informe o peso do conteúdo, em gramas' } });
    const base: Etiqueta = {
      situacao: 'NO_CARRINHO', protocolo: 'ORD-1', codigo_rastreio: null, link_rastreio: null, custo_centavos: 1874, embalagem_nome: caixa.nome,
      largura_mm: caixa.largura_mm, altura_mm: caixa.altura_mm, profundidade_mm: caixa.profundidade_mm, peso_conteudo_g, peso_total_g: peso_conteudo_g + caixa.peso_g,
    };
    if (semSaldo) {
      etiquetas.set(g.pedido.id, base);
      return falha(422, 'ERR_SALDO_INSUFICIENTE', 'Sem saldo no Melhor Envio. Inclua saldo no painel do Melhor Envio e gere a etiqueta de novo');
    }
    etiquetas.set(g.pedido.id, { ...base, situacao: 'GERADA', codigo_rastreio: 'PY65024198BR', link_rastreio: 'https://www.melhorrastreio.com.br/rastreio/PY65024198BR' });
    g.pedido = { ...g.pedido, status: 'AGUARDANDO_POSTAGEM', texto_corrigivel: false, pode_cancelar: false };
    return ok(doAdmin(g));
  }),

  http.get(`${V1}/admin/pedidos/:id/etiqueta/impressao`, ({ params }) =>
    etiquetas.get(String(params.id))?.situacao === 'GERADA'
      ? ok({ url: 'https://sandbox.melhorenvio.com.br/imprimir/teste' })
      : falha(409, 'ERR_ETIQUETA_EM_GERACAO', 'A etiqueta está paga, e o Melhor Envio ainda está gerando'),
  ),

  http.get(`${V1}/admin/configuracao`, () => ok({ remetente, remetente_completo: remetenteCompleto(remetente) } satisfies ConfiguracaoDaLoja)),

  http.put(`${V1}/admin/configuracao`, async ({ request }) => {
    const { remetente: novo } = (await request.json()) as { remetente: Remetente };
    const campos: Record<string, string> = {};
    if (novo.cpf.replace(/\D/g, '').length !== 11) campos.cpf = 'CPF inválido';
    for (const k of ['nome', 'logradouro', 'numero', 'bairro', 'cidade'] as const) if (!novo[k].trim()) campos[k] = 'Obrigatório';
    if (Object.keys(campos).length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos });
    remetente = { ...novo, cpf: novo.cpf.replace(/\D/g, ''), cep: novo.cep.replace(/\D/g, ''), telefone: novo.telefone.replace(/\D/g, ''), uf: novo.uf.toUpperCase() };
    return ok({ remetente, remetente_completo: remetenteCompleto(remetente) } satisfies ConfiguracaoDaLoja);
  }),

  http.get(`${V1}/admin/embalagens`, () => ok(embalagens)),

  http.post(`${V1}/admin/embalagens`, async ({ request }) => {
    const corpo = (await request.json()) as Omit<Embalagem, 'id' | 'atualizado_em'>;
    if (embalagens.some((e) => e.nome.toLowerCase() === corpo.nome.trim().toLowerCase())) return falha(409, 'ERR_NOME_EM_USO', 'Já existe uma embalagem com esse nome', { campos: { nome: 'Já existe uma embalagem com esse nome' } });
    const nova: Embalagem = { ...corpo, nome: corpo.nome.trim(), id: `019f2000-0000-7000-8000-${String(embalagens.length + 2).padStart(12, '0')}`, atualizado_em: new Date().toISOString() };
    embalagens = [...embalagens, nova];
    return ok(nova, 201);
  }),

  http.put(`${V1}/admin/embalagens/:id`, async ({ request, params }) => {
    const corpo = (await request.json()) as Omit<Embalagem, 'id' | 'atualizado_em'>;
    const i = embalagens.findIndex((e) => e.id === params.id);
    if (i < 0) return falha(404, 'ERR_EMBALAGEM_NAO_ENCONTRADA', 'Embalagem não encontrada');
    const salva: Embalagem = { ...embalagens[i]!, ...corpo, atualizado_em: new Date().toISOString() };
    embalagens = embalagens.map((e, j) => (j === i ? salva : e));
    return ok(salva);
  }),

  http.delete(`${V1}/admin/embalagens/:id`, ({ params }) => {
    if (!embalagens.some((e) => e.id === params.id)) return falha(404, 'ERR_EMBALAGEM_NAO_ENCONTRADA', 'Embalagem não encontrada');
    embalagens = embalagens.filter((e) => e.id !== params.id);
    return ok(null);
  }),

  // Módulo 9.3: os lotes, o andamento da impressão, a capacidade e a fila pública.
  http.get(`${V1}/admin/producao/lotes`, () => ok(lotesDeTeste())),

  http.put(`${V1}/admin/pedidos/:id/itens/:item/impressao`, ({ params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const item = g.pedido.itens.find((i) => i.id === params.item);
    if (!item) return falha(404, 'ERR_ITEM_NAO_ENCONTRADO', 'Item não encontrado neste pedido');
    if (!impressaoAberta(g)) return falha(409, 'ERR_IMPRESSAO_FECHADA', 'O andamento da impressão deste item não pode mais mudar. Recarregue o pedido');
    g.impressos = { ...g.impressos, [item.id]: impressoEm(g, item.id) ?? new Date().toISOString() };
    // RN-179: a primeira peça impressa leva o pedido de NA_FILA a IMPRIMINDO.
    if (g.pedido.status === 'NA_FILA') mudarStatusDeTeste(g.pedido.id, 'IMPRIMINDO');
    return ok(doAdmin(g));
  }),

  http.delete(`${V1}/admin/pedidos/:id/itens/:item/impressao`, ({ params }) => {
    const g = pedidos.find((p) => p.pedido.id === params.id);
    if (!g) return falha(404, 'ERR_PEDIDO_NAO_ENCONTRADO', 'Pedido não encontrado');
    const item = g.pedido.itens.find((i) => i.id === params.item);
    if (!item) return falha(404, 'ERR_ITEM_NAO_ENCONTRADO', 'Item não encontrado neste pedido');
    if (g.pedido.status !== 'IMPRIMINDO' || etiquetas.has(g.pedido.id)) return falha(409, 'ERR_IMPRESSAO_FECHADA', 'O andamento da impressão deste item não pode mais mudar. Recarregue o pedido');
    const { [item.id]: _removido, ...resto } = g.impressos ?? {};
    void _removido;
    g.impressos = resto;
    return ok(doAdmin(g));
  }),

  http.get(`${V1}/admin/configuracao/producao`, () => ok(producao)),

  http.put(`${V1}/admin/configuracao/producao`, async ({ request }) => {
    const corpo = (await request.json()) as ConfiguracaoDeProducao;
    const campos: Record<string, string> = {};
    if (!Number.isInteger(corpo.pecas_por_dia) || corpo.pecas_por_dia < 1 || corpo.pecas_por_dia > 500) campos.pecas_por_dia = 'De 1 a 500 peças por dia';
    if (!Number.isInteger(corpo.prazo_base_dias) || corpo.prazo_base_dias < 1 || corpo.prazo_base_dias > 60) campos.prazo_base_dias = 'De 1 a 60 dias úteis';
    if (Object.keys(campos).length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { campos });
    producao = { pecas_por_dia: corpo.pecas_por_dia, prazo_base_dias: corpo.prazo_base_dias };
    return ok(producao);
  }),

  http.get(`${V1}/fila`, () => ok(filaDeTeste())),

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
