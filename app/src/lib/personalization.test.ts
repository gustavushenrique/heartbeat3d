import { describe, expect, it } from 'vitest';
import type { OpcaoDoProduto, Personalizacao } from '@/api/endpoints';
import { applyCustomText, maxCharsFor, validateCustomText } from './personalization';

const terminal: Personalizacao = {
  ativa: true,
  obrigatoria: true,
  rotulo: 'Nome no terminal',
  exemplo: 'marina',
  max_caracteres: 12,
  padrao: '^[a-z0-9._-]+$',
  modelo: '{texto}@quarto:~$',
};
const http: Personalizacao = { ativa: true, obrigatoria: false, rotulo: 'Última linha (opcional)', exemplo: null, modelo: null, padrao: null, max_caracteres: 28 };
const opcao = (max: number | null): OpcaoDoProduto => ({
  id: '019b0000-0000-7000-8000-000000000001',
  tipo: 'TAMANHO',
  nivel: null,
  nome: 'opção',
  descricao: null,
  medida_texto: null,
  preco_centavos: 7990,
  preco_pix_centavos: 7751,
  parcelas_sem_juros: 1,
  largura_mm: null,
  altura_mm: null,
  max_caracteres: max,
  recomendada: false,
});
const g = opcao(28);
const m = opcao(22);

describe('personalização', () => {
  it('limite vem da opção, senão do produto', () => {
    expect(maxCharsFor(http, g)).toBe(28);
    expect(maxCharsFor(http, m)).toBe(22);
    expect(maxCharsFor(terminal)).toBe(12);
    expect(maxCharsFor(terminal, opcao(null))).toBe(12);
  });

  it('valida obrigatório, tamanho e regex', () => {
    expect(validateCustomText('', terminal, 12)).toBe('required');
    expect(validateCustomText('', http, 28)).toBeNull();
    expect(validateCustomText('a'.repeat(13), terminal, 12)).toBe('tooLong');
    expect(validateCustomText('Marina', terminal, 12)).toBe('pattern');
    expect(validateCustomText('marina.dev', terminal, 12)).toBeNull();
    expect(validateCustomText('x'.repeat(23), http, maxCharsFor(http, m))).toBe('tooLong');
  });

  it('aplica o texto no modelo ou na última linha', () => {
    expect(applyCustomText(['lucas@quarto:~$', 'whoami'], terminal, 'ana')).toEqual(['ana@quarto:~$', 'whoami']);
    expect(applyCustomText(['HTTP/1.1 200 OK', 'Location: /sala'], http, 'Location: /quarto')).toEqual(['HTTP/1.1 200 OK', 'Location: /quarto']);
    expect(applyCustomText(['a', 'b'], http, '   ')).toEqual(['a', 'b']);
  });
});
