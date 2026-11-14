import type { ReactNode } from 'react';
import type { ProductSummary } from '@/api/types';
import { ProductCard, ProductCardSkeleton } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { categoryLabel } from '@/lib/labels';
import { usePaletteMap } from '@/lib/palettes';
import styles from './ProductGrid.module.css';

/** Grade do catálogo: repeat(auto-fill, minmax(264px, 1fr)), gap space-6. */
export function ProductGrid({
  products,
  loading,
  skeletons = 8,
  lead,
  headingLevel,
}: {
  products?: ProductSummary[];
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
            title={p.title}
            category={p.typeLabel ?? categoryLabel[p.category]}
            price={`${p.tierCount ? 'a partir de ' : ''}${formatMoney(p.basePriceCents)}`}
            palette={map.get(p.defaultPalette)}
            lines={p.previewLines}
            palettes={p.palettes.map((id) => map.get(id)).filter((x) => !!x)}
            badge={p.badge}
            finish={p.finish}
            kind={p.kind}
            art={p.art}
            tierCount={p.tierCount}
            headingLevel={headingLevel}
            comingSoon={p.availability === 'em_breve' ? (p.expectedLabel ?? true) : undefined}
          />
        </li>
      ))}
    </ul>
  );
}
