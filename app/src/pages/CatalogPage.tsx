import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useProducts } from '@/api/queries';
import type { CategoryId } from '@/api/types';
import { ChipGroup, ChipLink } from '@/components/ds';
import { CATEGORIES, categoryChip, categoryInfo } from '@/lib/labels';
import { NotFoundPage } from './NotFoundPage';
import { ProductGrid } from './ProductGrid';
import styles from './CatalogPage.module.css';

const isCategory = (v?: string): v is CategoryId => !!v && (CATEGORIES as string[]).includes(v);

/** /catalogo (tudo, com busca) e /categoria/:slug (uma categoria; filtra por subcategoria em ?tipo=). */
export function CatalogPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const q = params.get('q')?.trim() || undefined;
  const tipo = params.get('tipo') ?? undefined;
  const category = isCategory(slug) ? slug : undefined;
  const products = useProducts({ category, q });

  if (slug !== undefined && !category) return <NotFoundPage />;

  const info = category ? categoryInfo[category] : undefined;
  const all = products.data ?? [];
  const subs = [...new Map(all.filter((p) => p.subcategory).map((p) => [p.subcategory!.id, p.subcategory!])).values()];
  const list = all.filter((p) => !tipo || p.subcategory?.id === tipo);
  const withQ = (path: string) => (q ? `${path}${path.includes('?') ? '&' : '?'}q=${encodeURIComponent(q)}` : path);

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / {category ? <Link to="/catalogo">catalogo</Link> : <span aria-current="page">catalogo</span>}
        {category && (
          <>
            {' '}
            / <span aria-current="page">{category}</span>
          </>
        )}
      </nav>

      <header className={styles.head}>
        <span className="eyebrow">{q ? `grep -r "${q}" ./${category ?? 'catalogo'}` : (info?.command ?? 'ls -R ./catalogo')}</span>
        <h1 className={styles.title}>{q ? 'Resultados da busca' : (info?.title ?? 'Catálogo completo')}</h1>
        <p className={styles.lead}>{info?.lead ?? 'Todas as placas, chaveiros e peças para o setup, em um lugar só.'}</p>
      </header>

      <div className={styles.filters}>
        <ChipGroup label="Categorias">
          <ChipLink to={withQ('/catalogo')} active={!category}>
            Tudo
          </ChipLink>
          {CATEGORIES.map((c) => (
            <ChipLink key={c} to={withQ(`/categoria/${c}`)} active={category === c}>
              {categoryChip[c]}
            </ChipLink>
          ))}
        </ChipGroup>
        {category && subs.length > 1 && (
          <ChipGroup label="Tipo">
            <ChipLink to={withQ(`/categoria/${category}`)} active={!tipo}>
              Todos
            </ChipLink>
            {subs.map((s) => (
              <ChipLink key={s.id} to={withQ(`/categoria/${category}?tipo=${s.id}`)} active={tipo === s.id}>
                {s.name}
              </ChipLink>
            ))}
          </ChipGroup>
        )}
      </div>

      {products.data && <p className={styles.count}>{list.length === 1 ? '1 produto' : `${list.length} produtos`}</p>}

      {products.isError ? (
        <div className={styles.empty} role="alert">
          <code className={styles.emptyCode}>503 Service Unavailable</code>
          <p>Não conseguimos carregar o catálogo agora. Tente de novo em instantes.</p>
        </div>
      ) : products.data && list.length === 0 ? (
        <div className={styles.empty}>
          <code className={styles.emptyCode}>results.length === 0</code>
          <p>Nada encontrado{q ? ` para "${q}"` : ''}.</p>
          <Link to="/catalogo">Ver o catálogo todo</Link>
        </div>
      ) : (
        <ProductGrid products={list} loading={products.isPending} headingLevel={2} />
      )}
    </main>
  );
}
