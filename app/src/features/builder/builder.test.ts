import { describe, expect, it } from 'vitest';
import { getBuilderOptions, priceBuild } from '@/mocks/db';

const o = getBuilderOptions();
import { buildIssues, cleanLines, customPhraseError, phraseFits, resolveBuild } from './builder';

const shape = (id: string) => o.shapes.find((s) => s.id === id)!;
const phrase = (id: string) => o.phrases.find((p) => p.id === id)!;

describe('monte sua placa', () => {
  it('frase cabe ou não no formato (linhas e caracteres)', () => {
    expect(phraseFits(phrase('localhost'), shape('circulo'))).toBe(true);
    expect(phraseFits(phrase('maquina'), shape('circulo'))).toBe(false); // "Na minha máquina" > 14
    expect(phraseFits(phrase('ping'), shape('quadrado'))).toBe(false); // 21 > 18
    expect(phraseFits(phrase('ping'), shape('retangular'))).toBe(true);
  });

  it('preço = base + formato + textura (front e mock concordam)', () => {
    const b = { ...o.defaults, shapeId: 'circulo', textureId: 'fibra-carbono' };
    const front = resolveBuild(o, b).priceCents;
    expect(front).toBe(7990 - 1000 + 1000);
    expect(priceBuild(b)).toEqual({ unitPriceCents: front, lines: phrase('localhost').lines });
  });

  it('fonte igual à base bloqueia; borda igual à base só avisa', () => {
    const same = buildIssues(o, { ...o.defaults, textColor: 'marinho', baseColor: 'marinho' });
    expect(same.some((i) => i.level === 'error' && i.field === 'text')).toBe(true);
    const accent = buildIssues(o, { ...o.defaults, accentColor: o.defaults.baseColor });
    expect(accent).toEqual([expect.objectContaining({ level: 'warn', field: 'accent' })]);
  });

  it('frase que não cabe bloqueia (no front e no servidor)', () => {
    const b = { ...o.defaults, shapeId: 'circulo', phraseId: 'maquina' };
    expect(buildIssues(o, b).some((i) => i.field === 'phrase' && i.level === 'error')).toBe(true);
    expect(priceBuild(b)).toHaveProperty('errors');
  });
});

describe('frase própria (curta)', () => {
  const custom = (lines: string[], shapeId = 'retangular') => ({ ...o.defaults, shapeId, phraseId: 'custom', customLines: lines });

  it('aceita até 2 linhas curtas e usa o limite do formato', () => {
    expect(customPhraseError(o, ['ana@quarto', 'não perturbe'], shape('retangular'))).toBeNull();
    expect(customPhraseError(o, ['a'.repeat(20)], shape('retangular'))).toBeNull();
    expect(customPhraseError(o, ['a'.repeat(21)], shape('retangular'))).toMatch(/20 caracteres/);
    expect(customPhraseError(o, ['a'.repeat(15)], shape('circulo'))).toMatch(/14 caracteres/); // círculo é mais apertado
    expect(customPhraseError(o, ['um', 'dois', 'três'], shape('retangular'))).toMatch(/2 linha/);
  });

  it('recusa vazio e emoji; ignora linhas vazias no fim e espaços extras', () => {
    expect(customPhraseError(o, ['', ''])).toMatch(/Escreva/);
    expect(customPhraseError(o, ['café ☕'])).toMatch(/sem emoji/);
    expect(cleanLines(['  ana   souza ', '', ''])).toEqual(['ana souza']);
  });

  it('preço e linhas no servidor; servidor recusa o que o front recusa', () => {
    expect(priceBuild(custom(['Marina', 'home office']))).toMatchObject({ lines: ['Marina', 'home office'] });
    expect(priceBuild(custom(['a'.repeat(30)]))).toHaveProperty('errors');
    expect(buildIssues(o, custom([]))).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'phrase', level: 'error' })]));
  });
});
