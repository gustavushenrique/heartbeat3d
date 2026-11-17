// Mock do módulo 4 (personalização): cadastro de cores, formatos e acabamentos no admin.
// Sai inteiro quando o módulo migrar para a API (docs/front/integracao-com-a-api.md).
import { http, HttpResponse } from 'msw';
import { paletasDaApi, produtosDaApi } from '../catalogoDaApi';
import { allShapes, registry, slugify, withAspect } from '../db';
import { API, latency, problem, req, MATERIALS } from './comum';
import type { FilamentColorInput, PlateShapeInput, PlateTextureInput } from '@/api/types';
import type { Errors } from './comum';

const HEX = /^#[0-9a-f]{6}$/i;

function validateFilament(b: Partial<FilamentColorInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome da cor.');
  req(e, 'hex', HEX.test(b.hex ?? ''), 'Use o formato #rrggbb.');
  req(e, 'materials', Array.isArray(b.materials) && b.materials.length > 0 && b.materials.every((m) => MATERIALS.includes(m)), 'Marque PLA, PETG ou os dois.');
  return e;
}

function validateShape(b: Partial<PlateShapeInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome do formato.');
  req(e, 'widthCm', (b.widthCm ?? 0) > 0 && (b.widthCm ?? 0) <= 30, 'Largura entre 1 e 30 cm.');
  req(e, 'heightCm', (b.heightCm ?? 0) > 0 && (b.heightCm ?? 0) <= 30, 'Altura entre 1 e 30 cm.');
  req(e, 'maxLines', Number.isInteger(b.maxLines) && b.maxLines! >= 1 && b.maxLines! <= 6, 'De 1 a 6 linhas.');
  req(e, 'maxCharsPerLine', Number.isInteger(b.maxCharsPerLine) && b.maxCharsPerLine! >= 4 && b.maxCharsPerLine! <= 40, 'De 4 a 40 caracteres.');
  req(e, 'priceDeltaCents', Number.isInteger(b.priceDeltaCents), 'Valor inválido.');
  return e;
}

function validateFinish(b: Partial<PlateTextureInput>): Errors {
  const e: Errors = {};
  req(e, 'name', !!b.name?.trim(), 'Informe o nome do acabamento.');
  req(e, 'hint', !!b.hint?.trim(), 'Escreva uma descrição curta.');
  req(e, 'priceDeltaCents', Number.isInteger(b.priceDeltaCents), 'Valor inválido.');
  return e;
}

function adminRegistryHandlers() {
  type Kind = 'filaments' | 'shapes' | 'finishes';
  const label: Record<Kind, string> = { filaments: 'Cor', shapes: 'Formato', finishes: 'Acabamento' };
  const validate = { filaments: validateFilament, shapes: validateShape, finishes: validateFinish } as Record<Kind, (b: never) => Errors>;
  const list = (k: Kind) => registry[k] as { id: string; name: string }[];
  const out = (k: Kind) => (k === 'shapes' ? allShapes() : registry[k]);
  // RN-041: quem usa a cor ou o acabamento é o catálogo real (módulo 3), lido da API.
  const inUse = async (k: Kind, id: string, origem: string): Promise<string | null> => {
    if (k === 'filaments') {
      const ps = (await paletasDaApi(origem)).filter((p) => [p.cor_base, p.cor_texto, p.cor_destaque, p.cor_realce].includes(id)).map((p) => p.nome);
      return ps.length ? `Usada nas paletas ${ps.join(', ')}. Marque como indisponível em vez de excluir.` : null;
    }
    if (k === 'finishes') {
      const prods = (await produtosDaApi(origem)).filter((p) => p.acabamento?.slug === id).map((p) => p.titulo);
      return prods.length ? `Usado em ${prods.length} produto(s), ex.: ${prods.slice(0, 3).join(', ')}. Marque como indisponível em vez de excluir.` : null;
    }
    return null;
  };

  return (['filaments', 'shapes', 'finishes'] as Kind[]).flatMap((k) => [
    http.get(`${API}/admin/${k}`, async () => {
      await latency();
      return HttpResponse.json(out(k));
    }),

    http.post(`${API}/admin/${k}`, async ({ request }) => {
      await latency();
      const body = (await request.json()) as Record<string, unknown>;
      const errors = validate[k](body as never);
      const id = slugify(String(body.name ?? ''));
      if (!errors.name && list(k).some((x) => x.id === id)) errors.name = [`Já existe ${label[k].toLowerCase()} com esse nome.`];
      if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos.', errors);
      const item = { ...body, id, name: String(body.name).trim(), ...(k === 'filaments' ? { hex: String(body.hex).toLowerCase() } : {}) };
      (registry[k] as unknown[]).push(item);
      return HttpResponse.json(k === 'shapes' ? withAspect(item as never) : item, { status: 201 });
    }),

    http.patch(`${API}/admin/${k}/:id`, async ({ params, request }) => {
      await latency();
      const idx = list(k).findIndex((x) => x.id === String(params.id));
      if (idx < 0) return problem(404, `${label[k]} não encontrado(a)`);
      const merged = { ...list(k)[idx], ...((await request.json()) as object), id: String(params.id) } as Record<string, unknown>;
      delete merged.aspectRatio;
      const errors = validate[k](merged as never);
      if (Object.keys(errors).length) return problem(422, 'Dados inválidos', 'Confira os campos.', errors);
      if (k === 'filaments') merged.hex = String(merged.hex).toLowerCase();
      (registry[k] as unknown[])[idx] = merged;
      return HttpResponse.json(k === 'shapes' ? withAspect(merged as never) : merged);
    }),

    http.delete(`${API}/admin/${k}/:id`, async ({ params, request }) => {
      await latency();
      const idx = list(k).findIndex((x) => x.id === String(params.id));
      if (idx < 0) return problem(404, `${label[k]} não encontrado(a)`);
      const reason = await inUse(k, String(params.id), request.url);
      if (reason) return problem(409, 'Em uso', reason);
      (registry[k] as unknown[]).splice(idx, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  ]);
}

export const personalizacaoHandlers = adminRegistryHandlers();
