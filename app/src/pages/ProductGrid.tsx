import type { ReactNode } from 'react';
import type { ProdutoResumo } from '@/api/endpoints';
import { ProductCard, ProductCardSkeleton } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, paletasDosSlugs, usePaletteMap } from '@/lib/palettes';
import styles from './ProductGrid.module.css';

/** Grade do catálogo: repeat(auto-fill, minmax(264px, 1fr)), gap space-6. */
export function ProductGrid({
  products,
  loading,
  skeletons = 8,
  lead,
  headingLevel,
}: {
  products?: ProdutoResumo[];
  loading?: boolean;
  skeletons?: number;
  /** Card extra no começo da grade (ex.: destaque do montador). */
  lead?: ReactNode;
  /** 2 quando a grade vem logo depois do h1 da página. */
  headingLevel?: 2 | 3;
}) {
  const { map } = usePaletteMap();
  if (loading) {
    return (
      <div className={styles.grid} aria-busy="true" aria-label="Carregando produtos">
        {Array.from({ length: skeletons }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    );
  }
  return (
    <ul className={styles.grid}>
      {lead && <li className={styles.cell}>{lead}</li>}
      {(products ?? []).map((p) => (
        <li key={p.id} className={styles.cell}>
          <ProductCard
            to={`/produto/${p.slug}`}
            title={p.titulo}
            category={p.tipo_rotulo}
            // RN-054: com mais de uma opção, o preço é o "a partir de" calculado pelo servidor.
            price={`${p.quantidade_opcoes > 1 ? 'a partir de ' : ''}${formatMoney(p.preco_a_partir_de_centavos)}`}
            palette={coresDoSlug(map, p.paleta_padrao)}
            lines={p.linhas_previa}
            palettes={paletasDosSlugs(map, p.paletas)}
            badge={p.selo ?? undefined}
            finish={p.acabamento}
            kind={p.tipo}
            art={p.ilustracao ?? undefined}
            tierCount={p.tipo === 'ACESSORIO' ? p.quantidade_opcoes : undefined}
            headingLevel={headingLevel}
            comingSoon={p.disponibilidade === 'EM_BREVE' ? (p.previsao_texto ?? true) : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
