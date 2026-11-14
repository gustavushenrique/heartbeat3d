import { onlyDigits } from './masks';

/** CPF com dígitos verificadores. Rejeita sequências repetidas (111.111.111-11). */
export function isValidCpf(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export const isValidCep = (value: string) => /^\d{8}$/.test(onlyDigits(value));

/** Celular com DDD (11 dígitos, 9 na frente) ou fixo (10 dígitos). WhatsApp costuma ser celular. */
export function isValidPhone(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length === 11) return /^[1-9]{2}9\d{8}$/.test(d);
  return d.length === 10 && /^[1-9]{2}[2-5]\d{7}$/.test(d);
}

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;
