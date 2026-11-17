import type { Cor, Formato, FrasePronta, Montador } from '@/api/endpoints';
import { CUSTOM_PHRASE_ID, type Filament, type PlateBuild } from '@/api/types';
import type { PlateColors, PlateShapeView } from '@/components/ds/PlatePreview/PlatePreview';
import { filamentContrast } from '@/lib/contrast';

/** Placa montada no carrinho: não é um produto do catálogo, e o item usa este id fixo. */
export const ID_DA_PLACA_MONTADA = 'monte-sua-placa';

/**
 * Tudo o que o montador precisa: GET /montador e as cores disponíveis de GET /cores. As cores
 * vêm à parte porque são as mesmas da loja inteira (RN-040).
 */
export interface OpcoesDaPlaca {
  montador: Montador;
  /** Só as disponíveis: cor sem estoque some do montador. */
  cores: Cor[];
}

/** Junta o montador e as cores, deixando só as disponíveis. */
export const opcoesDaPlaca = (montador: Montador, cores: Cor[]): OpcoesDaPlaca => ({ montador, cores: cores.filter((c) => c.disponivel) });

/** Escolhas iniciais, já ajustadas pelo servidor ao que está disponível. */
export function padraoDaPlaca({ montador: { padroes: p } }: OpcoesDaPlaca): PlateBuild {
  return {
    shapeId: p.formato,
    materialId: p.material as PlateBuild['materialId'],
    textureId: p.acabamento,
    baseColor: p.cor_base,
    textColor: p.cor_texto,
    accentColor: p.cor_destaque,
    phraseId: p.frase,
  };
}

/** Proporção e contorno do formato, como a prévia desenha. */
export const vistaDoFormato = (f: Formato): PlateShapeView => ({ aspectRatio: Math.round((f.largura_mm / f.altura_mm) * 100) / 100, rounded: f.arredondado });

/** Medida em centímetros, como a tela mostra ("24 × 12 cm"). */
export const medidaDoFormato = (f: Formato) => `${f.largura_mm / 10} × ${f.altura_mm / 10} cm`;

export function phraseFits(phrase: FrasePronta, shape: Formato): boolean {
  return phrase.linhas.length <= shape.max_linhas && phrase.linhas.every((l) => l.length <= shape.max_caracteres_linha);
}

// ---------- Frase própria (curta) ----------
/** Letras (com acento), números, espaço e pontuação comum. Sem emoji: não dá para imprimir. */
const PRINTABLE = /^[\p{L}\p{N} .,:;!?@#$%&*()[\]{}<>/\\_+=~'"|^`-]*$/u;

/** Limite por linha: o menor entre o da frase própria e o do formato. */
export const customMaxChars = ({ montador: m }: OpcoesDaPlaca, shape?: Formato) =>
  Math.min(m.frase_propria.max_caracteres, shape?.max_caracteres_linha ?? m.frase_propria.max_caracteres);
export const customMaxLines = ({ montador: m }: OpcoesDaPlaca, shape?: Formato) => Math.min(m.frase_propria.max_linhas, shape?.max_linhas ?? m.frase_propria.max_linhas);

/** Linhas digitadas, sem espaços nas pontas e sem linhas vazias no fim. */
export function cleanLines(lines: string[] = []): string[] {
  const out = lines.map((l) => l.replace(/\s+/g, ' ').trim());
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Erro da frase própria, ou null se estiver ok. Mesma regra no front e no servidor. */
export function customPhraseError(o: OpcoesDaPlaca, lines: string[] | undefined, shape?: Formato): string | null {
  const l = cleanLines(lines);
  if (!l.length || !l[0]) return 'Escreva a sua frase (pelo menos a 1ª linha).';
  if (l.length > customMaxLines(o, shape)) return `No máximo ${customMaxLines(o, shape)} linha(s) neste formato.`;
  const max = customMaxChars(o, shape);
  if (l.some((x) => x.length > max)) return `No máximo ${max} caracteres por linha${shape ? ` no formato ${shape.nome.toLowerCase()}` : ''}.`;
  if (l.some((x) => !PRINTABLE.test(x))) return 'Use só letras, números e pontuação comum (sem emoji).';
  return null;
}

export function filamentName(o: OpcoesDaPlaca, f: Filament) {
  return o.cores.find((x) => x.slug === f)?.nome ?? f;
}

/** Cores do montador no formato do PlatePreview: a "cor principal" vai na borda e na 1ª linha. */
export function buildColors(o: OpcoesDaPlaca, b: PlateBuild): PlateColors {
  return {
    name: `base ${filamentName(o, b.baseColor)}, texto ${filamentName(o, b.textColor)}, destaque ${filamentName(o, b.accentColor)}`,
    base: b.baseColor,
    text: b.textColor,
    accent: b.accentColor,
    highlight: b.accentColor,
  };
}

/**
 * Resolve as escolhas nas opções e estima o preço (RN-046): base mais os acréscimos de formato,
 * acabamento e material. É estimativa de tela; quem calcula o valor cobrado é o servidor.
 */
export function resolveBuild(o: OpcoesDaPlaca, b: PlateBuild) {
  const m = o.montador;
  const shape = m.formatos.find((s) => s.slug === b.shapeId);
  const texture = m.acabamentos.find((t) => t.slug === b.textureId);
  const phrase: FrasePronta | undefined =
    b.phraseId === CUSTOM_PHRASE_ID ? { slug: CUSTOM_PHRASE_ID, grupo: 'custom', linhas: cleanLines(b.customLines) } : m.frases.find((p) => p.slug === b.phraseId);
  const material = m.materiais.find((x) => x.slug === b.materialId);
  const priceCents = m.preco_base_centavos + (shape?.acrescimo_centavos ?? 0) + (texture?.acrescimo_centavos ?? 0) + (material?.acrescimo_centavos ?? 0);
  return { shape, texture, phrase, material, colors: buildColors(o, b), priceCents };
}

export type BuildIssue = { level: 'error' | 'warn'; field: 'text' | 'accent' | 'phrase'; message: string };

// Legibilidade: o design system aponta ~3,3:1 e ~3,6:1 como "perde leitura à distância".
const MIN_TEXT_CONTRAST = 4.5;

/** Erros bloqueiam o "Adicionar"; avisos só informam. */
export function buildIssues(o: OpcoesDaPlaca, b: PlateBuild): BuildIssue[] {
  const issues: BuildIssue[] = [];
  const { shape, phrase } = resolveBuild(o, b);
  if (b.textColor === b.baseColor) issues.push({ level: 'error', field: 'text', message: 'O texto some: escolha uma cor de fonte diferente da base.' });
  else {
    const c = filamentContrast(b.textColor, b.baseColor);
    if (c !== null && c < MIN_TEXT_CONTRAST)
      issues.push({ level: 'warn', field: 'text', message: `Pouco contraste entre fonte e base (${c.toFixed(1)}:1). Pode perder leitura de longe.` });
  }
  if (b.accentColor === b.baseColor) issues.push({ level: 'warn', field: 'accent', message: 'A borda e a 1ª linha somem na base: ficam da mesma cor.' });
  if (b.phraseId === CUSTOM_PHRASE_ID) {
    const err = customPhraseError(o, b.customLines, shape);
    if (err) issues.push({ level: 'error', field: 'phrase', message: err });
  } else if (shape && phrase && !phraseFits(phrase, shape)) issues.push({ level: 'error', field: 'phrase', message: `Essa frase não cabe no formato ${shape.nome}.` });
  return issues;
}

/** Cores disponíveis no material escolhido (RN-043). */
export const filamentsFor = (o: OpcoesDaPlaca, material: PlateBuild['materialId']) => o.cores.filter((f) => f.materiais.includes(material));

/** Descrição curta para carrinho/resumo. */
export function buildVariant(o: OpcoesDaPlaca, b: PlateBuild) {
  const { shape, texture } = resolveBuild(o, b);
  return [shape?.nome, texture?.nome, b.materialId.toUpperCase(), `${filamentName(o, b.baseColor)}/${filamentName(o, b.textColor)}/${filamentName(o, b.accentColor)}`]
    .filter(Boolean)
    .join(' · ');
}

// ---------- Link compartilhável da placa montada ----------
const KEYS: Record<string, keyof PlateBuild> = { f: 'shapeId', m: 'materialId', x: 'textureId', b: 'baseColor', t: 'textColor', a: 'accentColor', p: 'phraseId' };

/** Escolhas → query string curta (?f=circulo&m=pla&…&l=linha1&l=linha2). */
export function buildToParams(b: PlateBuild): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, field] of Object.entries(KEYS)) q.set(k, String(b[field]));
  if (b.phraseId === CUSTOM_PHRASE_ID) cleanLines(b.customLines).forEach((l) => q.append('l', l));
  return q;
}

/** Query string → escolhas válidas (o que não existir nas opções atuais fica no padrão). */
export function paramsToBuild(o: OpcoesDaPlaca, q: URLSearchParams): PlateBuild {
  const d = padraoDaPlaca(o);
  const m = o.montador;
  const has = <T extends { slug: string }>(list: T[], v: string | null) => (v && list.some((x) => x.slug === v) ? v : null);
  const materialId = (has(m.materiais, q.get('m')) as PlateBuild['materialId'] | null) ?? d.materialId;
  const colors = filamentsFor(o, materialId);
  const phrase = q.get('p') === CUSTOM_PHRASE_ID ? CUSTOM_PHRASE_ID : (has(m.frases, q.get('p')) ?? d.phraseId);
  return {
    shapeId: has(m.formatos, q.get('f')) ?? d.shapeId,
    materialId,
    textureId: has(m.acabamentos, q.get('x')) ?? d.textureId,
    baseColor: has(colors, q.get('b')) ?? d.baseColor,
    textColor: has(colors, q.get('t')) ?? d.textColor,
    accentColor: has(colors, q.get('a')) ?? d.accentColor,
    phraseId: phrase,
    ...(phrase === CUSTOM_PHRASE_ID ? { customLines: q.getAll('l').slice(0, m.frase_propria.max_linhas) } : {}),
  };
}
