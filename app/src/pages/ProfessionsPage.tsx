import { Link, useParams } from 'react-router-dom';
import type { ProdutoResumo } from '@/api/endpoints';
import { useProdutos, useProfissoes } from '@/api/queries';
import { ChipGroup, ChipLink } from '@/components/ds';
import { NotFoundPage } from './NotFoundPage';
import { ProductGrid } from './ProductGrid';
import styles from './CatalogPage.module.css';

/** Agrupa os produtos da profissão por tipo (o que o cliente procura: placa de mesa, chaveiro…). */
const GROUP_LABEL: Record<string, string> = { 'Placa de mesa': 'Placas de mesa', 'Placa de porta': 'Placas de porta' };
const GROUP_ORDER = ['Placas de mesa', 'Placas de porta', 'Chaveiros'];

function groupByType(list: ProdutoResumo[]) {
  const groups = new Map<string, ProdutoResumo[]>();
  for (const p of list) {
    const label = p.tipo === 'CHAVEIRO' ? 'Chaveiros' : (GROUP_LABEL[p.tipo_rotulo] ?? p.tipo_rotulo);
    groups.set(label, [...(groups.get(label) ?? []), p]);
  }
  const rank = (l: string) => (GROUP_ORDER.includes(l) ? GROUP_ORDER.indexOf(l) : GROUP_ORDER.length);
  return [...groups.entries()].sort(([a], [b]) => rank(a) - rank(b));
}

/** /profissoes (todas) e /profissao/:slug (uma profissão, produtos de todas as categorias). */
export function ProfessionsPage() {
  const { slug } = useParams();
  const professions = useProfissoes();
  const products = useProdutos(slug ? { profissao: slug } : {});
  const current = professions.data?.find((p) => p.slug === slug);

  if (slug && professions.data && !current) return <NotFoundPage />;

  const list = slug ? (products.data ?? []) : (products.data ?? []).filter((p) => p.profissoes.length);

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / {slug ? <Link to="/profissoes">profissoes</Link> : <span aria-current="page">profissoes</span>}
        {slug && (
          <>
            {' '}
            / <span aria-current="page">{slug}</span>
          </>
        )}
      </nav>

      <header className={styles.head}>
        <span className="eyebrow">{slug ? `grep -r "${slug}" ./` : 'ls ./profissoes'}</span>
        <h1 className={styles.title}>{current ? current.nome : 'Profissões'}</h1>
        <p className={styles.lead}>
          {current
            ? (current.descricao ?? `Tudo para quem é ${current.nome.toLowerCase()}: placas de mesa, de porta e chaveiros.`)
            : 'Escolha a profissão e veja chaveiros, placas de porta e de mesa que combinam. Bom para presentear o time inteiro.'}
        </p>
      </header>

      <div className={styles.filters}>
        <ChipGroup label="Profissões">
          <ChipLink to="/profissoes" active={!slug}>
            Todas
          </ChipLink>
          {(professions.data ?? []).map((p) => (
            <ChipLink key={p.slug} to={`/profissao/${p.slug}`} active={slug === p.slug}>
              {p.nome} · {p.quantidade_produtos}
            </ChipLink>
          ))}
        </ChipGroup>
      </div>

      {products.isPending ? (
        <ProductGrid loading skeletons={4} />
      ) : (
        groupByType(list).map(([label, items]) => (
          <section key={label} aria-label={label} className={styles.group}>
            <h2 className={styles.groupTitle}>
              {label} <span className={styles.count}>· {items.length}</span>
            </h2>
            <ProductGrid products={items} />
          </section>
        ))
      )}
    </main>
  );
}
