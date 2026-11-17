import type { OpcaoDoProduto, Personalizacao } from '@/api/endpoints';

/** Limite da opção escolhida ou, se ela não define, o do produto (RN-044). */
export function maxCharsFor(p: Personalizacao, opcao?: OpcaoDoProduto): number {
  return opcao?.max_caracteres ?? p.max_caracteres ?? 0;
}

export type CustomTextError = 'required' | 'tooLong' | 'pattern';

/** `max` = limite já resolvido por maxCharsFor (opção escolhida ou padrão do produto). */
export function validateCustomText(text: string, p: Personalizacao, max: number): CustomTextError | null {
  const value = text.trim();
  if (!value) return p.obrigatoria ? 'required' : null;
  if (value.length > max) return 'tooLong';
  if (p.padrao && !new RegExp(p.padrao).test(value)) return 'pattern';
  return null;
}

export function customTextMessage(err: CustomTextError, max: number): string {
  switch (err) {
    case 'required':
      return 'Digite o texto da placa.';
    case 'tooLong':
      return `Máximo de ${max} caracteres para manter a legibilidade.`;
    case 'pattern':
      return 'Tem caractere que essa placa não aceita. Use só os permitidos.';
  }
}

/**
 * Linhas da placa com o texto do cliente.
 * Com `modelo`, o texto preenche a 1ª linha ("{texto}@quarto:~$").
 * Sem modelo, troca a última linha (como o "Location:" do HTTP 200).
 * TODO(decisão): regra de qual linha recebe o texto quando não há modelo (hoje: a última).
 */
export function applyCustomText(lines: string[], p: Personalizacao | undefined, text: string): string[] {
  const value = text.trim();
  if (!p?.ativa || !value) return lines;
  if (p.modelo) return [p.modelo.replace('{texto}', value), ...lines.slice(1)];
  return [...lines.slice(0, -1), value];
}
