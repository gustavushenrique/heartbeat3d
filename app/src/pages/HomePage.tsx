import { Link } from 'react-router-dom';
import { useProducts } from '@/api/queries';
import type { CategoryId, ProductSummary } from '@/api/types';
import { ButtonLink, Icon, PlatePreview, ProductVisual } from '@/components/ds';
import { CATEGORIES, categoryChip, categoryInfo } from '@/lib/labels';
import { usePaletteMap } from '@/lib/palettes';
import { ProductGrid } from './ProductGrid';
import { QueueStrip } from '@/features/queue/QueueStrip';
import { useKits } from '@/api/queries';
import { KitCard } from './KitsPages';
import styles from './HomePage.module.css';

const HERO_LINES = ['HTTP/1.1 200 OK', 'Access-Control-Allow-Origin: *', 'Connection: keep-alive', 'Set-Cookie: café=passado-na-hora'];

const PERKS = [
  ['01 · design autoral', 'Referências de tecnologia que fazem sentido para quem é da área.'],
  ['02 · com o seu nome', 'Terminal, JSON ou do zero no montador: você escolhe, a gente imprime.'],
  // TODO(decisão): prazo de produção real ([N] dias úteis).
  ['03 · sob demanda', 'Produção em [N] dias úteis depois da confirmação do pagamento.'],
  ['04 · PLA ou PETG', 'PLA para ambientes internos, PETG para a porta de entrada e peças que pegam calor.'],
] as const;

/** Quantos produtos cada seção mostra na home. */
const PER_SECTION: Record<CategoryId, number> = { decoracao: 8, personalizaveis: 3, chaveiros: 4, escritorio: 4, gamer: 4, utilidades: 4 };

export function HomePage() {
  const products = useProducts();
  const { map } = usePaletteMap();
  const kits = useKits();
  const all = products.data ?? [];
  const byCat = (c: CategoryId) => all.filter((p) => p.category === c);

  return (
    <main>
      <section className={`container ${styles.hero}`}>
        <div className={styles.heroText}>
          <span className="eyebrow">Impressos em 3D sob demanda</span>
          <h1 className={styles.heroTitle}>
            Seu quarto,
            <br />
            versão 2.0.
          </h1>
          <p className={styles.heroLead}>
            Placas de porta e de mesa, chaveiros e peças para o seu setup, para quem vive de tecnologia. Design autoral, quatro paletas de cores e acabamento
            feito à mão em Uberlândia/MG.
          </p>
          <div className={styles.actions}>
            <ButtonLink to="/catalogo">Ver catálogo</ButtonLink>
            <ButtonLink to="/monte-sua-placa" variant="secondary">
              Monte a sua placa
            </ButtonLink>
          </div>
        </div>
        <figure className={styles.heroPlate}>
          <PlatePreview palette={map.get('deep')} size="lg" texture="texturizada" lines={HERO_LINES} />
          <figcaption className={styles.caption}>HTTP/1.1 200 OK · paleta Deep Blue · texturizada · 24 × 12 cm</figcaption>
        </figure>
      </section>

      <QueueStrip />

      <section aria-label="Diferenciais" className={styles.perksBand}>
        <ul className={`container ${styles.perks}`}>
          {PERKS.map(([t, d]) => (
            <li key={t} className={styles.perk}>
              <span className={styles.perkTitle}>{t}</span>
              <span className={styles.perkText}>{d}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Atalhos por categoria */}
      <nav aria-label="Explorar por categoria" className={`container ${styles.explore}`}>
        <ul className={styles.tiles}>
          {CATEGORIES.map((c) => {
            const first = byCat(c)[0];
            return (
              <li key={c}>
                <Link to={`/categoria/${c}`} className={styles.tile}>
                  <span className={styles.tileVisual} aria-hidden="true">
                    {first ? (
                      <ProductVisual bare size="sm" kind={first.kind} art={first.art} palette={map.get(first.defaultPalette)} texture={first.finish?.id} lines={first.previewLines} />
                    ) : (
                      <PlatePreview bare size="sm" lines={['', '']} />
                    )}
                  </span>
                  <span className={styles.tileName}>{categoryChip[c]}</span>
                  <span className={styles.tileCount}>{products.data ? `${byCat(c).length} itens` : '…'}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {CATEGORIES.map((c) => (
        <CategorySection key={c} category={c} products={byCat(c)} loading={products.isPending} error={products.isError} />
      ))}

      <section className={`container ${styles.section}`} aria-labelledby="home-kits">
        <div className={styles.sectionHead}>
          <div className={styles.sectionTitle}>
            <span className="eyebrow">cat ./kits/*</span>
            <h2 id="home-kits" className={styles.h2}>
              Kits prontos para presentear
            </h2>
            <p className={styles.sectionLead}>Peças combinadas numa paleta só, com preço de kit.</p>
          </div>
          <Link to="/kits" className={styles.seeAll}>
            Ver kits
          </Link>
        </div>
        <ul className={styles.kits}>
          {(kits.data ?? []).map((k) => (
            <li key={k.id}>
              <KitCard kit={k} />
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.gift}>
        <div className={`container ${styles.giftInner}`}>
          <div className={styles.giftText}>
            <span className={styles.giftEyebrow}>Presente para dev</span>
            <h2 className={styles.giftTitle}>
              Não sabe o que dar? <code>whoami</code> resolve.
            </h2>
            <p className={styles.giftLead}>Placa de terminal ou chaveiro com o nome da pessoa, em quatro paletas.</p>
          </div>
          <Link to="/categoria/personalizaveis" className={styles.giftBtn}>
            Ver personalizáveis
          </Link>
        </div>
      </section>
    </main>
  );
}

function CategorySection({ category, products, loading, error }: { category: CategoryId; products: ProductSummary[]; loading: boolean; error: boolean }) {
  const info = categoryInfo[category];
  const id = `secao-${category}`;
  const shown = products.slice(0, PER_SECTION[category]);
  return (
    <section className={`container ${styles.section}`} aria-labelledby={id}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitle}>
          <span className="eyebrow">{info.command}</span>
          <h2 id={id} className={styles.h2}>
            {info.title}
          </h2>
          <p className={styles.sectionLead}>{info.lead}</p>
        </div>
        <Link to={`/categoria/${category}`} className={styles.seeAll}>
          Ver todos{products.length ? ` (${products.length})` : ''}
          <Icon name="arrowRight" size={16} />
          <span className="visually-hidden"> de {categoryChip[category]}</span>
        </Link>
      </div>

      {category === 'decoracao' && (
        <ul className={styles.uses} aria-label="Decoração por tipo">
          {[
            { id: 'porta', name: 'Para a porta' },
            { id: 'mesa', name: 'Para a mesa' },
          ].map((s) => (
            <li key={s.id}>
              <Link to={`/categoria/decoracao?tipo=${s.id}`} className={styles.use}>
                {s.name}
                <span className={styles.useCount}>{products.filter((p) => p.subcategory?.id === s.id).length}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {error ? (
        <p className={styles.sectionError} role="alert">
          Não conseguimos carregar esta seção agora.
        </p>
      ) : (
        <ProductGrid
          products={shown}
          loading={loading}
          skeletons={Math.min(PER_SECTION[category], 4)}
          lead={category === 'personalizaveis' ? <BuilderCard /> : undefined}
        />
      )}
    </section>
  );
}

/** Card de destaque do montador dentro de "Personalizáveis". */
function BuilderCard() {
  const { map } = usePaletteMap();
  return (
    <Link to="/monte-sua-placa" className={styles.builderCard}>
      <span className={styles.builderPlates} aria-hidden="true">
        <PlatePreview size="xs" bare palette={map.get('dark')} shape={{ aspectRatio: 1, rounded: true }} texture="diamante" lines={['Ctrl+S']} />
        <PlatePreview size="sm" bare palette={map.get('build')} texture="fibra-carbono" lines={['// TODO:', 'arrumar o quarto']} />
        <PlatePreview size="xs" bare palette={map.get('light')} shape={{ aspectRatio: 1, rounded: false }} texture="texturizada" lines={['Home', 'sweet']} />
      </span>
      <span className={styles.builderBody}>
        <span className={styles.builderEyebrow}>novo · monte sua placa</span>
        <span className={styles.builderTitle}>Do zero: formato, cores, frase e acabamento</span>
        <span className={styles.builderText}>Retangular, quadrada ou redonda. A prévia muda na hora.</span>
        <span className={styles.builderCta}>
          Começar a montar
          <Icon name="arrowRight" size={16} />
        </span>
      </span>
    </Link>
  );
}
