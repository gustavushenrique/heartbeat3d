import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProdutos } from '@/api/queries';
import { ButtonLink, PlatePreview, TextField } from '@/components/ds';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { ProductGrid } from './ProductGrid';
import styles from './NotFoundPage.module.css';

const PLATE = ['HTTP/1.1 404 Not Found', 'Location: /lugar-nenhum', 'Retry-After: agora', 'X-Dica: cd ~'];
// Vitrine: os erros que também viram placa.
const SHOWCASE = ['404-quarto-nao-encontrado', 'na-minha-maquina-funciona', 'http-200-ok'];

export function NotFoundPage() {
  const { map } = usePaletteMap();
  const products = useProdutos();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const showcase = products.data?.filter((p) => SHOWCASE.includes(p.slug)).sort((a, b) => SHOWCASE.indexOf(a.slug) - SHOWCASE.indexOf(b.slug));

  function search(e: FormEvent) {
    e.preventDefault();
    navigate(q.trim() ? `/catalogo?q=${encodeURIComponent(q.trim())}` : '/catalogo');
  }

  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <div className={styles.text}>
          <code className={styles.code}>HTTP/1.1 404 Not Found</code>
          <h1 className={styles.title}>
            Essa página foi
            <br />
            para o /dev/null.
          </h1>
          <p className={styles.lead}>O endereço que você abriu não existe, ou o produto saiu do catálogo. Os links abaixo levam para algum lugar que existe.</p>
          <div className={styles.actions}>
            <ButtonLink to="/">cd ~ (voltar para a home)</ButtonLink>
            <ButtonLink to="/catalogo" variant="secondary">
              Ver catálogo
            </ButtonLink>
          </div>
          <form role="search" aria-label="Procurar uma placa" onSubmit={search} className={styles.search}>
            <TextField label="Ou procure uma placa" type="search" placeholder="grep placa…" mono value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>
        <div className={styles.plate}>
          <PlatePreview palette={coresDoSlug(map, 'dark')} size="lg" lines={PLATE} />
        </div>
      </section>

      <section className={styles.showcase} aria-labelledby="vitrine">
        <div className={styles.head}>
          <span className="eyebrow">Já que você está aqui</span>
          <h2 id="vitrine" className={styles.h2}>
            Esse erro também vira placa
          </h2>
        </div>
        <ProductGrid products={showcase} loading={products.isPending} skeletons={3} />
      </section>
    </main>
  );
}
