// Handlers de teste do módulo 4 (admin de personalização), no formato da API v1. Alteram o mesmo
// cadastro que o simulador do catálogo lê (src/test/handlers/catalogo.ts): o que o admin salva
// aparece na vitrine e no montador, como no banco. As regras são repetidas de forma simples, só
// para as telas reagirem; as de verdade são testadas na API, contra o banco
// (api/cmd/api/personalizacao_test.go).
import { http, HttpResponse } from 'msw';
import type {
  AcabamentoDoAdmin,
  CorDoAdmin,
  EdicaoDeAcabamento,
  EdicaoDeCor,
  EdicaoDeFormato,
  EdicaoDePaleta,
  EdicaoDoMontador,
  FormatoDoAdmin,
  MontadorDoAdmin,
  PaletaDoAdmin,
  UsoNoCatalogo,
} from '@/api/endpoints';
import kitsSeed from '../../../../api/db/seed/kits.json';
import { contaDoToken } from './acesso';
import { cadastroDeTeste, produtosDeTeste, type CadastroDeTeste } from './catalogo';

const ADMIN = '/api/v1/admin';

function ok(data: unknown, status = 200) {
  return HttpResponse.json({ success: true, message: 'ok', data, error: null }, { status });
}

function falha(status: number, error: string, message: string, campos?: Record<string, string>) {
  return HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });
}

const invalido = (campos: Record<string, string>) => falha(422, 'ERR_VALIDACAO', 'Dados inválidos', campos);
const naoEncontrado = () => falha(404, 'ERR_REGISTRO_NAO_ENCONTRADO', 'Registro não encontrado');

/** RN-014: só o admin chega ao cadastro. */
function semAcesso(request: Request) {
  const conta = contaDoToken(request);
  if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
  if (conta.papel !== 'ADMIN') return falha(403, 'ERR_SEM_PERMISSAO', 'Você não tem permissão para acessar esta área');
  return undefined;
}

/** RN-048: o slug sai do nome, sem acento, em minúsculas, com hífen. */
const gerarSlug = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

let proximo = 0;
const novoId = () => `019b0000-0000-7000-9000-${String(++proximo).padStart(12, '0')}`;

function exigirNome(campos: Record<string, string>, nome: string, maximo = 40) {
  const n = [...nome.trim()].length;
  if (n === 0) campos.nome = 'Campo obrigatório';
  else if (n > maximo) campos.nome = `No máximo ${maximo} caracteres`;
}

const faixa = (campos: Record<string, string>, campo: string, valor: number, min: number, max: number, mensagem: string) => {
  if (!(valor >= min && valor <= max)) campos[campo] = mensagem;
};

/** Onde o item está em uso, na frase que a API devolve no 409 (RN-041, RN-049). */
function emUso(oQue: string, uso: UsoNoCatalogo, oQueFazer: string) {
  const partes: string[] = [];
  if (uso.paletas.length) partes.push(`nas paletas ${uso.paletas.join(', ')}`);
  if (uso.produtos) partes.push(`em ${uso.produtos} produto(s)`);
  if (uso.kits) partes.push(`em ${uso.kits} kit(s)`);
  if (uso.montador) partes.push('como padrão do montador');
  return falha(409, 'ERR_EM_USO', `${oQue} está em uso ${partes.join(', ')}. ${oQueFazer}`);
}
const marqueIndisponivel = 'Marque como indisponível em vez de excluir.';
const emUsoDe = (uso: UsoNoCatalogo) => uso.paletas.length > 0 || uso.produtos > 0 || uso.kits > 0 || uso.montador;
const semUso = (): UsoNoCatalogo => ({ paletas: [], produtos: 0, kits: 0, montador: false, produtos_em_uso: [], kits_em_uso: [] });

// ---------- Uso ----------

function usoDaCor(c: CadastroDeTeste, slug: string): UsoNoCatalogo {
  const p = c.montador.padroes;
  return {
    ...semUso(),
    paletas: c.paletas.filter((x) => [x.cor_base, x.cor_texto, x.cor_destaque, x.cor_realce].includes(slug)).map((x) => x.nome),
    montador: [p.cor_base, p.cor_texto, p.cor_destaque].includes(slug),
  };
}

const usoDoFormato = (c: CadastroDeTeste, slug: string): UsoNoCatalogo => ({ ...semUso(), montador: c.montador.padroes.formato === slug });

/** Os produtos e kits pelo nome, como a API devolve para o diálogo de exclusão. */
const pelosNomes = <T extends { titulo: string }>(lista: T[], id: (x: T) => string) => lista.map((x) => ({ id: id(x), titulo: x.titulo })).sort((a, b) => a.titulo.localeCompare(b.titulo));

function usoDoAcabamento(c: CadastroDeTeste, slug: string): UsoNoCatalogo {
  const produtos = produtosDeTeste.filter((p) => p.acabamento === slug);
  return { ...semUso(), produtos: produtos.length, produtos_em_uso: pelosNomes(produtos, (p) => p.id), montador: c.montador.padroes.acabamento === slug };
}

function usoDaPaleta(slug: string): UsoNoCatalogo {
  const produtos = produtosDeTeste.filter((p) => p.paletas.includes(slug) || p.paleta_padrao === slug);
  const kits = kitsSeed.kits.filter((k) => k.paletas.includes(slug) || k.paleta_padrao === slug);
  return {
    ...semUso(),
    produtos: produtos.length,
    kits: kits.length,
    produtos_em_uso: pelosNomes(produtos, (p) => p.id),
    kits_em_uso: pelosNomes(kits, (k) => k.slug),
  };
}

// ---------- Leitura ----------

const corDoAdmin = (c: CadastroDeTeste, x: CadastroDeTeste['cores'][number]): CorDoAdmin => ({ ...x, uso: usoDaCor(c, x.slug) });
const formatoDoAdmin = (c: CadastroDeTeste, x: CadastroDeTeste['formatos'][number]): FormatoDoAdmin => ({ ...x, uso: usoDoFormato(c, x.slug) });
const acabamentoDoAdmin = (c: CadastroDeTeste, x: CadastroDeTeste['acabamentos'][number]): AcabamentoDoAdmin => ({ ...x, uso: usoDoAcabamento(c, x.slug) });
const paletaDoAdmin = (x: CadastroDeTeste['paletas'][number]): PaletaDoAdmin => ({ ...x, uso: usoDaPaleta(x.slug) });

function montadorDoAdmin(c: CadastroDeTeste): MontadorDoAdmin {
  const m = c.montador;
  const nome = (slug: string) => c.materiais.find((x) => x.slug === slug)?.nome ?? slug;
  return {
    preco_base_centavos: m.preco_base_centavos,
    dias_producao: m.dias_producao,
    frase_propria: m.frase_propria,
    padroes: m.padroes,
    materiais: m.materiais.map((x) => ({ slug: x.material, nome: nome(x.material), rotulo: x.rotulo, dica: x.dica, acrescimo_centavos: x.acrescimo_centavos })),
    frases: m.frases.map((f) => ({ id: f.id, slug: f.slug, grupo: f.grupo, linhas: f.linhas })),
  };
}

// ---------- Validação ----------

function validarCor(c: CadastroDeTeste, d: EdicaoDeCor) {
  const campos: Record<string, string> = {};
  exigirNome(campos, d.nome);
  if (!/^#[0-9a-f]{6}$/i.test(d.hex)) campos.hex = 'Use o formato #rrggbb';
  if (!d.materiais?.length) campos.materiais = 'Marque pelo menos um material';
  else {
    const desconhecido = d.materiais.find((m) => !c.materiais.some((x) => x.slug === m));
    if (desconhecido) campos.materiais = `Material desconhecido: ${desconhecido}`;
  }
  return campos;
}

function validarFormato(d: EdicaoDeFormato) {
  const campos: Record<string, string> = {};
  exigirNome(campos, d.nome);
  faixa(campos, 'largura_mm', d.largura_mm, 10, 300, 'De 1 a 30 cm');
  faixa(campos, 'altura_mm', d.altura_mm, 10, 300, 'De 1 a 30 cm');
  faixa(campos, 'max_linhas', d.max_linhas, 1, 6, 'De 1 a 6 linhas');
  faixa(campos, 'max_caracteres_linha', d.max_caracteres_linha, 4, 40, 'De 4 a 40 caracteres');
  faixa(campos, 'acrescimo_centavos', d.acrescimo_centavos ?? 0, -100_000, 100_000, 'Acréscimo fora do limite (até R$ 1.000,00)');
  return campos;
}

function validarAcabamento(d: EdicaoDeAcabamento) {
  const campos: Record<string, string> = {};
  exigirNome(campos, d.nome, 60);
  if (!d.dica.trim()) campos.dica = 'Campo obrigatório';
  faixa(campos, 'acrescimo_centavos', d.acrescimo_centavos ?? 0, 0, 100_000, 'De R$ 0,00 a R$ 1.000,00');
  return campos;
}

function validarPaleta(c: CadastroDeTeste, d: EdicaoDePaleta) {
  const campos: Record<string, string> = {};
  exigirNome(campos, d.nome);
  for (const campo of ['cor_base', 'cor_texto', 'cor_destaque', 'cor_realce'] as const) {
    if (!d[campo]) campos[campo] = 'Escolha uma cor';
    else if (!c.cores.some((x) => x.slug === d[campo])) campos[campo] = 'Cor desconhecida';
  }
  // RN-042: texto da cor da base some.
  if (d.cor_texto && d.cor_texto === d.cor_base) campos.cor_texto = 'O texto precisa ser de outra cor que a base';
  return campos;
}

function validarMontador(c: CadastroDeTeste, d: EdicaoDoMontador) {
  const campos: Record<string, string> = {};
  faixa(campos, 'preco_base_centavos', d.preco_base_centavos, 1, 1_000_000, 'De R$ 0,01 a R$ 10.000,00');
  faixa(campos, 'dias_producao', d.dias_producao, 1, 60, 'De 1 a 60 dias');
  faixa(campos, 'frase_propria.max_linhas', d.frase_propria.max_linhas, 1, 6, 'De 1 a 6 linhas');
  faixa(campos, 'frase_propria.max_caracteres', d.frase_propria.max_caracteres, 4, 40, 'De 4 a 40 caracteres');
  if (!d.materiais.length) campos.materiais = 'Ofereça pelo menos um material';
  d.materiais.forEach((m, i) => {
    if (!c.materiais.some((x) => x.slug === m.material)) campos[`materiais[${i}].material`] = 'Material desconhecido';
    if (!m.rotulo.trim()) campos[`materiais[${i}].rotulo`] = 'Campo obrigatório';
    if (!m.dica.trim()) campos[`materiais[${i}].dica`] = 'Campo obrigatório';
  });
  if (!d.frases.length) campos.frases = 'Ofereça pelo menos uma frase';
  d.frases.forEach((f, i) => {
    if (!f.grupo.trim()) campos[`frases[${i}].grupo`] = 'Campo obrigatório';
    if (!f.linhas.length || f.linhas.length > 6) campos[`frases[${i}].linhas`] = 'De 1 a 6 linhas';
  });
  const p = d.padroes;
  if (!c.formatos.some((f) => f.slug === p.formato && f.disponivel)) campos['padroes.formato'] = 'Escolha um formato disponível';
  if (!c.acabamentos.some((a) => a.slug === p.acabamento && a.disponivel)) campos['padroes.acabamento'] = 'Escolha um acabamento disponível';
  if (!d.materiais.some((m) => m.material === p.material)) campos['padroes.material'] = 'Escolha um dos materiais oferecidos no montador';
  // RN-043: as cores padrão existem e estão disponíveis no material padrão.
  for (const campo of ['cor_base', 'cor_texto', 'cor_destaque'] as const) {
    const cor = c.cores.find((x) => x.slug === p[campo]);
    if (!cor?.disponivel || !cor.materiais.includes(p.material)) campos[`padroes.${campo}`] = 'Escolha uma cor disponível no material padrão';
  }
  if (p.cor_texto && p.cor_texto === p.cor_base) campos['padroes.cor_texto'] = 'O texto precisa ser de outra cor que a base';
  return campos;
}

// ---------- Cadastros ----------

type Lista = 'cores' | 'formatos' | 'acabamentos' | 'paletas';

/**
 * Monta as quatro rotas de um cadastro. O slug sai do nome na criação e não muda mais (RN-048);
 * repetido, responde 409 no campo nome.
 */
function rotasDo<Edicao extends { nome: string }>(
  lista: Lista,
  config: {
    validar: (c: CadastroDeTeste, d: Edicao) => Record<string, string>;
    paraAdmin: (c: CadastroDeTeste, x: CadastroDeTeste[Lista][number]) => unknown;
    novo: (d: Edicao) => Record<string, unknown>;
    uso: (c: CadastroDeTeste, slug: string) => UsoNoCatalogo;
    oQue: string;
    oQueFazer: string;
  },
) {
  const itens = (c: CadastroDeTeste) => c[lista] as CadastroDeTeste[Lista][number][];
  return [
    http.get(`${ADMIN}/${lista}`, ({ request }) => {
      const negado = semAcesso(request);
      if (negado) return negado;
      const c = cadastroDeTeste();
      return ok({ itens: itens(c).map((x) => config.paraAdmin(c, x)) });
    }),
    http.post(`${ADMIN}/${lista}`, async ({ request }) => {
      const negado = semAcesso(request);
      if (negado) return negado;
      const c = cadastroDeTeste();
      const d = (await request.json()) as Edicao;
      const campos = config.validar(c, d);
      if (Object.keys(campos).length) return invalido(campos);
      const slug = gerarSlug(d.nome);
      if (!slug) return invalido({ nome: 'Use letras ou números no nome' });
      if (itens(c).some((x) => x.slug === slug)) return falha(409, 'ERR_SLUG_EM_USO', 'Já existe um item com esse nome', { nome: 'Já existe um item com esse nome' });
      const item = { ...config.novo(d), id: novoId(), slug } as unknown as CadastroDeTeste[Lista][number];
      itens(c).push(item);
      return ok(config.paraAdmin(c, item), 201);
    }),
    http.put(`${ADMIN}/${lista}/:id`, async ({ request, params }) => {
      const negado = semAcesso(request);
      if (negado) return negado;
      const c = cadastroDeTeste();
      const item = itens(c).find((x) => x.id === params.id);
      if (!item) return naoEncontrado();
      const d = (await request.json()) as Edicao;
      const campos = config.validar(c, d);
      if (Object.keys(campos).length) return invalido(campos);
      Object.assign(item, config.novo(d));
      return ok(config.paraAdmin(c, item));
    }),
    http.delete(`${ADMIN}/${lista}/:id`, ({ request, params }) => {
      const negado = semAcesso(request);
      if (negado) return negado;
      const c = cadastroDeTeste();
      const i = itens(c).findIndex((x) => x.id === params.id);
      if (i < 0) return naoEncontrado();
      const uso = config.uso(c, itens(c)[i]!.slug);
      if (emUsoDe(uso)) return emUso(config.oQue, uso, config.oQueFazer);
      itens(c).splice(i, 1);
      return ok(null);
    }),
  ];
}

export const personalizacaoDeTeste = [
  ...rotasDo<EdicaoDeCor>('cores', {
    validar: validarCor,
    paraAdmin: (c, x) => corDoAdmin(c, x as CadastroDeTeste['cores'][number]),
    novo: (d) => ({ nome: d.nome.trim(), hex: d.hex.toLowerCase(), materiais: d.materiais, disponivel: d.disponivel ?? true }),
    uso: usoDaCor,
    oQue: 'Esta cor',
    oQueFazer: marqueIndisponivel,
  }),
  ...rotasDo<EdicaoDeFormato>('formatos', {
    validar: (_c, d) => validarFormato(d),
    paraAdmin: (c, x) => formatoDoAdmin(c, x as CadastroDeTeste['formatos'][number]),
    novo: (d) => ({
      nome: d.nome.trim(),
      largura_mm: d.largura_mm,
      altura_mm: d.altura_mm,
      arredondado: d.arredondado ?? false,
      max_linhas: d.max_linhas,
      max_caracteres_linha: d.max_caracteres_linha,
      acrescimo_centavos: d.acrescimo_centavos ?? 0,
      disponivel: d.disponivel ?? true,
    }),
    uso: usoDoFormato,
    oQue: 'Este formato',
    oQueFazer: marqueIndisponivel,
  }),
  ...rotasDo<EdicaoDeAcabamento>('acabamentos', {
    validar: (_c, d) => validarAcabamento(d),
    paraAdmin: (c, x) => acabamentoDoAdmin(c, x as CadastroDeTeste['acabamentos'][number]),
    novo: (d) => ({ nome: d.nome.trim(), dica: d.dica.trim(), acrescimo_centavos: d.acrescimo_centavos ?? 0, disponivel: d.disponivel ?? true }),
    uso: usoDoAcabamento,
    oQue: 'Este acabamento',
    oQueFazer: marqueIndisponivel,
  }),
  ...rotasDo<EdicaoDePaleta>('paletas', {
    validar: validarPaleta,
    paraAdmin: (_c, x) => paletaDoAdmin(x as CadastroDeTeste['paletas'][number]),
    novo: (d) => ({
      nome: d.nome.trim(),
      cor_base: d.cor_base,
      cor_texto: d.cor_texto,
      cor_destaque: d.cor_destaque,
      cor_realce: d.cor_realce,
      permitida_em_porta: d.permitida_em_porta ?? false,
    }),
    uso: (_c, slug) => usoDaPaleta(slug),
    oQue: 'Esta paleta',
    oQueFazer: 'Tire a paleta dos produtos e kits antes de excluir.',
  }),

  http.get(`${ADMIN}/montador`, ({ request }) => semAcesso(request) ?? ok(montadorDoAdmin(cadastroDeTeste()))),
  http.put(`${ADMIN}/montador`, async ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const c = cadastroDeTeste();
    const d = (await request.json()) as EdicaoDoMontador;
    const frases = d.frases.map((f) => ({ ...f, grupo: f.grupo.trim(), linhas: f.linhas.map((l) => l.trim()) }));
    const campos = validarMontador(c, { ...d, frases });
    // A frase padrão é conferida contra a lista que fica depois de salvar.
    const slugs = new Map(c.montador.frases.map((f) => [f.id, f.slug]));
    const usados = new Set(c.montador.frases.map((f) => f.slug));
    const novas = frases.map((f) => {
      if (f.id && slugs.has(f.id)) return { id: f.id, slug: slugs.get(f.id)!, grupo: f.grupo, linhas: f.linhas };
      // RN-048: a frase nova ganha o slug do texto, com -2, -3… se já houver um igual.
      const base = gerarSlug(f.linhas.join(' ')).slice(0, 40).replace(/-+$/, '') || 'frase';
      let slug = base;
      for (let n = 2; usados.has(slug); n++) slug = `${base}-${n}`;
      usados.add(slug);
      return { id: novoId(), slug, grupo: f.grupo, linhas: f.linhas };
    });
    if (!novas.some((f) => f.slug === d.padroes.frase)) campos['padroes.frase'] = 'Escolha uma das frases da lista';
    if (Object.keys(campos).length) return invalido(campos);
    c.montador = {
      ...c.montador,
      preco_base_centavos: d.preco_base_centavos,
      dias_producao: d.dias_producao,
      frase_propria: d.frase_propria,
      padroes: d.padroes,
      materiais: d.materiais.map((m) => ({ material: m.material, rotulo: m.rotulo, dica: m.dica, acrescimo_centavos: m.acrescimo_centavos ?? 0 })),
      frases: novas,
    };
    return ok(montadorDoAdmin(c));
  }),
];
