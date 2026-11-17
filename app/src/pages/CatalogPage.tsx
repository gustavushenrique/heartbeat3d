import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { useCategorias, useProdutos } from '@/api/queries';
import { ChipGroup, ChipLink } from '@/components/ds';
import { NotFoundPage } from './NotFoundPage';
import { ProductGrid } from './ProductGrid';
import styles from './CatalogPage.module.css';

/** /catalogo (tudo, com busca) e /categoria/:slug (uma categoria; filtra por subcategoria em ?tipo=). */
export function CatalogPage() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const q = params.get('q')?.trim() || undefined;
  const tipo = params.get('tipo') ?? undefined;
  const categorias = useCategorias();
  const info = slug ? categorias.data?.find((c) => c.slug === slug) : undefined;
  const category = info?.slug;
  // A categoria é filtrada no servidor; a subcategoria (?tipo=) fica na tela, para os chips
  // trocarem sem buscar de novo.
  const products = useProdutos({ categoria: slug, busca: q });

  if (slug !== undefined && categorias.data && !info) return <NotFoundPage />;

  const all = products.data ?? [];
  const subs = info?.subcategorias.filter((s) => s.quantidade_produtos > 0) ?? [];
  const list = all.filter((p) => !tipo || p.subcategoria === tipo);
  // A busca curta ou longa demais volta como erro de validação: a tela mostra a mensagem do
  // servidor, e não o aviso de falha.
  const buscaRecusada = products.error instanceof ApiError && products.error.code === 'ERR_VALIDACAO' ? (products.error.fieldErrors.busca?.[0] ?? products.error.message) : undefined;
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
        <span className="eyebrow">{q ? `grep -r "${q}" ./${category ?? 'catalogo'}` : (info?.comando ?? 'ls -R ./catalogo')}</span>
        <h1 className={styles.title}>{q ? 'Resultados da busca' : (info?.titulo ?? 'Catálogo completo')}</h1>
        <p className={styles.lead}>{info?.descricao ?? 'Todas as placas, chaveiros e peças para o setup, em um lugar só.'}</p>
      </header>

      <div className={styles.filters}>
        <ChipGroup label="Categorias">
          <ChipLink to={withQ('/catalogo')} active={!category}>
            Tudo
          </ChipLink>
          {(categorias.data ?? []).map((c) => (
            <ChipLink key={c.slug} to={withQ(`/categoria/${c.slug}`)} active={category === c.slug}>
              {c.nome_curto}
            </ChipLink>
          ))}
        </ChipGroup>
        {category && subs.length > 1 && (
          <ChipGroup label="Tipo">
            <ChipLink to={withQ(`/categoria/${category}`)} active={!tipo}>
              Todos
            </ChipLink>
            {subs.map((s) => (
              <ChipLink key={s.slug} to={withQ(`/categoria/${category}?tipo=${s.slug}`)} active={tipo === s.slug}>
                {s.nome}
              </ChipLink>
            ))}
          </ChipGroup>
        )}
      </div>

      {products.data && <p className={styles.count}>{list.length === 1 ? '1 produto' : `${list.length} produtos`}</p>}

      {buscaRecusada ? (
        <div className={styles.empty} role="alert">
          <code className={styles.emptyCode}>422 Unprocessable</code>
          <p>{buscaRecusada}.</p>
        </div>
      ) : products.isError ? (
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
