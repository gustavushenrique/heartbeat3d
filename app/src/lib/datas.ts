const dataEHora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/**
 * Data curta (dd/mm). "AAAA-MM-DD" (um dia, sem hora) é quebrado à mão: com new Date() ele
 * vira meia-noite em UTC e aparece como o dia anterior no Brasil. Data com hora sai em Brasília.
 */
export function dataCurta(valor: string): string {
  const dia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (dia) return `${dia[3]}/${dia[2]}`;
  return dataEHora.format(new Date(valor)).replace(',', '');
}

/** "AAAA-MM-DD" como dd/mm/aaaa, para frases ("nova previsão 27/11/2026"). */
export function diaPorExtenso(valor: string): string {
  const [a, m, d] = valor.split('-');
  return `${d}/${m}/${a}`;
}

/** Hoje em Brasília, como "AAAA-MM-DD": o mínimo da nova previsão de envio (RN-077). */
export function hojeEmBrasilia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}
