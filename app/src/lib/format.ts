const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Centavos (inteiro) → "R$ 49,90". */
export const formatMoney = (cents: number): string => brl.format(cents / 100);

const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
const dateShortFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

/** Aceita ISO completo ou "YYYY-MM-DD" (tratado como meio-dia UTC para não virar o dia anterior em SP). */
function parse(iso: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
}

export const formatDate = (iso: string): string => dateFmt.format(parse(iso));
export const formatDateShort = (iso: string): string => dateShortFmt.format(parse(iso));

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
