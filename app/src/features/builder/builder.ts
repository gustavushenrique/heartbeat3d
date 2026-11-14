import { CUSTOM_PHRASE_ID, type BuilderOptions, type Filament, type Phrase, type PlateBuild, type PlateShape } from '@/api/types';
import type { PlateColors } from '@/components/ds/PlatePreview/PlatePreview';
import { filamentContrast } from '@/lib/contrast';

export function phraseFits(phrase: Phrase, shape: PlateShape): boolean {
  return phrase.lines.length <= shape.maxLines && phrase.lines.every((l) => l.length <= shape.maxCharsPerLine);
}

// ---------- Frase própria (curta) ----------
/** Letras (com acento), números, espaço e pontuação comum. Sem emoji: não dá para imprimir. */
const PRINTABLE = /^[\p{L}\p{N} .,:;!?@#$%&*()[\]{}<>/\\_+=~'"|^`-]*$/u;

/** Limite por linha: o menor entre o da frase própria e o do formato. */
export const customMaxChars = (o: BuilderOptions, shape?: PlateShape) => Math.min(o.customPhrase.maxChars, shape?.maxCharsPerLine ?? o.customPhrase.maxChars);
export const customMaxLines = (o: BuilderOptions, shape?: PlateShape) => Math.min(o.customPhrase.maxLines, shape?.maxLines ?? o.customPhrase.maxLines);

/** Linhas digitadas, sem espaços nas pontas e sem linhas vazias no fim. */
export function cleanLines(lines: string[] = []): string[] {
  const out = lines.map((l) => l.replace(/\s+/g, ' ').trim());
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Erro da frase própria, ou null se estiver ok. Mesma regra no front e no servidor. */
export function customPhraseError(o: BuilderOptions, lines: string[] | undefined, shape?: PlateShape): string | null {
  const l = cleanLines(lines);
  if (!l.length || !l[0]) return 'Escreva a sua frase (pelo menos a 1ª linha).';
  if (l.length > customMaxLines(o, shape)) return `No máximo ${customMaxLines(o, shape)} linha(s) neste formato.`;
  const max = customMaxChars(o, shape);
  if (l.some((x) => x.length > max)) return `No máximo ${max} caracteres por linha${shape ? ` no formato ${shape.name.toLowerCase()}` : ''}.`;
  if (l.some((x) => !PRINTABLE.test(x))) return 'Use só letras, números e pontuação comum (sem emoji).';
  return null;
}

export function filamentName(o: BuilderOptions, f: Filament) {
  return o.filaments.find((x) => x.id === f)?.name ?? f;
}

/** Cores do montador no formato do PlatePreview: a "cor principal" vai na borda e na 1ª linha. */
export function buildColors(o: BuilderOptions, b: PlateBuild): PlateColors {
  return {
    name: `base ${filamentName(o, b.baseColor)}, texto ${filamentName(o, b.textColor)}, destaque ${filamentName(o, b.accentColor)}`,
    base: b.baseColor,
    text: b.textColor,
    accent: b.accentColor,
    highlight: b.accentColor,
  };
}

export function resolveBuild(o: BuilderOptions, b: PlateBuild) {
  const shape = o.shapes.find((s) => s.id === b.shapeId);
  const texture = o.textures.find((t) => t.id === b.textureId);
  const phrase: Phrase | undefined =
    b.phraseId === CUSTOM_PHRASE_ID ? { id: CUSTOM_PHRASE_ID, tag: 'custom', lines: cleanLines(b.customLines) } : o.phrases.find((p) => p.id === b.phraseId);
  const material = o.materials.find((m) => m.id === b.materialId);
  const priceCents = o.basePriceCents + (shape?.priceDeltaCents ?? 0) + (texture?.priceDeltaCents ?? 0) + (material?.priceDeltaCents ?? 0);
  return { shape, texture, phrase, material, colors: buildColors(o, b), priceCents };
}

export type BuildIssue = { level: 'error' | 'warn'; field: 'text' | 'accent' | 'phrase'; message: string };

// Legibilidade: o design system aponta ~3,3:1 e ~3,6:1 como "perde leitura à distância".
const MIN_TEXT_CONTRAST = 4.5;

/** Erros bloqueiam o "Adicionar"; avisos só informam. */
export function buildIssues(o: BuilderOptions, b: PlateBuild): BuildIssue[] {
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
  } else if (shape && phrase && !phraseFits(phrase, shape)) issues.push({ level: 'error', field: 'phrase', message: `Essa frase não cabe no formato ${shape.name}.` });
  return issues;
}

/** Cores que existem no material escolhido. */
export const filamentsFor = (o: BuilderOptions, material: PlateBuild['materialId']) => o.filaments.filter((f) => f.materials.includes(material));

/** Descrição curta para carrinho/resumo. */
export function buildVariant(o: BuilderOptions, b: PlateBuild) {
  const { shape, texture } = resolveBuild(o, b);
  return [shape?.name, texture?.name, b.materialId.toUpperCase(), `${filamentName(o, b.baseColor)}/${filamentName(o, b.textColor)}/${filamentName(o, b.accentColor)}`]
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
export function paramsToBuild(o: BuilderOptions, q: URLSearchParams): PlateBuild {
  const d = o.defaults;
  const has = <T extends { id: string }>(list: T[], v: string | null) => (v && list.some((x) => x.id === v) ? v : null);
  const materialId = (has(o.materials, q.get('m')) as PlateBuild['materialId'] | null) ?? d.materialId;
  const colors = filamentsFor(o, materialId);
  const phrase = q.get('p') === CUSTOM_PHRASE_ID ? CUSTOM_PHRASE_ID : (has(o.phrases, q.get('p')) ?? d.phraseId);
  return {
    shapeId: has(o.shapes, q.get('f')) ?? d.shapeId,
    materialId,
    textureId: has(o.textures, q.get('x')) ?? d.textureId,
    baseColor: has(colors, q.get('b')) ?? d.baseColor,
    textColor: has(colors, q.get('t')) ?? d.textColor,
    accentColor: has(colors, q.get('a')) ?? d.accentColor,
    phraseId: phrase,
    ...(phrase === CUSTOM_PHRASE_ID ? { customLines: q.getAll('l').slice(0, o.customPhrase.maxLines) } : {}),
  };
}
