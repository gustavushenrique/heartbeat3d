// Confere o contraste (WCAG) dos pares de texto/fundo usados na interface, nos dois temas.
// Uso: npm run a11y:contraste  — sai com código 1 se algum par obrigatório falhar.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/styles/tokens.css'), 'utf8');
const block = (sel) => {
  const m = css.match(new RegExp(`${sel.replace(/[[\]"=]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  return Object.fromEntries([...(m?.[1] ?? '').matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((x) => [x[1], x[2]]));
};
const light = block(':root, [data-theme="light"]');
const dark = { ...light, ...block('[data-theme="dark"]') };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

// [texto, fundo, mínimo, onde aparece]. 4.5 = texto normal; 3 = texto grande, ícones e bordas de controle.
const PAIRS = [
  ['ink', 'bg', 4.5, 'texto principal na página'],
  ['ink', 'surface', 4.5, 'texto em cards e painéis'],
  ['ink', 'surface-sunken', 4.5, 'texto em opção selecionada'],
  ['ink-muted', 'bg', 4.5, 'texto secundário na página'],
  ['ink-muted', 'surface', 4.5, 'texto secundário em cards'],
  ['ink-muted', 'surface-sunken', 4.5, 'texto secundário em áreas afundadas'],
  ['verde', 'surface', 4.5, 'links e botão fantasma'],
  ['verde', 'bg', 4.5, 'links na página'],
  ['on-verde', 'verde', 4.5, 'texto do botão primário'],
  ['on-verde', 'verde-hover', 4.5, 'botão primário no hover'],
  ['marinho', 'surface', 4.5, 'logo, títulos, números'],
  ['marinho', 'marinho-soft', 4.5, 'badge Pago/Personalizável'],
  ['ink', 'marinho-soft', 4.5, 'avisos em marinho-soft'],
  ['verde-hover', 'verde-soft', 4.5, 'badge Enviado (usa verde-hover)'],
  ['warn', 'warn-soft', 4.5, 'badge Imprimindo'],
  ['ink', 'warn-soft', 4.5, 'avisos amarelos'],
  ['danger', 'danger-soft', 4.5, 'badge Atrasado'],
  ['danger', 'surface', 4.5, 'erros de campo'],
  ['warn', 'surface', 4.5, 'textos de aviso'],
  ['ink-muted', 'marinho-soft', 4.5, 'texto secundário em marinho-soft'],
  ['line-strong', 'surface', 3, 'borda de inputs e controles'],
  ['focus', 'surface', 3, 'anel de foco'],
  ['focus', 'bg', 3, 'anel de foco na página'],
  ['bg', 'ink', 4.5, 'chip de filtro selecionado'],
];
const WHITE = [['#ffffff', 'marinho-fill', 4.5, 'texto branco no menu do admin e faixas']];

let fail = 0;
for (const [name, t] of [['claro', light], ['escuro', dark]]) {
  console.log(`\n== Tema ${name}`);
  for (const [fg, bg, min, where] of [...PAIRS, ...WHITE]) {
    const a = fg.startsWith('#') ? fg : t[fg];
    const b = t[bg];
    const r = ratio(a, b);
    const ok = r >= min;
    if (!ok) fail++;
    console.log(`${ok ? 'ok  ' : 'FALHA'} ${r.toFixed(2).padStart(5)}:1 (mín ${min})  ${fg} sobre ${bg}  — ${where}`);
  }
}
console.log(fail ? `\n${fail} par(es) abaixo do mínimo.` : '\nTodos os pares passam.');
process.exit(fail ? 1 : 0);
