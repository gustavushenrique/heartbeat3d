import { Link } from 'react-router-dom';
import type { Paleta, TipoDeProduto } from '@/api/endpoints';
import { Badge, type BadgeTone } from '../Badge/Badge';
import { PlatePreview, type PlateColors } from '../PlatePreview/PlatePreview';
import { ProductVisual } from '../ProductVisual/ProductVisual';
import { coresDaPaleta, filVar } from '@/lib/palettes';
import { Swatches } from '../PalettePicker/Swatches';
import styles from './ProductCard.module.css';

export interface ProductCardProps {
  title: string;
  category: string;
  price: string;
  palette?: PlateColors;
  lines: string[];
  /** Paletas oferecidas (swatches). Ignorado se houver badge. */
  palettes?: Paleta[];
  badge?: string;
  badgeTone?: BadgeTone;
  /** Acabamento fixo do modelo (slug da textura e nome). */
  finish?: { slug: string; nome: string } | null;
  kind?: TipoDeProduto;
  art?: string;
  /** Quantidade de opções (aparece no lugar do acabamento). */
  tierCount?: number;
  /** Nível do título (2 quando a página não tem h2 antes da grade). */
  headingLevel?: 2 | 3;
  /** Produto em desenvolvimento: mostra "Em breve" no lugar do selo. */
  comingSoon?: string | true;
  to: string;
}

/** O card inteiro é um link. Hover/foco: sobe 6px, sombra maior, placa cresce 4% e inclina -1°. */
export function ProductCard({ title, category, price, palette, lines, palettes = [], badge, badgeTone = 'marinho', finish, kind, art, tierCount, headingLevel = 3, comingSoon, to }: ProductCardProps) {
  const Title = headingLevel === 2 ? 'h2' : 'h3';
  const meta = finish?.nome ?? (tierCount && tierCount > 1 ? `${tierCount} opções` : undefined);
  return (
    <Link to={to} className={styles.card}>
      <div className={styles.media}>
        <ProductVisual kind={kind} art={art} palette={palette} lines={lines} size="md" texture={finish?.slug} bare className={styles.plate} label={title} />
      </div>
      <div className={styles.body}>
        <span className="eyebrow">
          {category}
          {meta && <span className={styles.finish}> · {meta}</span>}
        </span>
        <Title className={styles.title}>{title}</Title>
        <div className={styles.foot}>
          <span className={styles.price}>{price}</span>
          {comingSoon ? (
            <Badge tone="neutral" icon="clock">
              Em breve{typeof comingSoon === 'string' ? ` · ${comingSoon}` : ''}
            </Badge>
          ) : badge ? (
            <Badge tone={badgeTone}>{badge}</Badge>
          ) : (
            <span className={styles.swatches}>
              <span className="visually-hidden">{`${palettes.length} paletas: ${palettes.map((p) => p.nome).join(', ')}`}</span>
              {kind === 'ACESSORIO'
                ? palettes.map((p) => <span key={p.slug} className={styles.dot} style={{ background: filVar(p.cor_base) }} aria-hidden="true" />)
                : palettes.map((p) => <Swatches key={p.slug} palette={coresDaPaleta(p)} size={12} />)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className={`${styles.card} ${styles.skeleton}`} aria-hidden="true">
      <div className={styles.media}>
        <PlatePreview lines={['', '']} size="md" bare />
      </div>
      <div className={styles.body}>
        <span className={styles.bar} style={{ width: '40%' }} />
        <span className={styles.bar} style={{ width: '75%', height: 18 }} />
        <span className={styles.bar} style={{ width: '30%', marginTop: 8 }} />
      </div>
    </div>
  );
}
