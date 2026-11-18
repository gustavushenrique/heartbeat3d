import { ApiError } from '@/api/client';
import type { EdicaoDeOpcao, EdicaoDoProduto, ProdutoDoAdmin, StatusDoCadastro } from '@/api/endpoints';

/**
 * Regras do cadastro de produtos no front. Quem decide é o servidor (RN-150): estas funções só
 * respondem rápido na tela, e a conferência de publicação espelha a de RN-033 em
 * api/internal/domain/produto.go. Se as duas divergirem, vale a do servidor, e o erro dele
 * aparece no campo pelo mesmo caminho.
 */

/** As seções do editor, na ordem do índice lateral. */
export const SECOES = [
  { id: 'dados', rotulo: 'Dados' },
  { id: 'estado', rotulo: 'Estado e visibilidade' },
  { id: 'opcoes', rotulo: 'Opções e preços' },
  { id: 'materiais', rotulo: 'Materiais' },
  { id: 'paletas', rotulo: 'Paletas' },
  { id: 'profissoes', rotulo: 'Profissões' },
  { id: 'ficha', rotulo: 'Ficha técnica' },
  { id: 'personalizacao', rotulo: 'Personalização' },
  { id: 'modelo3d', rotulo: 'Modelo 3D' },
  { id: 'excluir', rotulo: 'Inativar e excluir' },
] as const;
export type Secao = (typeof SECOES)[number]['id'];

export interface Pendencia {
  /** Caminho do campo, igual ao de `data.campos` do servidor (ex.: `opcoes[0].peso_embalado_g`). */
  campo: string;
  /** O que falta, em poucas palavras, para a lista do topo e o checklist. */
  rotulo: string;
  secao: Secao;
  mensagem: string;
}

/** Em que seção do editor fica o campo. */
export function secaoDoCampo(campo: string): Secao {
  const raiz = campo.split(/[.[]/)[0]!;
  if (['status', 'visivel', 'disponibilidade', 'previsao_texto'].includes(raiz)) return 'estado';
  if (raiz === 'opcoes') return 'opcoes';
  if (raiz === 'materiais') return 'materiais';
  if (raiz === 'paletas' || raiz === 'paleta_padrao') return 'paletas';
  if (raiz === 'profissoes') return 'profissoes';
  if (raiz === 'especificacoes') return 'ficha';
  if (raiz === 'personalizacao') return 'personalizacao';
  if (raiz === 'modelo_3d') return 'modelo3d';
  return 'dados';
}

/** O id do elemento do campo, para o link da lista de erros rolar até ele e pôr o foco nele. */
export const idDoCampo = (campo: string) => `campo-${campo.replace(/[[\].]+/g, '-').replace(/-$/, '')}`;

const NOMES: Record<string, string> = {
  titulo: 'Título',
  slug: 'Endereço',
  tipo_rotulo: 'Rótulo do tipo',
  categoria: 'Categoria',
  descricao: 'Descrição',
  dias_producao: 'Dias de produção',
  previsao_texto: 'Previsão',
  opcoes: 'Opção ativa com preço',
  materiais: 'Material padrão',
  paletas: 'Paleta',
  paleta_padrao: 'Paleta padrão',
  preco_centavos: 'Preço',
  peso_embalado_g: 'Peso da embalagem',
  embalagem_largura_mm: 'Medidas da embalagem',
  embalagem_altura_mm: 'Medidas da embalagem',
  embalagem_profundidade_mm: 'Medidas da embalagem',
  nome: 'Nome',
};

/** Rótulo legível de um caminho de campo, com a opção quando for de uma ("Peso da embalagem · 24 × 12 cm"). */
export function rotuloDoCampo(campo: string, p?: Pick<EdicaoDoProduto, 'opcoes'>): string {
  const opcao = /^opcoes\[(\d+)\]\.(\w+)$/.exec(campo);
  if (opcao) {
    const o = p?.opcoes[Number(opcao[1])];
    const nome = NOMES[opcao[2]!] ?? opcao[2]!;
    return o?.nome ? `${nome} · ${o.nome}` : nome;
  }
  const folha = campo
    .split('.')
    .pop()!
    .replace(/\[\d+\]/, '');
  return NOMES[campo] ?? NOMES[folha] ?? folha;
}

/** Zero e nulo são "não informado" nos dados de produção, como na API. */
const falta = (n: number | null | undefined) => !n;

/**
 * A conferência de RN-033: o que falta para publicar, com o caminho de cada campo. Vazia quando dá
 * para publicar. A mesma lista alimenta o checklist lateral, a contagem do índice e o aviso do topo.
 */
export function pendenciasParaPublicar(p: EdicaoDoProduto): Pendencia[] {
  const lista: Pendencia[] = [];
  const add = (campo: string, mensagem: string) =>
    lista.push({
      campo,
      rotulo: rotuloDoCampo(campo, p),
      secao: secaoDoCampo(campo),
      mensagem,
    });
  if (!p.titulo.trim()) add('titulo', 'Informe o título');
  if (!p.slug.trim()) add('slug', 'Informe o endereço do produto');
  if (!p.categoria) add('categoria', 'Escolha a categoria');
  if (!p.descricao?.trim()) add('descricao', 'Escreva a descrição');
  if (falta(p.dias_producao)) add('dias_producao', 'Informe os dias de produção');

  let comPreco = false;
  p.opcoes.forEach((o, i) => {
    if (!o.ativa) return;
    if (falta(o.preco_centavos)) add(`opcoes[${i}].preco_centavos`, 'Informe o preço');
    else comPreco = true;
    if (falta(o.peso_embalado_g)) add(`opcoes[${i}].peso_embalado_g`, 'Informe o peso da embalagem');
    for (const campo of ['embalagem_largura_mm', 'embalagem_altura_mm', 'embalagem_profundidade_mm'] as const) {
      if (falta(o[campo])) add(`opcoes[${i}].${campo}`, 'Informe as medidas da embalagem');
    }
  });
  if (!comPreco) add('opcoes', 'Cadastre pelo menos uma opção ativa com preço');
  if (!p.materiais.length) add('materiais', 'Ofereça pelo menos um material');
  // TODO(decisão): RN-033 só exige paleta quando o cliente escolhe a cor; até a PN-026, sempre.
  if (!p.paletas.length) add('paletas', 'Marque pelo menos uma paleta');
  return lista;
}

/** Os oito itens do checklist "Para publicar", cada um cobrindo um grupo de campos. */
export const ITENS_DA_CONFERENCIA: {
  rotulo: string;
  cobre: (campo: string) => boolean;
}[] = [
  { rotulo: 'Título e slug', cobre: (c) => c === 'titulo' || c === 'slug' },
  { rotulo: 'Categoria', cobre: (c) => c === 'categoria' },
  { rotulo: 'Descrição', cobre: (c) => c === 'descricao' },
  { rotulo: 'Dias de produção', cobre: (c) => c === 'dias_producao' },
  {
    rotulo: 'Opção ativa com preço',
    cobre: (c) => c === 'opcoes' || c.endsWith('.preco_centavos'),
  },
  {
    rotulo: 'Peso e medidas da embalagem',
    cobre: (c) => c.endsWith('.peso_embalado_g') || /\.embalagem_/.test(c),
  },
  { rotulo: 'Material padrão', cobre: (c) => c.startsWith('materiais') },
  {
    rotulo: 'Paleta (o cliente escolhe a cor)',
    cobre: (c) => c.startsWith('paleta'),
  },
];

/**
 * A frase da coluna "Na loja": o que o cliente vê com os três estados juntos (RN-030 a RN-032).
 * Rascunho e inativo nunca aparecem; oculto só abre pelo link; em breve aparece sem vender.
 */
export function resumoNaLoja(status: StatusDoCadastro, visivel: boolean, disponibilidade: 'DISPONIVEL' | 'EM_BREVE'): string {
  if (status !== 'ATIVO') return 'Fora da loja';
  const onde = visivel ? 'Nas listas' : 'Só pelo link';
  const venda = disponibilidade === 'DISPONIVEL' ? 'à venda' : 'sem compra';
  return `${onde}, ${venda}`;
}

/** A soma avulsa do kit, só para mostrar enquanto se edita: a de verdade vem do servidor (RN-050). */
export const somaAvulsa = (itens: { preco_unitario_centavos: number; quantidade: number }[]) => itens.reduce((total, i) => total + i.preco_unitario_centavos * i.quantidade, 0);

/** As paletas que valem em todos os itens do kit (RN-038), na ordem do primeiro item. */
export function paletasPermitidasDoKit(itens: { paletas_permitidas: string[] }[]): string[] {
  if (!itens.length) return [];
  const [primeiro, ...resto] = itens;
  return primeiro!.paletas_permitidas.filter((slug) => resto.every((i) => i.paletas_permitidas.includes(slug)));
}

/**
 * Os erros de campo que o servidor devolveu (422 ERR_VALIDACAO ou ERR_PRODUTO_INCOMPLETO, 409 de
 * slug), já no caminho que o editor usa. Outros erros não têm campo e voltam vazios.
 */
export function errosDoServidor(erro: unknown): Record<string, string> {
  if (!(erro instanceof ApiError)) return {};
  return Object.fromEntries(Object.entries(erro.fieldErrors).map(([campo, mensagens]) => [campo, mensagens[0] ?? '']));
}

/** O produto como o editor manda de volta: sem o que só a leitura tem (id, status, pendências…). */
export function edicaoDoProduto(p: ProdutoDoAdmin): EdicaoDoProduto {
  return {
    slug: p.slug,
    titulo: p.titulo,
    tipo_rotulo: p.tipo_rotulo,
    tipo: p.tipo,
    ilustracao: p.ilustracao,
    categoria: p.categoria,
    subcategoria: p.subcategoria,
    descricao: p.descricao,
    linhas_previa: p.linhas_previa,
    acabamento: p.acabamento,
    paleta_padrao: p.paleta_padrao,
    selo: p.selo,
    visivel: p.visivel,
    disponibilidade: p.disponibilidade,
    previsao_texto: p.previsao_texto,
    dias_producao: p.dias_producao,
    ordem: p.ordem,
    personalizacao: p.personalizacao,
    modelo_3d: p.modelo_3d,
    opcoes: p.opcoes.map((o) => ({ ...o })),
    materiais: p.materiais,
    paletas: p.paletas,
    profissoes: p.profissoes,
    especificacoes: p.especificacoes,
  };
}

export type TipoDeOpcao = EdicaoDeOpcao['tipo'];

/** O tipo das opções do produto: o das ativas, ou o da primeira, ou tamanho. */
export function tipoDasOpcoes(opcoes: EdicaoDeOpcao[]): TipoDeOpcao {
  return (opcoes.find((o) => o.ativa) ?? opcoes[0])?.tipo ?? 'TAMANHO';
}

const NIVEIS = [
  { nivel: 'ESSENCIAL', nome: 'Essencial' },
  { nivel: 'PADRAO', nome: 'Padrão' },
  { nivel: 'PREMIUM', nome: 'Premium' },
] as const;

/** Opção vazia: os dados de produção ficam nulos até o admin preencher. */
export function opcaoVazia(tipo: TipoDeOpcao, extra: Partial<EdicaoDeOpcao> = {}): EdicaoDeOpcao {
  return {
    tipo,
    nivel: null,
    nome: '',
    descricao: null,
    medida_texto: null,
    preco_centavos: 0,
    largura_mm: null,
    altura_mm: null,
    profundidade_mm: null,
    peso_g: null,
    embalagem_largura_mm: null,
    embalagem_altura_mm: null,
    embalagem_profundidade_mm: null,
    peso_embalado_g: null,
    filamento_g: null,
    impressao_min: null,
    max_caracteres: null,
    recomendada: false,
    ativa: true,
    ...extra,
  };
}

/**
 * Troca o tipo das opções (RN-035). As do tipo anterior não somem: ficam inativas, porque os
 * pedidos antigos e os kits apontam para elas. No nível, Essencial, Padrão e Premium já vêm
 * criados (reaproveitando os que já existiam), com a Padrão recomendada.
 */
export function opcoesParaTipo(opcoes: EdicaoDeOpcao[], tipo: TipoDeOpcao): EdicaoDeOpcao[] {
  const arquivadas = opcoes.map((o) => (o.tipo === tipo ? o : { ...o, ativa: false, recomendada: false }));
  if (tipo === 'NIVEL') {
    const saida = arquivadas.filter((o) => o.tipo !== 'NIVEL');
    for (const { nivel, nome } of NIVEIS) {
      const existente = arquivadas.find((o) => o.tipo === 'NIVEL' && o.nivel === nivel);
      saida.push(existente ? { ...existente, ativa: true } : opcaoVazia('NIVEL', { nivel, nome }));
    }
    if (!saida.some((o) => o.recomendada)) {
      const padrao = saida.find((o) => o.nivel === 'PADRAO');
      if (padrao) padrao.recomendada = true;
    }
    return saida;
  }
  const tamanhos = arquivadas.filter((o) => o.tipo === 'TAMANHO');
  if (!tamanhos.length) return [...arquivadas, opcaoVazia('TAMANHO', { recomendada: true })];
  return arquivadas.map((o) => (o.tipo === 'TAMANHO' ? { ...o, ativa: true } : o));
}

/** Marca uma opção como a recomendada, desmarcando as outras: no máximo uma, por construção. */
export const recomendar = (opcoes: EdicaoDeOpcao[], indice: number) => opcoes.map((o, i) => ({ ...o, recomendada: i === indice }));

/** Troca a opção de lugar com a vizinha (setas de subir e descer). */
export function moverOpcao<T>(lista: T[], de: number, para: number): T[] {
  if (para < 0 || para >= lista.length) return lista;
  const copia = [...lista];
  const [item] = copia.splice(de, 1);
  copia.splice(para, 0, item!);
  return copia;
}

/**
 * Os caracteres aceitos no texto do cliente, como escolhas fixas. Cada uma é uma expressão regular
 * que o servidor guarda; a última é a regra geral de RN-044, sem restrição a mais (nulo).
 */
export const CARACTERES_ACEITOS: { rotulo: string; padrao: string | null }[] = [
  { rotulo: 'Minúsculas, números e . _ -', padrao: '^[a-z0-9._-]+$' },
  { rotulo: 'Letras e números', padrao: '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ]+$' },
  { rotulo: 'Letras, números e símbolos simples', padrao: null },
];
