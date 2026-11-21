// Aritmética de datas "AAAA-MM-DD" para o calendário. Tudo em UTC e com números: `new Date("2026-11-15")`
// é lido como meia-noite UTC e vira o dia anterior no Brasil (docs/base/stack.md).

export interface Dia {
  ano: number;
  mes: number; // 1 a 12
  dia: number;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** "2026-11-21" → { ano, mes, dia }; qualquer outra coisa → null. */
export function lerIso(iso: string | undefined | null): Dia | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  const d = { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
  return d.mes >= 1 && d.mes <= 12 && d.dia >= 1 && d.dia <= diasNoMes(d.ano, d.mes) ? d : null;
}

export const paraIso = (d: Dia) => `${d.ano}-${doisDigitos(d.mes)}-${doisDigitos(d.dia)}`;

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** 0 = domingo: a semana do calendário começa no domingo, como no Brasil. */
export function diaDaSemana(d: Dia): number {
  return new Date(Date.UTC(d.ano, d.mes - 1, d.dia)).getUTCDay();
}

export function somarDias(d: Dia, n: number): Dia {
  const t = new Date(Date.UTC(d.ano, d.mes - 1, d.dia + n));
  return { ano: t.getUTCFullYear(), mes: t.getUTCMonth() + 1, dia: t.getUTCDate() };
}

/** Soma meses mantendo o dia, ou o último dia do mês quando ele não existe (31/01 + 1 → 28/02). */
export function somarMeses(d: Dia, n: number): Dia {
  const total = d.ano * 12 + (d.mes - 1) + n;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  return { ano, mes, dia: Math.min(d.dia, diasNoMes(ano, mes)) };
}

/** Hoje em Brasília: é o "hoje" da loja, não o do fuso da máquina. */
export function hoje(): Dia {
  return lerIso(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))!;
}

/** "AAAA-MM-DD" compara como texto: serve para limite mínimo e máximo. */
export const foraDoLimite = (iso: string, min?: string, max?: string) => (!!min && iso < min) || (!!max && iso > max);

/** "21/11/2026" (o que a pessoa vê e digita). */
export const paraTexto = (iso: string) => {
  const d = lerIso(iso);
  return d ? `${doisDigitos(d.dia)}/${doisDigitos(d.mes)}/${d.ano}` : '';
};

/** Lê o que foi digitado: "21/11/2026" → "2026-11-21"; incompleto ou inexistente → null. */
export function lerTexto(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!m) return null;
  const d = { ano: Number(m[3]), mes: Number(m[2]), dia: Number(m[1]) };
  return lerIso(paraIso(d)) ? paraIso(d) : null;
}

/** Máscara de digitação: só números, com as barras no lugar. */
export function mascararData(texto: string): string {
  const n = texto.replace(/\D/g, '').slice(0, 8);
  if (n.length <= 2) return n;
  if (n.length <= 4) return `${n.slice(0, 2)}/${n.slice(2)}`;
  return `${n.slice(0, 2)}/${n.slice(2, 4)}/${n.slice(4)}`;
}

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const DIAS_DA_SEMANA = [
  { curto: 'D', nome: 'domingo' },
  { curto: 'S', nome: 'segunda-feira' },
  { curto: 'T', nome: 'terça-feira' },
  { curto: 'Q', nome: 'quarta-feira' },
  { curto: 'Q', nome: 'quinta-feira' },
  { curto: 'S', nome: 'sexta-feira' },
  { curto: 'S', nome: 'sábado' },
];

/** "21 de novembro de 2026, sábado": o nome do dia para leitor de tela. */
export const nomeDoDia = (d: Dia) => `${d.dia} de ${MESES[d.mes - 1]} de ${d.ano}, ${DIAS_DA_SEMANA[diaDaSemana(d)]!.nome}`;

/** As 6 semanas que o mês ocupa na grade, começando no domingo antes do dia 1. */
export function semanasDoMes(ano: number, mes: number): Dia[][] {
  const primeiro = { ano, mes, dia: 1 };
  let atual = somarDias(primeiro, -diaDaSemana(primeiro));
  const semanas: Dia[][] = [];
  for (let s = 0; s < 6; s++) {
    const semana: Dia[] = [];
    for (let i = 0; i < 7; i++) {
      semana.push(atual);
      atual = somarDias(atual, 1);
    }
    semanas.push(semana);
  }
  return semanas;
}
