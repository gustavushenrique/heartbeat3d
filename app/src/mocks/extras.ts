// Recursos de "personalidade" da loja (mock): changelog, newsletter, lista de espera e orçamentos B2B.
// A fila pública saiu daqui na entrega 9.3: vem da API (GET /fila).
// Os kits saíram daqui no módulo 3: vêm da API (GET /kits).
import changelogJson from '../../mocks/changelog.json';
import type { ChangelogEntry, Quote, WaitlistSummary } from '@/api/types';
import { produtosDoMock as products } from './produtosDoMock';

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
    .filter((p) => p.availability === 'em_breve')
    .map((p) => ({ slug: p.slug, title: p.title, expectedLabel: p.expectedLabel, count: extras.waitlist.get(p.slug)?.size ?? 0 }))
    .sort((a, b) => b.count - a.count);
}
