import type { Personalization, SizeOption } from '@/api/types';

/** Limite do tamanho escolhido ou, se não houver, o padrão do modelo. */
export function maxCharsFor(p: Personalization, size?: SizeOption): number {
  return size?.maxCustomChars ?? p.defaultMaxChars;
}

export type CustomTextError = 'required' | 'tooLong' | 'pattern';

/** `max` = limite já resolvido por maxCharsFor (tamanho escolhido ou padrão do modelo). */
export function validateCustomText(text: string, p: Personalization, max: number): CustomTextError | null {
  const value = text.trim();
  if (!value) return p.required ? 'required' : null;
  if (value.length > max) return 'tooLong';
  if (p.pattern && !new RegExp(p.pattern).test(value)) return 'pattern';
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
 * Com `template`, o texto preenche a 1ª linha ("{texto}@quarto:~$").
 * Sem template, troca a última linha (como o "Location:" do HTTP 200).
 * TODO(decisão): regra de qual linha recebe o texto quando não há template (hoje: a última).
 */
export function applyCustomText(lines: string[], p: Personalization | undefined, text: string): string[] {
  const value = text.trim();
  if (!p?.enabled || !value) return lines;
  if (p.template) return [p.template.replace('{texto}', value), ...lines.slice(1)];
  return [...lines.slice(0, -1), value];
}
