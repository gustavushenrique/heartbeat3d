import type { CupomDoAdmin, EdicaoDeCupom } from '@/api/endpoints';
import { formatMoney, plural } from '@/lib/format';

/** A chave da lista no cache: o editor invalida a mesma que a tela de lista lê. */
export const CHAVE_DOS_CUPONS = ['admin', 'cupons'] as const;

/** Hoje em Brasília, como "AAAA-MM-DD": a validade do cupom é em dias inteiros de lá (RN-060). */
export const hojeNaLoja = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** "2026-11-21" → "21/11/2026", sem passar por Date (que mostraria o dia anterior no Brasil). */
export const dataCurta = (iso: string) => iso.split('-').reverse().join('/');

export type SituacaoDoCupom = 'VIGENTE' | 'AGENDADO' | 'EXPIRADO' | 'INATIVO';

/** Se o cupom vale hoje: desativado, ainda vai começar, já venceu ou valendo. */
export function situacaoDoCupom(c: { ativo?: boolean; valido_de: string; valido_ate?: string | null }, hoje = hojeNaLoja()): SituacaoDoCupom {
  if (!c.ativo) return 'INATIVO';
  if (c.valido_de > hoje) return 'AGENDADO';
  if (c.valido_ate && c.valido_ate < hoje) return 'EXPIRADO';
  return 'VIGENTE';
}

export const NOME_DA_SITUACAO: Record<SituacaoDoCupom, string> = { VIGENTE: 'Vigente', AGENDADO: 'Agendado', EXPIRADO: 'Expirado', INATIVO: 'Inativo' };

/** A ordem em que as situações aparecem no painel e nos filtros: do que vale hoje ao que saiu de cena. */
export const SITUACOES: readonly SituacaoDoCupom[] = ['VIGENTE', 'AGENDADO', 'EXPIRADO', 'INATIVO'];

/** Lê a situação do filtro da URL ("vigente"); valor desconhecido vira "sem filtro", em vez de lista vazia. */
export function situacaoDoFiltro(valor: string | null): SituacaoDoCupom | undefined {
  const s = valor?.toUpperCase();
  return SITUACOES.find((x) => x === s);
}

/** Quantos cupons há em cada situação, contados da lista já carregada (sem rota nova). */
export function contarPorSituacao(cupons: { ativo?: boolean; valido_de: string; valido_ate?: string | null }[], hoje = hojeNaLoja()): Record<SituacaoDoCupom, number> {
  const contagem: Record<SituacaoDoCupom, number> = { VIGENTE: 0, AGENDADO: 0, EXPIRADO: 0, INATIVO: 0 };
  for (const c of cupons) contagem[situacaoDoCupom(c, hoje)]++;
  return contagem;
}

/** Os filtros da tela de lista, lidos da URL. Situação fica à parte: os chips contam sem ela. */
export interface FiltroDaLista {
  busca?: string;
  aplicacao?: string;
  tipo?: string;
  escopo?: string;
}

/** Aplica os filtros de busca, aplicação, tipo e escopo (sem a situação). */
export function filtrarCupons(cupons: CupomDoAdmin[], f: FiltroDaLista): CupomDoAdmin[] {
  const busca = f.busca?.trim().toLowerCase();
  return cupons.filter(
    (c) =>
      (!busca || `${c.codigo} ${c.descricao}`.toLowerCase().includes(busca)) &&
      (!f.aplicacao || c.aplicacao === f.aplicacao) &&
      (!f.tipo || c.tipo === f.tipo) &&
      (!f.escopo || c.escopo === f.escopo),
  );
}

/** "21/11/2026 a 21/12/2026" ou "desde 21/11/2026". */
export const descreverValidade = (c: { valido_de: string; valido_ate?: string | null }) =>
  c.valido_ate ? `${dataCurta(c.valido_de)} a ${dataCurta(c.valido_ate)}` : `desde ${dataCurta(c.valido_de)}`;

/** Soma dias a uma data "AAAA-MM-DD" em UTC, para o fuso da máquina não deslocar o dia. */
export function somarDias(iso: string, dias: number): string {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d! + dias)).toISOString().slice(0, 10);
}

export type ModeloDeCupom = 'primeira-compra' | 'divulgacao' | 'frete-gratis' | 'relampago';

interface DefinicaoDeModelo {
  id: ModeloDeCupom;
  nome: string;
  detalhe: string;
  /** Os campos que o modelo preenche; o resto fica como no cupom novo. */
  campos: (hoje: string) => Partial<EdicaoDeCupom>;
}

/**
 * Pontos de partida para os casos de uso que o dono descreveu. São só um rascunho no editor:
 * nada vai ao servidor antes do Salvar, e o servidor confere o cupom como qualquer outro.
 */
export const MODELOS_DE_CUPOM: readonly DefinicaoDeModelo[] = [
  {
    id: 'primeira-compra',
    nome: 'Primeira compra',
    detalhe: '10% automático, para as 200 primeiras',
    campos: (hoje) => ({
      codigo: 'PRIMEIRACOMPRA',
      descricao: 'Boas-vindas: desconto na primeira compra',
      tipo: 'PERCENTUAL',
      percentual: '10',
      aplicacao: 'AUTOMATICA',
      so_primeira_compra: true,
      limite_usos_total: 200,
      valido_de: hoje,
    }),
  },
  {
    id: 'divulgacao',
    nome: 'Cupom de divulgação',
    detalhe: '15% por código, por 30 dias',
    campos: (hoje) => ({
      codigo: '',
      descricao: 'Divulgação com parceiro',
      tipo: 'PERCENTUAL',
      percentual: '15',
      aplicacao: 'CODIGO',
      limite_usos_cliente: 1,
      valido_de: hoje,
      valido_ate: somarDias(hoje, 30),
    }),
  },
  {
    id: 'frete-gratis',
    nome: 'Frete grátis',
    detalhe: 'Zera a entrega mais barata',
    campos: (hoje) => ({
      codigo: 'FRETEGRATIS',
      descricao: 'Frete grátis por código',
      tipo: 'FRETE_GRATIS',
      aplicacao: 'CODIGO',
      limite_usos_cliente: 1,
      valido_de: hoje,
    }),
  },
  {
    id: 'relampago',
    nome: 'Promoção relâmpago',
    detalhe: '80% só hoje, 1 por pessoa, 50 no total',
    campos: (hoje) => ({
      codigo: 'RELAMPAGO',
      descricao: 'Promoção relâmpago de um dia',
      tipo: 'PERCENTUAL',
      percentual: '80',
      aplicacao: 'CODIGO',
      limite_usos_total: 50,
      limite_usos_cliente: 1,
      valido_de: hoje,
      valido_ate: hoje,
    }),
  },
];

export const modeloDeCupom = (id: string | null) => MODELOS_DE_CUPOM.find((m) => m.id === id);

/** O que as descrições leem do cupom: serve ao rascunho do editor e ao cupom da lista (com nulos). */
interface DescontoDoCupom {
  tipo: EdicaoDeCupom['tipo'];
  percentual?: string | null;
  valor_centavos?: number | null;
  desconto_maximo_centavos?: number | null;
}

/** O desconto em poucas palavras: "15% · até R$ 30,00", "R$ 10,00", "Frete grátis". */
export function descreverDesconto(c: DescontoDoCupom): string {
  if (c.tipo === 'FRETE_GRATIS') return 'Frete grátis';
  if (c.tipo === 'VALOR_FIXO') return formatMoney(c.valor_centavos ?? 0);
  const pct = `${(c.percentual || '0').replace('.', ',').replace(/,0+$/, '')}%`;
  return c.desconto_maximo_centavos ? `${pct} · até ${formatMoney(c.desconto_maximo_centavos)}` : pct;
}

/** O alcance em poucas palavras: "Pedido todo", "3 produtos", "2 categorias". */
export function descreverEscopo(c: { escopo: EdicaoDeCupom['escopo']; produto_ids?: string[]; categorias?: string[] }): string {
  if (c.escopo === 'PRODUTOS') return plural(c.produto_ids?.length ?? 0, 'produto', 'produtos');
  if (c.escopo === 'CATEGORIAS') return plural(c.categorias?.length ?? 0, 'categoria', 'categorias');
  return 'Pedido todo';
}

/** O que o cupom faz, frase por frase, para o resumo do editor (RN-060 a RN-068). */
export function frasesDoCupom(c: Required<EdicaoDeCupom>): string[] {
  const desconto =
    c.tipo === 'FRETE_GRATIS' ? 'Frete grátis na entrega mais barata' : c.tipo === 'VALOR_FIXO' ? `${formatMoney(c.valor_centavos)} de desconto` : `${descreverDesconto(c)} de desconto`;
  const quem = c.aplicacao === 'AUTOMATICA' ? 'Automático na primeira compra' : c.codigo ? `Por código: o cliente digita ${c.codigo}` : 'Por código';
  const alcance = c.escopo === 'PEDIDO' ? 'Vale para o pedido todo' : `Vale para ${descreverEscopo(c)}`;
  return [
    desconto,
    quem,
    `${alcance}${c.aceita_kit ? ', kits inclusive' : ', menos kits'}`,
    c.valor_minimo_centavos ? `Pedido a partir de ${formatMoney(c.valor_minimo_centavos)}` : 'Sem valor mínimo',
    c.limite_usos_total ? `Até ${plural(c.limite_usos_total, 'uso', 'usos')} no total` : 'Sem limite de usos',
    ...(c.limite_usos_cliente ? [`${plural(c.limite_usos_cliente, 'uso', 'usos')} por pessoa`] : []),
    ...(c.so_primeira_compra && c.aplicacao === 'CODIGO' ? ['Só na primeira compra'] : []),
    c.valido_ate ? `De ${dataCurta(c.valido_de)} a ${dataCurta(c.valido_ate)}` : `A partir de ${dataCurta(c.valido_de)}, sem data de fim`,
    ...(c.destacar_no_produto ? ['Anunciado na página dos produtos'] : []),
  ];
}
