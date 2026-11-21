// Handlers de teste do módulo 5 (admin de produtos, kits e profissões), no formato da API v1. Os
// dados nascem do seed da API (api/db/seed/*.json), como no simulador do catálogo. As regras são
// repetidas de forma simples, só para as telas reagirem: a conferência de publicação usa a mesma
// função do front, e as regras de verdade são testadas na API, contra o banco
// (api/cmd/api/produtos_test.go).
import { http, HttpResponse } from 'msw';
import type {
  EdicaoDeProfissao,
  EdicaoDoKit,
  EdicaoDoProduto,
  ItemDoKitDoAdmin,
  KitDoAdmin,
  NovoProduto,
  OpcaoDoAdmin,
  ProdutoDoAdmin,
  ProdutoNaLista,
  ProfissaoDoAdmin,
} from '@/api/endpoints';
import { pendenciasParaPublicar, opcaoVazia, edicaoDoProduto } from '@/features/admin/produtos/regras';
import kitsSeed from '../../../../api/db/seed/kits.json';
import profissoesSeed from '../../../../api/db/seed/profissoes.json';
import { contaDoToken } from './acesso';
import { cadastroDeTeste, produtosDeTeste } from './catalogo';

const ADMIN = '/api/v1/admin';
const AGORA = '2026-11-17T12:00:00Z';

function ok(data: unknown, status = 200) {
  return HttpResponse.json({ success: true, message: 'ok', data, error: null }, { status });
}
function falha(status: number, error: string, message: string, campos?: Record<string, string>) {
  return HttpResponse.json({ success: false, message, data: campos ? { campos } : null, error }, { status });
}
const naoEncontrado = () => falha(404, 'ERR_REGISTRO_NAO_ENCONTRADO', 'Registro não encontrado');

function semAcesso(request: Request) {
  const conta = contaDoToken(request);
  if (!conta) return falha(401, 'ERR_NAO_AUTENTICADO', 'Entre na sua conta para continuar');
  if (conta.papel !== 'ADMIN') return falha(403, 'ERR_SEM_PERMISSAO', 'Você não tem permissão para acessar esta área');
  return undefined;
}

let proximo = 0;
const novoId = () => `019b0000-0000-7000-a000-${String(++proximo).padStart(12, '0')}`;
const gerarSlug = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

interface Estado {
  produtos: ProdutoDoAdmin[];
  /** "slug/chave" → id da opção, para montar os kits do seed. */
  opcaoDoSeed: Map<string, string>;
  kits: { id: string; slug: string; edicao: EdicaoDoKit }[];
  profissoes: (ProfissaoDoAdmin & { excluida?: boolean })[];
  /** Produtos marcados como já vendidos, para o teste do "excluir não aparece" (RN-039). */
  vendidos: Set<string>;
}

function inicial(): Estado {
  const opcaoDoSeed = new Map<string, string>();
  const produtos = produtosDeTeste.map((p): ProdutoDoAdmin => {
    const [categoria, subcategoria] = p.categoria.split('/');
    const opcoes: OpcaoDoAdmin[] = p.opcoes.map((o) => {
      const id = novoId();
      opcaoDoSeed.set(`${p.slug}/${o.chave}`, id);
      return {
        ...(opcaoVazia(o.tipo as 'TAMANHO' | 'NIVEL') as Omit<OpcaoDoAdmin, 'id'>),
        id,
        nivel: (o.nivel ?? null) as OpcaoDoAdmin['nivel'],
        nome: o.nome,
        descricao: o.descricao ?? null,
        medida_texto: o.medida_texto ?? null,
        preco_centavos: o.preco_centavos,
        largura_mm: o.largura_mm ?? null,
        altura_mm: o.altura_mm ?? null,
        max_caracteres: o.max_caracteres ?? null,
        recomendada: o.recomendada,
      };
    });
    const pz = p.personalizacao;
    // As contas da leitura (preço, pendências, kits) são feitas por completar() a cada resposta.
    return {
      id: p.id,
      slug: p.slug,
      slug_travado: true,
      titulo: p.titulo,
      tipo_rotulo: p.tipo_rotulo,
      tipo: p.tipo as ProdutoDoAdmin['tipo'],
      ilustracao: p.ilustracao ?? null,
      categoria: categoria!,
      subcategoria: subcategoria ?? null,
      descricao: p.descricao,
      linhas_previa: p.linhas_previa,
      acabamento: p.acabamento ?? null,
      paleta_padrao: p.paleta_padrao,
      selo: p.selo ?? null,
      status: 'ATIVO',
      visivel: true,
      disponibilidade: p.disponibilidade as ProdutoDoAdmin['disponibilidade'],
      previsao_texto: p.previsao_texto ?? null,
      dias_producao: p.dias_producao,
      ordem: 0,
      personalizacao: {
        ativa: pz.ativa,
        obrigatoria: pz.obrigatoria,
        rotulo: pz.rotulo ?? null,
        exemplo: pz.exemplo ?? null,
        modelo: pz.modelo ?? null,
        padrao: pz.padrao ?? null,
        max_caracteres: pz.max_caracteres ?? null,
      },
      modelo_3d: { origem: null, licenca: null, url: null },
      opcoes,
      materiais: p.materiais.map((m, i) => ({ ...m, padrao: i === 0 })),
      paletas: p.paletas,
      profissoes: p.profissoes,
      especificacoes: p.especificacoes,
      preco_a_partir_de_centavos: 0,
      pendencias: {},
      kits: [],
      pode_excluir: true,
      publicado_em: AGORA,
      atualizado_em: AGORA,
    };
  });
  const kits = kitsSeed.kits.map((k) => ({
    id: novoId(),
    slug: k.slug,
    edicao: {
      titulo: k.titulo,
      chamada: k.chamada,
      descricao: k.descricao,
      preco_centavos: k.preco_centavos,
      dias_producao: k.dias_producao,
      paleta_padrao: k.paleta_padrao,
      paletas: k.paletas,
      status: 'ATIVO' as const,
      visivel: true,
      ordem: 0,
      itens: k.itens.map((i) => ({
        opcao_id: opcaoDoSeed.get(`${i.produto}/${i.opcao}`)!,
        quantidade: i.quantidade,
      })),
    },
  }));
  const profissoes = profissoesSeed.profissoes.map((p, i) => ({
    id: novoId(),
    slug: p.slug,
    nome: p.nome,
    descricao: null,
    ordem: i,
    ativa: true,
    quantidade_produtos: 0,
    produtos_em_uso: [],
  }));
  return { produtos, opcaoDoSeed, kits, profissoes, vendidos: new Set() };
}

let estado: Estado = inicial();
export function resetProdutosDeTeste() {
  estado = inicial();
}
/** Marca o produto como já vendido: o editor deixa de oferecer a exclusão (RN-039). */
export const venderProdutoDeTeste = (slug: string) => estado.vendidos.add(slug);

/** O que a API calcula na leitura: preço "a partir de" (RN-054), pendências (RN-033), kits e exclusão. */
function completar(p: ProdutoDoAdmin): ProdutoDoAdmin {
  const ativas = p.opcoes.filter((o) => o.ativa && o.preco_centavos > 0);
  const preco = ativas.length && p.materiais.length ? Math.min(...ativas.map((o) => o.preco_centavos)) + Math.min(...p.materiais.map((m) => m.acrescimo_centavos)) : 0;
  const ids = new Set(p.opcoes.map((o) => o.id));
  const kits = estado.kits
    .filter((k) => k.edicao.itens.some((i) => ids.has(i.opcao_id)))
    .map((k) => ({
      id: k.id,
      titulo: k.edicao.titulo,
      status: k.edicao.status,
    }));
  return {
    ...p,
    preco_a_partir_de_centavos: preco,
    pendencias: Object.fromEntries(pendenciasParaPublicar(edicaoDoProduto(p)).map((x) => [x.campo, x.mensagem])),
    kits,
    pode_excluir: !estado.vendidos.has(p.slug),
  };
}

const naLista = (p: ProdutoDoAdmin): ProdutoNaLista => ({
  id: p.id,
  slug: p.slug,
  titulo: p.titulo,
  tipo: p.tipo,
  tipo_rotulo: p.tipo_rotulo,
  categoria: p.categoria,
  subcategoria: p.subcategoria,
  ilustracao: p.ilustracao,
  linhas_previa: p.linhas_previa,
  acabamento: p.acabamento,
  paleta_padrao: p.paleta_padrao,
  status: p.status,
  visivel: p.visivel,
  disponibilidade: p.disponibilidade,
  previsao_texto: p.previsao_texto,
  preco_a_partir_de_centavos: p.preco_a_partir_de_centavos,
  quantidade_pendencias: Object.keys(p.pendencias).length,
  atualizado_em: p.atualizado_em,
});

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const doId = (id: unknown) => estado.produtos.find((p) => p.id === id);

function salvarProduto(p: ProdutoDoAdmin, d: EdicaoDoProduto) {
  if (p.slug_travado && d.slug !== p.slug)
    return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', {
      slug: 'Travado depois da publicação: o link já pode ter sido compartilhado.',
    });
  if (p.status !== 'RASCUNHO') {
    const falta = pendenciasParaPublicar(d);
    if (falta.length) return falha(422, 'ERR_PRODUTO_INCOMPLETO', 'Faltam dados para o produto estar na loja', Object.fromEntries(falta.map((x) => [x.campo, x.mensagem])));
  }
  Object.assign(p, d, {
    opcoes: d.opcoes.map((o) => ({ ...o, id: o.id ?? novoId() })),
    atualizado_em: AGORA,
  });
  return ok(completar(p));
}

// ---------- Kits ----------

function itemDoKit(opcaoId: string, quantidade: number): ItemDoKitDoAdmin | undefined {
  const p = estado.produtos.find((x) => x.opcoes.some((o) => o.id === opcaoId));
  const o = p?.opcoes.find((x) => x.id === opcaoId);
  if (!p || !o) return undefined;
  const porta = p.subcategoria === 'porta';
  const paletas = new Map(cadastroDeTeste().paletas.map((x) => [x.slug, x]));
  const motivo =
    p.disponibilidade === 'EM_BREVE'
      ? `${p.titulo} está em breve${p.previsao_texto ? ` (${p.previsao_texto})` : ''}`
      : p.status !== 'ATIVO'
        ? `${p.titulo} está inativo`
        : !p.visivel
          ? `${p.titulo} está oculto`
          : null;
  return {
    opcao_id: o.id,
    opcao_nome: o.nome,
    opcao_tipo: o.tipo,
    opcao_ativa: o.ativa,
    produto_id: p.id,
    produto_slug: p.slug,
    produto_titulo: p.titulo,
    produto_tipo: p.tipo,
    tipo_rotulo: p.tipo_rotulo,
    ilustracao: p.ilustracao,
    linhas_previa: p.linhas_previa,
    produto_status: p.status,
    produto_visivel: p.visivel,
    produto_disponibilidade: p.disponibilidade,
    previsao_texto: p.previsao_texto,
    dias_producao: p.dias_producao,
    quantidade,
    preco_unitario_centavos: o.preco_centavos + Math.min(...p.materiais.map((m) => m.acrescimo_centavos)),
    paletas_permitidas: p.paletas.filter((s) => !porta || paletas.get(s)?.permitida_em_porta),
    motivo_fora_da_loja: motivo,
  };
}

function kitDoAdmin(k: Estado['kits'][number]): KitDoAdmin {
  const itens = k.edicao.itens.map((i) => itemDoKit(i.opcao_id, i.quantidade)).filter((i): i is ItemDoKitDoAdmin => !!i);
  const avulso = itens.reduce((s, i) => s + i.preco_unitario_centavos * i.quantidade, 0);
  const fora = itens.find((i) => i.motivo_fora_da_loja);
  return {
    id: k.id,
    slug: k.slug,
    ...k.edicao,
    preco_avulso_centavos: avulso,
    economia_centavos: Math.max(avulso - k.edicao.preco_centavos, 0),
    dias_producao_sugeridos: Math.max(0, ...itens.map((i) => i.dias_producao ?? 0)) || null,
    na_loja: k.edicao.status === 'ATIVO' && k.edicao.visivel && !fora && itens.length >= 2,
    motivo_fora_da_loja: fora?.motivo_fora_da_loja ?? null,
    itens,
  };
}

function validarKit(d: EdicaoDoKit) {
  const campos: Record<string, string> = {};
  if (!d.titulo.trim()) campos.titulo = 'Campo obrigatório';
  if (!d.chamada.trim()) campos.chamada = 'Campo obrigatório';
  if (!d.descricao.trim()) campos.descricao = 'Campo obrigatório';
  if (d.itens.length < 2 || d.itens.length > 6) campos.itens = 'O kit tem de 2 a 6 itens';
  if (!d.paletas.length) campos.paletas = 'Marque pelo menos uma paleta';
  const itens = d.itens.map((i) => itemDoKit(i.opcao_id, i.quantidade)).filter((i): i is ItemDoKitDoAdmin => !!i);
  const avulso = itens.reduce((s, i) => s + i.preco_unitario_centavos * i.quantidade, 0);
  if (d.preco_centavos >= avulso) campos.preco_centavos = 'Precisa ser menor que a soma avulsa';
  return campos;
}

export const produtosDeTesteDoAdmin = [
  http.get(`${ADMIN}/produtos`, ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const q = new URL(request.url).searchParams;
    const busca = q.get('busca');
    const lista = estado.produtos
      .map(completar)
      .filter(
        (p) =>
          (!q.get('status') || p.status === q.get('status')) &&
          (!q.get('tipo') || p.tipo === q.get('tipo')) &&
          (!q.get('categoria') || p.categoria === q.get('categoria')) &&
          (!q.get('disponibilidade') || p.disponibilidade === q.get('disponibilidade')) &&
          (!q.get('visivel') || String(p.visivel) === q.get('visivel')) &&
          (!q.get('profissao') || p.profissoes.includes(q.get('profissao')!)) &&
          (!busca || semAcento(`${p.titulo} ${p.slug}`).includes(semAcento(busca))),
      );
    const conta = (s: string) => estado.produtos.filter((p) => p.status === s).length;
    return ok({
      itens: lista.map(naLista),
      por_status: {
        RASCUNHO: conta('RASCUNHO'),
        ATIVO: conta('ATIVO'),
        INATIVO: conta('INATIVO'),
      },
    });
  }),
  http.post(`${ADMIN}/produtos`, async ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const d = (await request.json()) as NovoProduto;
    if (!d.titulo.trim())
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', {
        titulo: 'Campo obrigatório',
      });
    const rotulo = {
      PLACA: 'Placa',
      CHAVEIRO: 'Chaveiro',
      ACESSORIO: 'Acessório',
    }[d.tipo];
    const novo = completar({
      ...estado.produtos[0]!,
      id: novoId(),
      slug: gerarSlug(d.titulo),
      slug_travado: false,
      titulo: d.titulo.trim(),
      tipo: d.tipo,
      tipo_rotulo: rotulo,
      ilustracao: null,
      categoria: d.categoria,
      subcategoria: d.subcategoria ?? null,
      descricao: null,
      linhas_previa: [],
      acabamento: null,
      paleta_padrao: null,
      selo: null,
      status: 'RASCUNHO',
      visivel: true,
      disponibilidade: 'DISPONIVEL',
      previsao_texto: null,
      dias_producao: null,
      personalizacao: {
        ativa: false,
        obrigatoria: false,
        rotulo: null,
        exemplo: null,
        modelo: null,
        padrao: null,
        max_caracteres: null,
      },
      modelo_3d: { origem: null, licenca: null, url: null },
      opcoes: [],
      materiais: [],
      paletas: [],
      profissoes: [],
      especificacoes: [],
      publicado_em: null,
    });
    estado.produtos.unshift(novo);
    return ok(novo, 201);
  }),
  http.get(`${ADMIN}/produtos/:id`, ({ request, params }) => {
    const p = doId(params.id);
    return semAcesso(request) ?? (p ? ok(completar(p)) : naoEncontrado());
  }),
  http.put(`${ADMIN}/produtos/:id`, async ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    return salvarProduto(p, (await request.json()) as EdicaoDoProduto);
  }),
  http.post(`${ADMIN}/produtos/:id/publicar`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    const falta = pendenciasParaPublicar(edicaoDoProduto(p));
    if (falta.length) return falha(422, 'ERR_PRODUTO_INCOMPLETO', 'Faltam dados para o produto estar na loja', Object.fromEntries(falta.map((x) => [x.campo, x.mensagem])));
    Object.assign(p, {
      status: 'ATIVO',
      slug_travado: true,
      publicado_em: p.publicado_em ?? AGORA,
    });
    return ok(completar(p));
  }),
  http.post(`${ADMIN}/produtos/:id/inativar`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    p.status = 'INATIVO';
    return ok(completar(p));
  }),
  http.patch(`${ADMIN}/produtos/:id/vitrine`, async ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    const d = (await request.json()) as {
      visivel?: boolean;
      disponibilidade?: 'DISPONIVEL' | 'EM_BREVE';
      previsao_texto?: string;
    };
    if (d.disponibilidade === 'EM_BREVE' && !d.previsao_texto)
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', {
        previsao_texto: 'Informe a previsão',
      });
    Object.assign(p, d);
    if (p.disponibilidade === 'DISPONIVEL') p.previsao_texto = null;
    return ok(completar(p));
  }),
  http.post(`${ADMIN}/produtos/:id/duplicar`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    const copia = completar({
      ...structuredClone(p),
      id: novoId(),
      slug: `${p.slug}-copia`,
      titulo: `${p.titulo} (cópia)`,
      status: 'RASCUNHO',
      slug_travado: false,
      publicado_em: null,
      opcoes: p.opcoes.map((o) => ({ ...o, id: novoId() })),
    });
    estado.produtos.unshift(copia);
    return ok(copia, 201);
  }),
  http.delete(`${ADMIN}/produtos/:id`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = doId(params.id);
    if (!p) return naoEncontrado();
    if (estado.vendidos.has(p.slug)) return falha(409, 'ERR_EM_USO', 'Este produto já foi vendido: inative em vez de excluir.');
    estado.produtos = estado.produtos.filter((x) => x !== p);
    return ok(null);
  }),

  http.get(`${ADMIN}/kits`, ({ request }) => semAcesso(request) ?? ok({ itens: estado.kits.map(kitDoAdmin) })),
  http.post(`${ADMIN}/kits`, async ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const d = (await request.json()) as EdicaoDoKit;
    const campos = validarKit(d);
    if (Object.keys(campos).length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', campos);
    const k = { id: novoId(), slug: gerarSlug(d.titulo), edicao: d };
    estado.kits.push(k);
    return ok(kitDoAdmin(k), 201);
  }),
  http.put(`${ADMIN}/kits/:id`, async ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const k = estado.kits.find((x) => x.id === params.id);
    if (!k) return naoEncontrado();
    const d = (await request.json()) as EdicaoDoKit;
    const campos = validarKit(d);
    if (Object.keys(campos).length) return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', campos);
    k.edicao = d;
    return ok(kitDoAdmin(k));
  }),
  http.delete(`${ADMIN}/kits/:id`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    estado.kits = estado.kits.filter((x) => x.id !== params.id);
    return ok(null);
  }),

  http.get(`${ADMIN}/profissoes`, ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const lista = estado.profissoes
      .filter((p) => !p.excluida)
      .map((p) => {
        const ligados = estado.produtos.filter((x) => x.profissoes.includes(p.slug));
        return {
          ...p,
          quantidade_produtos: ligados.length,
          produtos_em_uso: ligados.map((x) => ({ id: x.id, titulo: x.titulo })).sort((a, b) => a.titulo.localeCompare(b.titulo)),
        };
      });
    return ok({ itens: lista });
  }),
  http.post(`${ADMIN}/profissoes`, async ({ request }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const d = (await request.json()) as EdicaoDeProfissao;
    if (!d.nome.trim())
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', {
        nome: 'Campo obrigatório',
      });
    const slug = gerarSlug(d.nome);
    if (estado.profissoes.some((p) => p.slug === slug))
      return falha(409, 'ERR_SLUG_EM_USO', 'Já existe um item com esse nome', {
        nome: 'Já existe um item com esse nome',
      });
    const p = {
      id: novoId(),
      slug,
      nome: d.nome.trim(),
      descricao: d.descricao ?? null,
      ordem: d.ordem,
      ativa: d.ativa,
      quantidade_produtos: 0,
      produtos_em_uso: [],
    };
    estado.profissoes.push(p);
    return ok(p, 201);
  }),
  http.put(`${ADMIN}/profissoes/:id`, async ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = estado.profissoes.find((x) => x.id === params.id && !x.excluida);
    if (!p) return naoEncontrado();
    const d = (await request.json()) as EdicaoDeProfissao;
    if (!d.nome.trim())
      return falha(422, 'ERR_VALIDACAO', 'Dados inválidos', {
        nome: 'Campo obrigatório',
      });
    Object.assign(p, {
      nome: d.nome.trim(),
      descricao: d.descricao ?? null,
      ordem: d.ordem,
      ativa: d.ativa,
    });
    return ok({
      ...p,
      quantidade_produtos: estado.produtos.filter((x) => x.profissoes.includes(p.slug)).length,
    });
  }),
  http.delete(`${ADMIN}/profissoes/:id`, ({ request, params }) => {
    const negado = semAcesso(request);
    if (negado) return negado;
    const p = estado.profissoes.find((x) => x.id === params.id && !x.excluida);
    if (!p) return naoEncontrado();
    const n = estado.produtos.filter((x) => x.profissoes.includes(p.slug)).length;
    if (n) return falha(409, 'ERR_EM_USO', `Esta profissão está em ${n} produto(s). Tire dos produtos no editor de cada um, ou marque como inativa.`);
    p.excluida = true;
    return ok(null);
  }),
];
