// Gera docs/negocio/catalogo.md a partir de mocks/produtos.json (fonte única das fichas).
// Uso: npm run docs:catalogo
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { products } = JSON.parse(readFileSync(join(root, 'mocks/produtos.json'), 'utf8'));
const builder = JSON.parse(readFileSync(join(root, 'mocks/montagem.json'), 'utf8'));
const reg = JSON.parse(readFileSync(join(root, 'mocks/personalizacao.json'), 'utf8'));
const avail = (l) => l.filter((x) => x.available);

const CATS = [
  ['decoracao', 'Placas decorativas'],
  ['personalizaveis', 'Placas personalizáveis'],
  ['chaveiros', 'Chaveiros personalizados'],
  ['escritorio', 'Escritório e produtividade'],
  ['gamer', 'Setup gamer'],
  ['utilidades', 'Utilidades do dia a dia'],
];
const PAL = { dark: 'Dark Mode', light: 'Light Mode', build: 'Build Passing', deep: 'Deep Blue' };
const KIND = { placa: 'Placa', chaveiro: 'Chaveiro', acessorio: 'Produto específico (3 opções)' };
const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const esc = (s) => String(s).replace(/\|/g, '\\|');

const out = [];
out.push('# Catálogo de produtos');
out.push('');
out.push('> **Gerado a partir de `app/mocks/produtos.json`. Não edite à mão:** altere o JSON e rode `npm run docs:catalogo`.');
out.push('> Preços são **valores de teste** do mock. Tudo marcado com `[DEFINIR]` ou `[CONFIRMAR]` depende de teste de impressão ou de decisão.');
out.push('');
out.push(`**${products.length} produtos** + o montador "Monte sua placa".`);
out.push('');
out.push('## Regras do catálogo');
out.push('');
out.push('- **Placas e chaveiros:** muitas opções de frase; cores pelas 4 paletas; acabamento fixo por modelo (lisa, texturizada, efeito fibra de carbono, diamante). Todas impressas de cabeça para baixo, texto rente, sem relevo.');
out.push('- **Produtos específicos** (suportes, organizadores, utilidades): **sempre 3 opções**.');
out.push('  - **Essencial:** menor e mais barata.');
out.push('  - **Padrão:** intermediária, a que deve vender mais. Vem selecionada e marcada como "Mais escolhido".');
out.push('  - **Premium:** mais cara, para poucos clientes.');
out.push('- Cores dos produtos específicos: base + detalhe, pelas mesmas 4 paletas.');
out.push('');
out.push('## Resumo');
out.push('');
out.push('| Categoria | Produtos | Tipo |');
out.push('|---|---|---|');
for (const [id, name] of CATS) {
  const list = products.filter((p) => p.category === id);
  out.push(`| ${name} | ${list.length} | ${[...new Set(list.map((p) => KIND[p.kind]))].join(', ')} |`);
}
out.push('');

for (const [id, name] of CATS) {
  out.push(`## ${name}`);
  out.push('');
  for (const p of products.filter((x) => x.category === id)) {
    out.push(`### ${p.title}`);
    out.push('');
    out.push(`\`${p.slug}\` · ${KIND[p.kind]}${p.subcategory ? ` · ${p.subcategory.name}` : ''}${p.badge ? ` · ${p.badge}` : ''}`);
    out.push('');
    out.push(p.description);
    out.push('');
    out.push('| Campo | Valor |');
    out.push('|---|---|');
    if (p.previewLines?.length) out.push(`| Texto da placa | ${p.previewLines.map((l) => `\`${esc(l.trim())}\``).join(' / ')} |`);
    out.push(`| Material | ${p.materials.map((m) => `${m.label}${m.priceDeltaCents ? ` (+${brl(m.priceDeltaCents)})` : ''}`).join(' · ')} |`);
    out.push(`| Cores | ${p.palettes.map((x) => PAL[x] + (x === p.defaultPalette ? ' (padrão)' : '')).join(', ')} |`);
    if (p.finish) out.push(`| Acabamento | ${p.finish.name} (fixo) |`);
    if (!p.tiers) out.push(`| Tamanhos | ${p.sizes.map((s) => s.label).join(' · ')} |`);
    if (p.personalization?.enabled)
      out.push(`| Personalização | ${p.personalization.label}${p.personalization.required ? ' (obrigatório)' : ''} · até ${p.personalization.defaultMaxChars} caracteres |`);
    for (const s of p.specs) out.push(`| ${s.label} | ${esc(s.value)} |`);
    out.push(`| Prazo de produção | ${p.productionDays} dias úteis |`);
    out.push(`| Preço (teste) | ${p.tiers ? 'a partir de ' : ''}${brl(p.basePriceCents)} |`);
    out.push(`| Imagem | ${p.kind === 'acessorio' ? `ilustração provisória \`${p.art}\`` : 'prévia gerada pela loja'} · **foto real pendente** |`);
    out.push('');
    if (p.tiers) {
      out.push('| Opção | O que é | Medida | Preço (teste) |');
      out.push('|---|---|---|---|');
      for (const t of p.tiers)
        out.push(`| **${t.label}**${t.recommended ? ' ★ mais escolhido' : ''} | ${esc(t.description)} | ${esc(t.sizeLabel)} | ${brl(p.basePriceCents + t.priceDeltaCents)} |`);
      out.push('');
    }
  }
}

out.push('## Monte sua placa (montador)');
out.push('');
out.push(`Preço base (teste) ${brl(builder.basePriceCents)} · produção ${builder.productionDays} dias úteis.`);
out.push('');
out.push(`- **Formatos:** ${avail(reg.shapes).map((s) => `${s.name} (${s.widthCm} × ${s.heightCm} cm, até ${s.maxLines} linhas)`).join(' · ')}`);
out.push(`- **Acabamentos:** ${avail(reg.finishes).map((t) => t.name).join(' · ')}`);
out.push(`- **Cores:** ${avail(reg.filaments).map((f) => `${f.name} \`${f.hex}\``).join(', ')} (base, fonte e cor principal)`);
out.push('');
out.push('> Cores, formatos e acabamentos vêm do cadastro do admin (Personalização → `mocks/personalizacao.json`). Só os disponíveis aparecem na loja.');
out.push(`- **Frases:** ${builder.phrases.length} (${[...new Set(builder.phrases.map((p) => p.tag))].join(', ')})`);
out.push('');
writeFileSync(join(root, '../docs/negocio/catalogo.md'), out.join('\n'));
console.log(`docs/negocio/catalogo.md: ${products.length} produtos`);
