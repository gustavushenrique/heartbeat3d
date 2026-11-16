import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/mocks/server';
import { ApiError, request } from './client';
import * as api from './endpoints';

describe('client HTTP', () => {
  it('converte problem+json em ApiError com errors por campo', async () => {
    server.use(
      http.get('*/api/teste', () =>
        HttpResponse.json(
          { type: 'x', title: 'Dados inválidos', status: 422, detail: 'Confira', errors: { cep: ['CEP inválido.'] } },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );
    const err = await request('/teste').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect((err as ApiError).fieldErrors.cep).toEqual(['CEP inválido.']);
    expect((err as ApiError).message).toBe('Confira');
  });

  it('cai num problema genérico quando o corpo não é JSON', async () => {
    server.use(http.get('*/api/teste', () => new HttpResponse('boom', { status: 500, statusText: 'Internal Server Error' })));
    const err = (await request('/teste').catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(500);
    expect(err.problem.title).toBe('Internal Server Error');
  });

  it('página de bloqueio da borda (HTML) vira erro com mensagem própria, sem mostrar o HTML', async () => {
    server.use(
      http.get('*/api/v1/teste', () => new HttpResponse('<html><body>Attention Required!</body></html>', { status: 403, headers: { 'Content-Type': 'text/html' } })),
    );
    const err = (await request('/v1/teste').catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(err.code).toBeUndefined();
    expect(err.message).toBe('O servidor respondeu de um jeito inesperado. Tente de novo em instantes.');
  });

  it('204 devolve undefined', async () => {
    await expect(api.patchOrderStatus('ord_0013', 'fila')).resolves.toBeUndefined();
  });
});

describe('client HTTP com o envelope da API real', () => {
  const envelope = (body: { success: boolean; message: string; data: unknown; error: string | null }, status: number) =>
    HttpResponse.json(body, { status });

  it('sucesso entrega só o data', async () => {
    server.use(
      http.get('*/api/v1/teste', () =>
        envelope({ success: true, message: 'Produtos listados', data: { itens: [{ id: '019a', preco_centavos: 8490 }] }, error: null }, 200),
      ),
    );
    await expect(request('/v1/teste')).resolves.toEqual({ itens: [{ id: '019a', preco_centavos: 8490 }] });
  });

  it('operação sem retorno responde 200 com data null', async () => {
    server.use(http.post('*/api/v1/teste', () => envelope({ success: true, message: 'Sessão encerrada', data: null, error: null }, 200)));
    await expect(request('/v1/teste', { method: 'POST' })).resolves.toBeNull();
  });

  it('erro vira ApiError com status, code e message', async () => {
    server.use(
      http.get('*/api/v1/teste', () =>
        envelope({ success: false, message: 'Este cupom expirou em 30/11', data: null, error: 'ERR_CUPOM_EXPIRADO' }, 422),
      ),
    );
    const err = (await request('/v1/teste').catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.code).toBe('ERR_CUPOM_EXPIRADO');
    expect(err.message).toBe('Este cupom expirou em 30/11');
    expect(err.fieldErrors).toEqual({});
  });

  it('erro de validação entrega data.campos no formato que as telas já leem', async () => {
    server.use(
      http.post('*/api/v1/teste', () =>
        envelope(
          { success: false, message: 'Dados inválidos', data: { campos: { codigo: 'Campo obrigatório', 'itens[1].quantidade': 'Mínimo 1' } }, error: 'ERR_VALIDACAO' },
          422,
        ),
      ),
    );
    const err = (await request('/v1/teste', { method: 'POST', body: {} }).catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('ERR_VALIDACAO');
    expect(err.fieldErrors).toEqual({ codigo: ['Campo obrigatório'], 'itens[1].quantidade': ['Mínimo 1'] });
  });

  it('resposta do mock (problem+json) continua sem code', async () => {
    const err = (await api.getProduct('nao-existe').catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(404);
    expect(err.code).toBeUndefined();
  });
});

describe('mocks seguem o contrato', () => {
  it('lista paletas, com Build Passing fora da porta', async () => {
    const pal = await api.getPalettes();
    expect(pal.map((p) => p.id)).toEqual(['dark', 'light', 'build', 'deep']);
    expect(pal.find((p) => p.id === 'build')?.allowedForDoor).toBe(false);
  });

  it('lista produtos só com campos de ProductSummary e filtra por categoria', async () => {
    const all = await api.getProducts();
    expect(all).toHaveLength(42);
    expect(all[0]).not.toHaveProperty('sizes');
    const deco = await api.getProducts({ category: 'decoracao' });
    expect(deco.length).toBe(12);
    expect(deco.every((p) => p.category === 'decoracao' && p.subcategory)).toBe(true);
    // produtos específicos: sempre 3 opções
    for (const c of ['escritorio', 'gamer', 'utilidades'] as const) {
      const list = await api.getProducts({ category: c });
      expect(list.every((p) => p.kind === 'acessorio' && p.art && p.tierCount === 3)).toBe(true);
    }
  });

  it('slug inexistente → 404', async () => {
    await expect(api.getProduct('nao-existe')).rejects.toMatchObject({ status: 404 });
  });

  it('todo produto tem ficha completa; específicos têm 3 opções com 1 recomendada', async () => {
    const all = await api.getProducts();
    for (const p of all) {
      const d = await api.getProduct(p.slug);
      expect(d.description.length).toBeGreaterThan(20);
      expect(d.materials.length).toBeGreaterThan(0);
      if (p.tierCount) {
        expect(d.tiers?.map((t) => t.id)).toEqual(['essencial', 'padrao', 'premium']);
        expect(d.tiers?.filter((t) => t.recommended).map((t) => t.id)).toEqual(['padrao']);
      }
    }
  });

  it('detalhe do http-200-ok', async () => {
    const p = await api.getProduct('http-200-ok');
    expect(p.sizes.map((s) => s.id)).toEqual(['g', 'm']);
    expect(p.personalization.enabled).toBe(true);
  });

  it('CEP inválido → 422', async () => {
    await expect(api.quoteShipping({ cep: '123', items: [] })).rejects.toMatchObject({ status: 422 });
    const ok = await api.quoteShipping({ cep: '38400-000', items: [] });
    expect(ok.length).toBeGreaterThan(0);
  });

  it('próximo lote agrupa pedidos pagos ou na fila por paleta', async () => {
    const batches = await api.getProductionBatches();
    // Deep Blue texturizada (HTTP 200) e Deep Blue fibra (Developer) são lotes separados: troca a placa de impressão.
    const deepTex = batches.find((b) => b.paletteId === 'deep' && b.finish?.id === 'texturizada');
    expect(deepTex?.orderIds).toEqual(['ord_0013', 'ord_0011']);
    expect(batches.find((b) => b.paletteId === 'deep' && b.finish?.id === 'fibra-carbono')?.orderIds).toEqual(['ord_0009']);
    expect(batches.some((b) => b.paletteId === 'build')).toBe(false); // 0008 imprimindo, 0007 atrasado
  });
});
