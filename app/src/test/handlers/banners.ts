// Handlers de teste da entrega 7.3 (banners da home), no formato da API v1. O banner inicial é o
// do seed da API (api/db/seed/banners.json), o mesmo hero que o banco local recebe. As regras de
// verdade (destino na vitrine, cupom por código, limite de 6 ativos com trava, banner que sai do ar
// sozinho) são testadas na API, contra o banco (api/cmd/api/banners_test.go).
import { http, HttpResponse } from 'msw';
import type { BannerDoAdmin, BannerNoAr, EdicaoDeBanner } from '@/api/endpoints';
import bannersSeed from '../../../../api/db/seed/banners.json';
import { cardDeTeste, produtosDeTeste } from './catalogo';

const V1 = '/api/v1';
const MAX_ATIVOS = 6;

type Botao = { rotulo: string; destino: BannerDoAdmin['botao']['destino']; ref?: string | null };

const caminho = (b: Botao) =>
  ({
    CATALOGO: '/catalogo',
    CATEGORIA: `/categoria/${b.ref}`,
    PRODUTO: `/produto/${b.ref}`,
    KITS: '/kits',
    KIT: `/kit/${b.ref}`,
    MONTADOR: '/monte-sua-placa',
  })[b.destino];

const botao = (b: Botao) => ({ rotulo: b.rotulo, destino: b.destino, ref: b.ref ?? null, href: caminho(b) });

let banners: BannerDoAdmin[] = [];
/** As imagens enviadas, com as dimensões que o "servidor" leu (RN-172). */
let imagens = new Map<string, { largura: number; altura: number }>();
let contador = 0;
const novoId = () => `019f1000-0000-7000-8000-${String(++contador).padStart(12, '0')}`;

function doSeed(): BannerDoAdmin[] {
  return bannersSeed.banners.map((s, i) => ({
    id: novoId(),
    titulo: s.titulo,
    chamada: s.chamada,
    texto: s.texto,
    fundo: s.fundo as BannerDoAdmin['fundo'],
    imagem_id: null,
    imagem: null,
    botao: botao(s.botao as Botao),
    botao2: s.botao2 ? botao(s.botao2 as Botao) : null,
    produto_id: produtosDeTeste.find((p) => p.slug === s.produto)?.id ?? null,
    linhas_previa: s.linhas_previa,
    legenda: s.legenda,
    cupom_id: null,
    cupom: null,
    valido_de: '2026-01-01',
    valido_ate: null,
    ativo: true,
    ordem: i,
    situacao: 'NO_AR',
  }));
}

export function resetBannersDeTeste() {
  contador = 0;
  banners = doSeed();
  imagens = new Map();
}
resetBannersDeTeste();

/** Tira todos os banners, para o teste da faixa simples da home (RN-175). */
export const semBannersDeTeste = () => {
  banners = [];
};

const slugDoProduto = (id: string | null) => produtosDeTeste.find((p) => p.id === id)?.slug;

function paraBanner(id: string, e: EdicaoDeBanner, ordem: number): BannerDoAdmin {
  const ativo = !!e.ativo;
  return {
    id,
    titulo: e.titulo.trim(),
    chamada: e.chamada || null,
    texto: e.texto || null,
    fundo: e.fundo,
    imagem_id: (e.fundo === 'IMAGEM' && e.imagem_id) || null,
    imagem: e.fundo === 'IMAGEM' && e.imagem_id ? { url: `${V1}/admin/banners/imagens/${e.imagem_id}`, ...imagens.get(e.imagem_id)! } : null,
    botao: botao(e.botao),
    botao2: e.botao2?.destino ? botao(e.botao2) : null,
    produto_id: e.produto_id || null,
    linhas_previa: e.produto_id ? (e.linhas_previa ?? []).filter(Boolean) : [],
    legenda: (e.produto_id && e.legenda) || null,
    cupom_id: e.cupom_id || null,
    cupom: null,
    valido_de: e.valido_de,
    valido_ate: e.valido_ate || null,
    ativo,
    ordem,
    situacao: ativo ? 'NO_AR' : 'INATIVO',
  };
}

function noAr(): BannerNoAr[] {
  return banners
    .filter((b) => b.situacao === 'NO_AR')
    .map((b) => {
      const produto = b.produto_id ? (cardDeTeste(slugDoProduto(b.produto_id) ?? '') ?? null) : null;
      return {
        id: b.id,
        titulo: b.titulo,
        chamada: b.chamada,
        texto: b.texto,
        fundo: b.fundo,
        imagem: b.imagem && b.imagem_id ? { ...b.imagem, url: `${V1}/banners/imagens/${b.imagem_id}` } : null,
        botoes: [b.botao, ...(b.botao2 ? [b.botao2] : [])],
        produto,
        linhas_previa: b.linhas_previa.length ? b.linhas_previa : (produto?.linhas_previa ?? []),
        legenda: b.legenda,
        cupom: b.cupom,
      };
    });
}

const ok = (data: unknown, status = 200) => HttpResponse.json({ success: true, message: 'ok', data, error: null }, { status });
const falha = (status: number, error: string, message: string) => HttpResponse.json({ success: false, message, data: null, error }, { status });
const falhaDeCampo = (mensagem: string) =>
  HttpResponse.json({ success: false, message: 'Dados inválidos', data: { campos: { arquivo: mensagem } }, error: 'ERR_VALIDACAO' }, { status: 422 });
const ativosAlemDe = (id?: string) => banners.filter((b) => b.ativo && b.id !== id).length;

export const bannersDeTeste = [
  http.get(`${V1}/banners`, () => ok({ itens: noAr() })),
  http.get(`${V1}/admin/banners`, () => ok({ itens: banners })),
  // RN-172: o simulador lê só o tamanho e o tipo declarado; a conferência pelo conteúdo e pelas
  // dimensões é testada na API (api/cmd/api/banners_imagem_test.go). Arquivo com "pequena" no nome
  // faz o papel da imagem abaixo de 1600×600.
  http.post(`${V1}/admin/banners/imagens`, async ({ request }) => {
    // O formData() do Node não aceita o File do jsdom no ambiente de teste: o simulador lê o nome e o
    // tipo da parte "arquivo" direto do texto do multipart.
    const parte = /name="arquivo"; filename="([^"]*)"\r\nContent-Type: ([^\r\n]*)/.exec(await request.text());
    if (!parte) return falhaDeCampo('Escolha a imagem');
    const arquivo = { name: parte[1]!, type: parte[2]! };
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type)) return falhaDeCampo('Envie uma imagem JPEG, PNG ou WebP');
    if (arquivo.name.includes('pequena')) return falhaDeCampo('A imagem precisa ter pelo menos 1600×600 pixels');
    const id = novoId();
    imagens.set(id, { largura: 1920, altura: 800 });
    return ok({ id, largura: 1920, altura: 800 }, 201);
  }),
  http.get(`${V1}/admin/banners/imagens/:id`, ({ params }) =>
    imagens.has(String(params.id)) ? new HttpResponse(new Blob(['imagem'], { type: 'image/png' })) : falha(404, 'ERR_IMAGEM_NAO_ENCONTRADA', 'Imagem não encontrada'),
  ),
  http.post(`${V1}/admin/banners`, async ({ request }) => {
    const e = (await request.json()) as EdicaoDeBanner;
    if (e.ativo && ativosAlemDe() >= MAX_ATIVOS) return falha(409, 'ERR_LIMITE_DE_BANNERS', 'Já há 6 banners ativos. Desative um antes de ativar outro');
    const b = paraBanner(novoId(), e, banners.length);
    banners.push(b);
    return ok(b, 201);
  }),
  http.put(`${V1}/admin/banners/ordem`, async ({ request }) => {
    const { ids } = (await request.json()) as { ids: string[] };
    banners = ids.map((id, i) => ({ ...banners.find((b) => b.id === id)!, ordem: i }));
    return ok({ itens: banners });
  }),
  http.put(`${V1}/admin/banners/:id`, async ({ params, request }) => {
    const i = banners.findIndex((b) => b.id === params.id);
    if (i < 0) return falha(404, 'ERR_BANNER_NAO_ENCONTRADO', 'Banner não encontrado');
    const e = (await request.json()) as EdicaoDeBanner;
    if (e.ativo && ativosAlemDe(banners[i]!.id) >= MAX_ATIVOS) return falha(409, 'ERR_LIMITE_DE_BANNERS', 'Já há 6 banners ativos. Desative um antes de ativar outro');
    banners[i] = paraBanner(banners[i]!.id, e, banners[i]!.ordem);
    return ok(banners[i]);
  }),
  http.delete(`${V1}/admin/banners/:id`, ({ params }) => {
    if (!banners.some((b) => b.id === params.id)) return falha(404, 'ERR_BANNER_NAO_ENCONTRADO', 'Banner não encontrado');
    banners = banners.filter((b) => b.id !== params.id);
    return ok(null);
  }),
];
