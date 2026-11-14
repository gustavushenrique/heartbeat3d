// Recursos de "personalidade" da loja (mock): fila pública, kits, changelog, newsletter, lista de espera e orçamentos B2B.
import kitsJson from '../../mocks/kits.json';
import changelogJson from '../../mocks/changelog.json';
import produtosJson from '../../mocks/produtos.json';
import type { ChangelogEntry, Kit, KitItem, ProductDetail, PublicQueue, Quote, WaitlistSummary } from '@/api/types';
import { adminRows } from './db';

type Raw = ProductDetail;
const products = produtosJson.products as unknown as Raw[];
const bySlug = (slug: string) => products.find((p) => p.slug === slug);

// ---------- Na fila agora ----------
// Cidades de exemplo (o pedido real tem a cidade do endereço; nunca o nome do cliente).
const CITIES = ['Uberlândia/MG', 'São Paulo/SP', 'Belo Horizonte/MG', 'Curitiba/PR', 'Recife/PE', 'Porto Alegre/RS', 'Goiânia/GO', 'Campinas/SP'];
// TODO(decisão): capacidade real por dia (peças) para calcular o prazo atual.
const PIECES_PER_DAY = 6;
const BASE_LEAD_DAYS = 3;

export function publicQueue(): PublicQueue {
  const printing = adminRows
    .filter((r) => r.status === 'imprimindo')
    .map((r, i) => {
      const p = products.find((x) => x.title === r.productTitle);
      const type = p?.typeLabel ?? 'Peça';
      const palette = r.paletteId ? { dark: 'Dark Mode', light: 'Light Mode', build: 'Build Passing', deep: 'Deep Blue' }[r.paletteId] : 'cores livres';
      return { label: `${type} · ${palette}`, city: CITIES[(Number(r.number) + i) % CITIES.length]! };
    });
  const queued = adminRows.filter((r) => r.status === 'pago' || r.status === 'fila').length;
  return { printing, queued, leadDays: BASE_LEAD_DAYS + Math.ceil(queued / PIECES_PER_DAY), updatedAt: new Date().toISOString() };
}

// ---------- Kits ----------
interface RawKit {
  id: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  items: { slug: string; tierId?: string; quantity: number }[];
  defaultPalette: Kit['defaultPalette'];
  palettes: Kit['palettes'];
  discountPct: number;
}

export function listKits(): Kit[] {
  return (kitsJson.kits as RawKit[]).map((k) => {
    const items: KitItem[] = k.items.map((it) => {
      const p = bySlug(it.slug)!;
      const tier = p.tiers?.find((t) => t.id === it.tierId);
      return {
        productId: p.id,
        slug: p.slug,
        title: p.title,
        ...(tier ? { tierId: tier.id, tierLabel: tier.label } : {}),
        quantity: it.quantity,
        kind: p.kind,
        ...(p.art ? { art: p.art } : {}),
        previewLines: p.previewLines,
        ...(p.finish ? { finish: p.finish } : {}),
      };
    });
    const full = k.items.reduce((sum, it) => {
      const p = bySlug(it.slug)!;
      const tier = p.tiers?.find((t) => t.id === it.tierId);
      return sum + (p.basePriceCents + (tier?.priceDeltaCents ?? 0)) * it.quantity;
    }, 0);
    // TODO(decisão): desconto real dos kits.
    const price = Math.ceil((full * (1 - k.discountPct / 100) + 10) / 100) * 100 - 10;
    const days = Math.max(...k.items.map((it) => bySlug(it.slug)!.productionDays));
    return { id: k.id, slug: k.slug, title: k.title, tagline: k.tagline, description: k.description, items, defaultPalette: k.defaultPalette, palettes: k.palettes, priceCents: price, fullPriceCents: full, productionDays: days };
  });
}
export const findKit = (idOrSlug: string) => listKits().find((k) => k.id === idOrSlug || k.slug === idOrSlug);

// ---------- Changelog ----------
export const changelog = (): ChangelogEntry[] => changelogJson.entries;

// ---------- Newsletter, lista de espera, orçamentos (memória) ----------
const fresh = () => ({
  newsletter: new Set<string>(),
  waitlist: new Map<string, Set<string>>([
    ['organizador-pendrive-sd', new Set(['lucas@exemplo.com', 'carla@exemplo.com'])],
    ['aparador-de-livros', new Set(['marina@exemplo.com'])],
  ]),
  quotes: [
    {
      id: 'orc_1',
      number: '0001',
      createdAt: '2026-11-12T13:00:00Z',
      status: 'em_contato',
      company: 'Empresa Exemplo Ltda.',
      contactName: 'Bruno Alves',
      email: 'bruno@exemplo.com',
      phone: '(34) 99876-5432',
      kind: 'sala_reuniao',
      quantity: 8,
      neededBy: '2026-12-05',
      message: 'Queremos placas para as 8 salas de reunião, cada uma com o nome de um protocolo (HTTP, SMTP, FTP…).',
    },
  ] as Quote[],
});
export const extras = fresh();
export function resetExtras() {
  Object.assign(extras, fresh());
}

export function waitlistSummary(): WaitlistSummary[] {
  return products
    .filter((p) => (p as Raw & { availability?: string }).availability === 'em_breve')
    .map((p) => ({ slug: p.slug, title: p.title, expectedLabel: (p as Raw & { expectedLabel?: string }).expectedLabel, count: extras.waitlist.get(p.slug)?.size ?? 0 }))
    .sort((a, b) => b.count - a.count);
}
