// O produtos.json no formato antigo, para os mocks que ainda não migraram: pedidos de exemplo
// do admin (módulo 9), financeiro (11), fila pública e lista de espera (12). O catálogo da loja
// vem da API desde o módulo 3; estes tipos existem só para esses mocks lerem o arquivo, e saem
// com o último deles.
import produtosJson from '../../mocks/produtos.json';

export type NivelDoMock = 'essencial' | 'padrao' | 'premium';

export interface ProdutoDoMock {
  id: string;
  slug: string;
  title: string;
  category: string;
  kind: 'placa' | 'chaveiro' | 'acessorio';
  typeLabel: string;
  subcategory?: { id: string; name: string };
  finish?: { id: string; name: string };
  art?: string;
  basePriceCents: number;
  previewLines: string[];
  palettes: string[];
  productionDays: number;
  availability?: 'disponivel' | 'em_breve';
  expectedLabel?: string;
  sizes: { id: string; label: string; priceDeltaCents: number }[];
  materials: { id: 'pla' | 'petg'; priceDeltaCents: number }[];
  tiers?: { id: NivelDoMock; label: string; priceDeltaCents: number }[];
}

export const produtosDoMock = produtosJson.products as unknown as ProdutoDoMock[];

export const produtoDoMockPorTitulo = (titulo: string) => produtosDoMock.find((p) => p.title === titulo);
