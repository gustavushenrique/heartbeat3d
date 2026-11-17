import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { notify, notifyFromProblem } from './notify';
import { classificarCodigo, duracaoDoAviso, MAX_VISIVEIS, resetAvisos, SAIDA_MS, tempoDoAviso, textoDoChip, useAvisos } from './store';

const estado = () => useAvisos.getState();

afterEach(() => {
  vi.useRealTimers();
  resetAvisos();
});

describe('regras do aviso', () => {
  it('tempo: 4 s + 60 ms por caractere, com teto de 10 s, e o dobro nos avisos de atenção', () => {
    expect(duracaoDoAviso('')).toBe(4000);
    expect(duracaoDoAviso('Dados salvos.', 'abc')).toBe(4000 + 60 * 16);
    expect(duracaoDoAviso('x'.repeat(500))).toBe(10_000);
    expect(duracaoDoAviso('', '', 2)).toBe(8000);
  });

  it('código → tom, papel ARIA e se fecha sozinho', () => {
    const casos: [Parameters<typeof classificarCodigo>[0], string, string, boolean][] = [
      [102, 'marinho', 'status', false],
      [200, 'verde', 'status', true],
      [204, 'verde', 'status', true],
      [304, 'marinho', 'status', true],
      [400, 'danger', 'alert', false],
      [422, 'danger', 'alert', false],
      [401, 'warn', 'alert', true],
      [409, 'warn', 'alert', true],
      [429, 'warn', 'alert', true],
      [500, 'danger', 'alert', false],
      ['ERR', 'danger', 'alert', false],
    ];
    for (const [code, tom, papel, fecha] of casos) {
      const c = classificarCodigo(code);
      expect([c.tom, c.papel, c.fechaSozinho], String(code)).toEqual([tom, papel, fecha]);
    }
    expect(classificarCodigo(102).processando).toBe(true);
    expect(classificarCodigo(429).multiplicador).toBe(2);
  });

  it('chip: código e frase curta; frase longa fica só no número', () => {
    expect(textoDoChip(200)).toBe('200 OK');
    expect(textoDoChip(202)).toBe('202 Accepted');
    expect(textoDoChip(102)).toBe('102 Processing');
    expect(textoDoChip(422)).toBe('422');
    expect(textoDoChip(429)).toBe('429');
    expect(textoDoChip('ERR')).toBe('ERR');
  });

  it('aviso com "Desfazer" ou persistente só fecha à mão', () => {
    expect(tempoDoAviso({ code: 200, title: 'a' })).toBe(4060);
    expect(tempoDoAviso({ code: 200, title: 'a', persistent: true })).toBeNull();
    expect(tempoDoAviso({ code: 200, title: 'a', actions: [{ label: 'Desfazer', desfazer: true }] })).toBeNull();
    expect(tempoDoAviso({ code: 422, title: 'a' })).toBeNull();
  });
});

describe('estado dos avisos', () => {
  it('a mesma key atualiza o aviso existente e soma o contador', () => {
    const a = notify.ok('Adicionada ao carrinho', { key: 'cart-add', description: 'HTTP 200' });
    const b = notify.ok('Adicionada ao carrinho', { key: 'cart-add', description: 'Developer' });
    notify.ok('Adicionada ao carrinho', { key: 'cart-add' });
    expect(b).toBe(a);
    expect(estado().visiveis).toHaveLength(1);
    expect(estado().visiveis[0]).toMatchObject({ count: 3, versao: 3 });
    expect(estado().historico).toHaveLength(1);
  });

  it('no máximo 3 visíveis; o resto espera na fila e entra quando um sai', () => {
    vi.useFakeTimers();
    const ids = Array.from({ length: 5 }, (_, i) => notify.ok(`Aviso ${i + 1}`));
    expect(estado().visiveis).toHaveLength(MAX_VISIVEIS);
    expect(estado().fila.map((a) => a.title)).toEqual(['Aviso 4', 'Aviso 5']);

    notify.dismiss(ids[0]);
    vi.advanceTimersByTime(SAIDA_MS);
    expect(estado().visiveis.map((a) => a.title)).toEqual(['Aviso 2', 'Aviso 3', 'Aviso 4']);
    expect(estado().fila).toHaveLength(1);
  });

  it('promise transforma o mesmo aviso: 102 e depois o resultado', async () => {
    let resolver!: (v: { number: string }) => void;
    const p = new Promise<{ number: string }>((r) => (resolver = r));
    notify.promise(p, { loading: 'Processing… criando o pedido', success: (o) => ({ code: 201, title: 'Pedido criado', description: `#${o.number}` }) });
    expect(estado().visiveis[0]).toMatchObject({ code: 102 });
    // Processando não entra no histórico.
    expect(estado().historico).toHaveLength(0);

    resolver({ number: '0014' });
    await p;
    await Promise.resolve();
    expect(estado().visiveis).toHaveLength(1);
    expect(estado().visiveis[0]).toMatchObject({ code: 201, title: 'Pedido criado', description: '#0014' });
    expect(estado().historico.map((h) => h.code)).toEqual([201]);
  });

  it('promise que falha vira o aviso do erro da API, no mesmo lugar', async () => {
    const erro = new ApiError({ title: 'Dados inválidos', status: 422, detail: 'Confira os itens do carrinho.' });
    const p = Promise.reject(erro);
    await notify.promise(p, { loading: 'Processing…', success: 'ok' }).catch(() => {});
    await Promise.resolve();
    expect(estado().visiveis).toHaveLength(1);
    expect(estado().visiveis[0]).toMatchObject({ code: 422, title: 'Dados inválidos', description: 'Confira os itens do carrinho.' });
  });
});

describe('notifyFromProblem', () => {
  const ultimo = () => estado().visiveis.at(-1)!;

  it('problem+json do mock: status, title e detail', () => {
    notifyFromProblem({ title: 'Em uso', status: 409, detail: 'Usada nas paletas Dark Mode.' });
    expect(ultimo()).toMatchObject({ code: 409, title: 'Em uso', description: 'Usada nas paletas Dark Mode.' });
  });

  it('erro da API v1: não repete a mensagem; com título da tela, ela vira a descrição', () => {
    const erro = new ApiError({ title: 'CPF inválido. Confira os números', status: 422, detail: 'CPF inválido. Confira os números' }, 'ERR_DOCUMENTO_INVALIDO');
    notifyFromProblem(erro);
    expect(ultimo()).toMatchObject({ code: 422, title: 'CPF inválido. Confira os números', description: undefined });
    notifyFromProblem(erro, { title: 'Não deu para salvar.' });
    expect(ultimo()).toMatchObject({ title: 'Não deu para salvar.', description: 'CPF inválido. Confira os números' });
  });

  it('sem resposta vira ERR; 429 diz quanto esperar', () => {
    notifyFromProblem(new ApiError({ title: 'Sem conexão', status: 0 }), { title: 'Não deu para salvar.' });
    expect(ultimo()).toMatchObject({ code: 'ERR', title: 'Sem conexão com o servidor' });
    notifyFromProblem(new ApiError({ title: 'Muitas', status: 429 }, 'ERR_LIMITE_DE_REQUISICOES', 42));
    expect(ultimo()).toMatchObject({ code: 429, title: 'Calma, dev: muitas tentativas', description: 'Tente de novo em 42 s.' });
  });
});
