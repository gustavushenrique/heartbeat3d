// Handlers de teste do módulo 3 (catálogo), no formato da API v1. Os dados são o próprio seed da
// API (api/db/seed/*.json): os testes de tela veem o mesmo catálogo que o banco local, sem uma
// cópia que possa divergir. As regras da vitrine (a partir de, paletas oferecidas, kits à venda)
// são repetidas aqui de forma simples, só para as telas reagirem; as de verdade são testadas na
// API, contra o banco (api/cmd/api/catalogo_test.go).
import { http, HttpResponse } from 'msw';
import type { Categoria, Cor, Kit, Montador, Paleta, Produto, ProdutoResumo, Profissao } from '@/api/endpoints';
import { opcoesDaPlaca, type OpcoesDaPlaca } from '@/features/builder/builder';
import personalizacaoSeed from '../../../../api/db/seed/personalizacao.json';
import montadorSeed from '../../../../api/db/seed/montador.json';
import categoriasSeed from '../../../../api/db/seed/categorias.json';
import profissoesSeed from '../../../../api/db/seed/profissoes.json';
import produtosSeed from '../../../../api/db/seed/produtos.json';
import kitsSeed from '../../../../api/db/seed/kits.json';

import { destaquesDeTeste } from './cupons';
import { precoNoPixDeTeste, semJurosDeTeste } from './pagamento';

const V1 = '/api/v1';

/** Id estável por posição, para o teste poder repetir o mesmo carrinho. */
const idDe = (faixa: number, n: number) => `019b0000-0000-7000-8000-${String(faixa + n).padStart(12, '0')}`;

interface OpcaoDoSeed {
  chave: string;
  tipo: string;
  nivel?: string;
  nome: string;
  descricao?: string;
  medida_texto?: string;
  preco_centavos: number;
  largura_mm?: number;
  altura_mm?: number;
  max_caracteres?: number;
  recomendada: boolean;
}

interface ProdutoDoSeed {
  slug: string;
  titulo: string;
  tipo: string;
  tipo_rotulo: string;
  ilustracao?: string;
  categoria: string;
  descricao: string;
  linhas_previa: string[];
  acabamento?: string;
  paleta_padrao: string;
  paletas: string[];
  selo?: string;
  disponibilidade: string;
  previsao_texto?: string;
  dias_producao: number;
  personalizacao: { ativa: boolean; obrigatoria: boolean; rotulo?: string; exemplo?: string; modelo?: string; padrao?: string; max_caracteres?: number };
  profissoes: string[];
  especificacoes: { rotulo: string; valor: string }[];
  materiais: { material: string; rotulo: string; dica: string; acrescimo_centavos: number }[];
  opcoes: OpcaoDoSeed[];
}

/**
 * O cadastro de personalização (módulo 4) é estado do simulador: o admin o altera por
 * src/test/handlers/personalizacao.ts, e a vitrine lê daqui. Assim o teste confere que o que o
 * admin salva chega à loja, como acontece com o banco de verdade.
 */
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function cadastroInicial() {
  const p = copia(personalizacaoSeed);
  const m = copia(montadorSeed);
  return {
    materiais: p.materiais,
    cores: p.cores.map((c, i) => ({ ...c, id: idDe(100, i) })),
    formatos: p.formatos.map((f, i) => ({ ...f, id: idDe(200, i) })),
    acabamentos: p.acabamentos.map((a, i) => ({ ...a, id: idDe(300, i) })),
    paletas: p.paletas.map((x, i) => ({ ...x, id: idDe(400, i) })),
    montador: { ...m, frases: m.frases.map((f, i) => ({ ...f, id: idDe(600, i) })) },
  };
}
export type CadastroDeTeste = ReturnType<typeof cadastroInicial>;

/** O que um teste pode mudar no catálogo (cadastro, produto fora de venda). */
interface Estado {
  cadastro: CadastroDeTeste;
  produtosForaDeVenda: Set<string>;
}
const inicial = (): Estado => ({ cadastro: cadastroInicial(), produtosForaDeVenda: new Set() });
let estado = inicial();

export function resetCatalogoDeTeste() {
  estado = inicial();
}

/** O cadastro atual, para o simulador do admin ler e alterar. */
export const cadastroDeTeste = () => estado.cadastro;

/** Tira uma cor de estoque (RN-040), como o admin faria. */
export const tirarCorDeEstoque = (slug: string) => {
  const cor = estado.cadastro.cores.find((c) => c.slug === slug);
  if (cor) cor.disponivel = false;
};
/** Inativa um produto (RN-030): some da vitrine e o link responde 404. */
export const tirarProdutoDeVenda = (slug: string) => estado.produtosForaDeVenda.add(slug);

const materiais = () => estado.cadastro.materiais.map((m) => m.slug);
const nomeDoMaterial = (slug: string) => estado.cadastro.materiais.find((m) => m.slug === slug)?.nome ?? slug;
const acabamentoDoSlug = (slug: string) => estado.cadastro.acabamentos.find((a) => a.slug === slug);
/** Os produtos do seed, com o id do simulador. O admin de produtos é o módulo 5. */
export const produtosDeTeste = (produtosSeed.produtos as ProdutoDoSeed[]).map((p, i) => ({ ...p, id: idDe(1000, i) }));
const produtos = produtosDeTeste;
let contador = 0;
const idDaOpcao = new Map(produtos.flatMap((p) => p.opcoes.map((o) => [`${p.slug}/${o.chave}`, idDe(5000, contador++)] as const)));

function cores(): Cor[] {
  return estado.cadastro.cores.map(({ id, ...c }) => {
    void id;
    return c;
  });
}

function paletas(): Paleta[] {
  const porSlug = new Map(cores().map((c) => [c.slug, c]));
  return estado.cadastro.paletas.map(({ id, ...p }) => {
    void id;
    const quatro = [p.cor_base, p.cor_texto, p.cor_destaque, p.cor_realce].map((s) => porSlug.get(s));
    // RN-038: a paleta só vale no material em que as quatro cores existem e estão disponíveis.
    const disponivel_em = materiais().filter((m) => quatro.every((c) => c?.disponivel && c.materiais.includes(m)));
    return { ...p, disponivel_em };
  });
}

const categoriaRaiz = (p: ProdutoDoSeed) => p.categoria.split('/')[0]!;
const subcategoria = (p: ProdutoDoSeed) => p.categoria.split('/')[1] ?? null;
const aVenda = () => produtos.filter((p) => !estado.produtosForaDeVenda.has(p.slug));

function oferecidas(p: ProdutoDoSeed) {
  const porSlug = new Map(paletas().map((x) => [x.slug, x]));
  const doProduto = p.materiais.map((m) => m.material);
  return p.paletas
    .map((slug) => porSlug.get(slug))
    .filter((x): x is Paleta => !!x && (subcategoria(p) !== 'porta' || x.permitida_em_porta))
    .map((x) => ({ slug: x.slug, materiais: x.disponivel_em.filter((m) => doProduto.includes(m)) }))
    .filter((x) => x.materiais.length > 0);
}

function card(p: (typeof produtos)[number]): ProdutoResumo {
  const paletasDoCard = oferecidas(p).map((x) => x.slug);
  const acabamento = p.acabamento ? acabamentoDoSlug(p.acabamento) : undefined;
  // RN-054: a opção mais barata mais o menor acréscimo de material.
  const preco = Math.min(...p.opcoes.map((o) => o.preco_centavos)) + Math.min(...p.materiais.map((m) => m.acrescimo_centavos));
  return {
    id: p.id,
    slug: p.slug,
    titulo: p.titulo,
    tipo: p.tipo as ProdutoResumo['tipo'],
    tipo_rotulo: p.tipo_rotulo,
    categoria: categoriaRaiz(p),
    subcategoria: subcategoria(p),
    linhas_previa: p.linhas_previa,
    ilustracao: p.ilustracao ?? null,
    acabamento: acabamento ? { slug: acabamento.slug, nome: acabamento.nome } : null,
    paleta_padrao: paletasDoCard.includes(p.paleta_padrao) ? p.paleta_padrao : (paletasDoCard[0] ?? p.paleta_padrao),
    paletas: paletasDoCard,
    preco_a_partir_de_centavos: preco,
    preco_pix_a_partir_de_centavos: precoNoPixDeTeste(preco),
    quantidade_opcoes: p.opcoes.length,
    disponibilidade: p.disponibilidade as ProdutoResumo['disponibilidade'],
    previsao_texto: p.previsao_texto ?? null,
    selo: p.selo ?? null,
    profissoes: p.profissoes,
  };
}

function detalhe(p: (typeof produtos)[number]): Produto {
  const pz = p.personalizacao;
  return {
    ...card(p),
    descricao: p.descricao,
    dias_producao: p.dias_producao,
    opcoes: p.opcoes.map((o) => ({
      id: idDaOpcao.get(`${p.slug}/${o.chave}`)!,
      tipo: o.tipo as 'TAMANHO' | 'NIVEL',
      nivel: (o.nivel ?? null) as Produto['opcoes'][number]['nivel'],
      nome: o.nome,
      descricao: o.descricao ?? null,
      medida_texto: o.medida_texto ?? null,
      preco_centavos: o.preco_centavos,
      preco_pix_centavos: precoNoPixDeTeste(o.preco_centavos),
      parcelas_sem_juros: semJurosDeTeste(o.preco_centavos),
      largura_mm: o.largura_mm ?? null,
      altura_mm: o.altura_mm ?? null,
      max_caracteres: o.max_caracteres ?? null,
      recomendada: o.recomendada,
    })),
    materiais: p.materiais.map((m, i) => ({
      slug: m.material,
      nome: nomeDoMaterial(m.material),
      rotulo: m.rotulo,
      dica: m.dica,
      acrescimo_centavos: m.acrescimo_centavos,
      padrao: i === 0,
    })),
    paletas_oferecidas: oferecidas(p),
    especificacoes: p.especificacoes,
    cupons_destaque: destaquesDeTeste(),
    personalizacao: {
      ativa: pz.ativa,
      obrigatoria: pz.obrigatoria,
      rotulo: pz.rotulo ?? null,
      exemplo: pz.exemplo ?? null,
      modelo: pz.modelo ?? null,
      padrao: pz.padrao ?? null,
      max_caracteres: pz.max_caracteres ?? null,
    },
  };
}

function categorias(): Categoria[] {
  const vitrine = aVenda();
  return categoriasSeed.categorias.map((c) => {
    const subcategorias = c.subcategorias.map((s) => ({ ...s, quantidade_produtos: vitrine.filter((p) => p.categoria === `${c.slug}/${s.slug}`).length }));
    return {
      slug: c.slug,
      nome: c.nome,
      nome_curto: c.nome_curto,
      titulo: c.titulo,
      comando: c.comando,
      descricao: c.descricao,
      quantidade_produtos: vitrine.filter((p) => categoriaRaiz(p) === c.slug).length,
      subcategorias,
    };
  });
}

function profissoes(): Profissao[] {
  return profissoesSeed.profissoes
    .map((p) => ({ ...p, descricao: null, quantidade_produtos: aVenda().filter((x) => x.profissoes.includes(p.slug)).length }))
    .filter((p) => p.quantidade_produtos > 0);
}

function montador(): Montador {
  const disponiveis = new Set(cores().filter((c) => c.disponivel).map((c) => c.slug));
  const m = estado.cadastro.montador;
  return {
    preco_base_centavos: m.preco_base_centavos,
    dias_producao: m.dias_producao,
    frase_propria: m.frase_propria,
    formatos: estado.cadastro.formatos
      .filter((f) => f.disponivel)
      .map((f) => ({ slug: f.slug, nome: f.nome, largura_mm: f.largura_mm, altura_mm: f.altura_mm, arredondado: f.arredondado, max_linhas: f.max_linhas, max_caracteres_linha: f.max_caracteres_linha, acrescimo_centavos: f.acrescimo_centavos })),
    acabamentos: estado.cadastro.acabamentos.filter((a) => a.disponivel).map((a) => ({ slug: a.slug, nome: a.nome, dica: a.dica, acrescimo_centavos: a.acrescimo_centavos })),
    materiais: m.materiais.map((x) => ({ slug: x.material, nome: nomeDoMaterial(x.material), rotulo: x.rotulo, dica: x.dica, acrescimo_centavos: x.acrescimo_centavos })),
    frases: m.frases.map((f) => ({ slug: f.slug, grupo: f.grupo, linhas: f.linhas })),
    padroes: { ...m.padroes, cor_base: disponiveis.has(m.padroes.cor_base) ? m.padroes.cor_base : [...disponiveis][0]! },
  };
}

function kits(): Kit[] {
  const vitrine = new Map(aVenda().map((p) => [p.slug, p]));
  return kitsSeed.kits
    .filter((k) => k.itens.every((i) => vitrine.get(i.produto)?.disponibilidade === 'DISPONIVEL'))
    .map((k, n) => {
      const itens = k.itens.map((i) => {
        const p = vitrine.get(i.produto)!;
        const o = p.opcoes.find((x) => x.chave === i.opcao)!;
        const acabamento = p.acabamento ? acabamentoDoSlug(p.acabamento) : undefined;
        return {
          produto_id: p.id,
          produto_slug: p.slug,
          titulo: p.titulo,
          tipo: p.tipo as Kit['itens'][number]['tipo'],
          ilustracao: p.ilustracao ?? null,
          linhas_previa: p.linhas_previa,
          acabamento: acabamento ? { slug: acabamento.slug, nome: acabamento.nome } : null,
          opcao_id: idDaOpcao.get(`${p.slug}/${o.chave}`)!,
          opcao_tipo: o.tipo as 'TAMANHO' | 'NIVEL',
          opcao_nome: o.nome,
          quantidade: i.quantidade,
          preco: (o.preco_centavos + Math.min(...p.materiais.map((m) => m.acrescimo_centavos))) * i.quantidade,
        };
      });
      const avulso = itens.reduce((s, i) => s + i.preco, 0);
      return {
        id: idDe(9000, n),
        slug: k.slug,
        titulo: k.titulo,
        chamada: k.chamada,
        descricao: k.descricao,
        preco_centavos: k.preco_centavos,
        preco_pix_centavos: precoNoPixDeTeste(k.preco_centavos),
        parcelas_sem_juros: semJurosDeTeste(k.preco_centavos),
        preco_avulso_centavos: avulso,
        economia_centavos: Math.max(avulso - k.preco_centavos, 0),
        dias_producao: k.dias_producao,
        paleta_padrao: k.paleta_padrao,
        paletas: k.paletas,
        // O preço de cada peça só serve para a soma avulsa: o contrato não o expõe.
        itens: itens.map((i) => {
          const { preco, ...item } = i;
          void preco;
          return item;
        }),
      };
    });
}

/** As opções do montador como a tela as recebe (GET /montador + GET /cores), para testes de regra. */
export const opcoesDaPlacaDeTeste = (): OpcoesDaPlaca => opcoesDaPlaca(montador(), cores());

/** Produto à venda dono da opção, como a vitrine o lê; fora de venda é undefined (RN-071). */
export const produtoDaOpcaoDeTeste = (opcaoId: string): Produto | undefined => {
  const p = aVenda().find((x) => x.opcoes.some((o) => idDaOpcao.get(`${x.slug}/${o.chave}`) === opcaoId));
  return p ? detalhe(p) : undefined;
};

/** Kits à venda, como GET /kits responde. */
export const kitsDeTeste = (): Kit[] => kits();

/** Produto do simulador, como GET /produtos/:slug responde. */
export const produtoDeTeste = (slug: string): Produto => detalhe(produtos.find((p) => p.slug === slug)!);

/** O card do produto, se ele está à venda: é o que o banner mostra na home (RN-172). */
export const cardDeTeste = (slug: string): ProdutoResumo | undefined => {
  const p = aVenda().find((x) => x.slug === slug);
  return p ? card(p) : undefined;
};

function ok(data: unknown) {
  return HttpResponse.json({ success: true, message: 'ok', data, error: null });
}

function falha(status: number, error: string, message: string, campos?: Record<string, string>) {
  return HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const catalogoDeTeste = [
  http.get(`${V1}/categorias`, () => ok({ itens: categorias() })),
  http.get(`${V1}/cores`, () => ok({ itens: cores() })),
  http.get(`${V1}/paletas`, () => ok({ itens: paletas() })),
  http.get(`${V1}/profissoes`, () => ok({ itens: profissoes() })),
  http.get(`${V1}/montador`, () => ok(montador())),
  http.get(`${V1}/kits`, () => ok({ itens: kits() })),
  http.get(`${V1}/kits/:slug`, ({ params }) => {
    const k = kits().find((x) => x.slug === params.slug);
    return k ? ok(k) : falha(404, 'ERR_KIT_NAO_ENCONTRADO', 'Kit não encontrado');
  }),

  http.get(`${V1}/produtos`, ({ request }) => {
    const q = new URL(request.url).searchParams;
    const busca = q.get('busca')?.trim().replace(/\s+/g, ' ');
    if (busca !== undefined && (busca.length < 2 || busca.length > 60)) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', { busca: 'Digite de 2 a 60 caracteres' });
    const categoria = q.get('categoria');
    const sub = q.get('subcategoria');
    const profissao = q.get('profissao');
    const lista = aVenda().filter(
      (p) =>
        (!categoria || categoriaRaiz(p) === categoria) &&
        (!sub || subcategoria(p) === sub) &&
        (!profissao || p.profissoes.includes(profissao)) &&
        (!busca || semAcento([p.titulo, p.tipo_rotulo, ...p.linhas_previa].join(' ')).includes(semAcento(busca))),
    );
    return ok({ itens: lista.map(card) });
  }),

  http.get(`${V1}/produtos/:slug`, ({ params }) => {
    const p = aVenda().find((x) => x.slug === params.slug);
    return p ? ok(detalhe(p)) : falha(404, 'ERR_PRODUTO_NAO_ENCONTRADO', 'Produto não encontrado');
  }),
];
