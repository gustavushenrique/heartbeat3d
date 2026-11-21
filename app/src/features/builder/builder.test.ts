import { describe, expect, it } from 'vitest';
import { opcoesDaPlacaDeTeste } from '@/test/handlers/catalogo';
import { buildIssues, cleanLines, customPhraseError, padraoDaPlaca, phraseFits, resolveBuild } from './builder';

// As opções do seed da API, como GET /montador e GET /cores entregam.
const o = opcoesDaPlacaDeTeste();
const defaults = padraoDaPlaca(o);
const shape = (slug: string) => o.montador.formatos.find((s) => s.slug === slug)!;
const phrase = (slug: string) => o.montador.frases.find((p) => p.slug === slug)!;

describe('monte sua placa', () => {
  it('frase cabe ou não no formato (linhas e caracteres)', () => {
    expect(phraseFits(phrase('localhost'), shape('circulo'))).toBe(true);
    expect(phraseFits(phrase('maquina'), shape('circulo'))).toBe(false); // "Na minha máquina" > 14
    expect(phraseFits(phrase('ping'), shape('quadrado'))).toBe(false); // 21 > 18
    expect(phraseFits(phrase('ping'), shape('retangular'))).toBe(true);
  });

  // O preço cobrado é o do servidor, testado na API (api/cmd/api/carrinho_test.go); a tela estima igual.
  it('preço estimado = base + formato + textura', () => {
    const b = { ...defaults, shapeId: 'circulo', textureId: 'fibra-carbono' };
    expect(resolveBuild(o, b).priceCents).toBe(7990 - 1000 + 1000);
  });

  it('fonte igual à base bloqueia; borda igual à base só avisa', () => {
    const same = buildIssues(o, { ...defaults, textColor: 'marinho', baseColor: 'marinho' });
    expect(same.some((i) => i.level === 'error' && i.field === 'text')).toBe(true);
    const accent = buildIssues(o, { ...defaults, accentColor: defaults.baseColor });
    expect(accent).toEqual([expect.objectContaining({ level: 'warn', field: 'accent' })]);
  });

  it('frase que não cabe bloqueia', () => {
    const b = { ...defaults, shapeId: 'circulo', phraseId: 'maquina' };
    expect(buildIssues(o, b).some((i) => i.field === 'phrase' && i.level === 'error')).toBe(true);
  });
});

describe('frase própria (curta)', () => {
  const custom = (lines: string[], shapeId = 'retangular') => ({ ...defaults, shapeId, phraseId: 'custom', customLines: lines });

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

  it('frase própria vazia bloqueia', () => {
    expect(buildIssues(o, custom([]))).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'phrase', level: 'error' })]));
  });
});
