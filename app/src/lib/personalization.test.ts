import { describe, expect, it } from 'vitest';
import type { Personalization, SizeOption } from '@/api/types';
import { applyCustomText, maxCharsFor, validateCustomText } from './personalization';

const terminal: Personalization = {
  enabled: true,
  required: true,
  label: 'Nome no terminal',
  defaultMaxChars: 12,
  pattern: '^[a-z0-9._-]+$',
  template: '{texto}@quarto:~$',
};
const http: Personalization = { enabled: true, required: false, label: 'Última linha (opcional)', defaultMaxChars: 28 };
const g: SizeOption = { id: 'g', label: 'g', widthCm: 24, heightCm: 12, priceDeltaCents: 0, maxCustomChars: 28 };
const m: SizeOption = { id: 'm', label: 'm', widthCm: 18, heightCm: 9, priceDeltaCents: -2000, maxCustomChars: 22 };

describe('personalização', () => {
  it('limite vem do tamanho, senão do padrão do modelo', () => {
    expect(maxCharsFor(http, g)).toBe(28);
    expect(maxCharsFor(http, m)).toBe(22);
    expect(maxCharsFor(terminal)).toBe(12);
  });

  it('valida obrigatório, tamanho e regex', () => {
    expect(validateCustomText('', terminal, 12)).toBe('required');
    expect(validateCustomText('', http, 28)).toBeNull();
    expect(validateCustomText('a'.repeat(13), terminal, 12)).toBe('tooLong');
    expect(validateCustomText('Marina', terminal, 12)).toBe('pattern');
    expect(validateCustomText('marina.dev', terminal, 12)).toBeNull();
    expect(validateCustomText('x'.repeat(23), http, maxCharsFor(http, m))).toBe('tooLong');
  });

  it('aplica o texto no template ou na última linha', () => {
    expect(applyCustomText(['lucas@quarto:~$', 'whoami'], terminal, 'ana')).toEqual(['ana@quarto:~$', 'whoami']);
    expect(applyCustomText(['HTTP/1.1 200 OK', 'Location: /sala'], http, 'Location: /quarto')).toEqual(['HTTP/1.1 200 OK', 'Location: /quarto']);
    expect(applyCustomText(['a', 'b'], http, '   ')).toEqual(['a', 'b']);
  });
});
