import { Link } from 'react-router-dom';
import type { Categoria, ProdutoResumo } from '@/api/endpoints';
import { useCategorias, useProdutos } from '@/api/queries';
import { ButtonLink, Icon, PlatePreview, ProductVisual } from '@/components/ds';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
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

/** Quantos produtos cada seção mostra na home. Categoria nova, sem número aqui, mostra 4. */
const PER_SECTION: Record<string, number> = { decoracao: 8, personalizaveis: 3 };
const porSecao = (slug: string) => PER_SECTION[slug] ?? 4;

export function HomePage() {
  const products = useProdutos();
  const categorias = useCategorias();
  const { map } = usePaletteMap();
  const kits = useKits();
  const all = products.data ?? [];
  const byCat = (c: string) => all.filter((p) => p.categoria === c);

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
          <PlatePreview palette={coresDoSlug(map, 'deep')} size="lg" texture="texturizada" lines={HERO_LINES} />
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
          {(categorias.data ?? []).map((c) => {
            const first = byCat(c.slug)[0];
            return (
              <li key={c.slug}>
                <Link to={`/categoria/${c.slug}`} className={styles.tile}>
                  <span className={styles.tileVisual} aria-hidden="true">
                    {first ? (
                      <ProductVisual
                        bare
                        size="sm"
                        kind={first.tipo}
                        art={first.ilustracao ?? undefined}
                        palette={coresDoSlug(map, first.paleta_padrao)}
                        texture={first.acabamento?.slug}
                        lines={first.linhas_previa}
                      />
                    ) : (
                      <PlatePreview bare size="sm" lines={['', '']} />
                    )}
                  </span>
                  <span className={styles.tileName}>{c.nome_curto}</span>
                  <span className={styles.tileCount}>{`${c.quantidade_produtos} itens`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {(categorias.data ?? []).map((c) => (
        <CategorySection key={c.slug} category={c} products={byCat(c.slug)} loading={products.isPending} error={products.isError} />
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

function CategorySection({ category: info, products, loading, error }: { category: Categoria; products: ProdutoResumo[]; loading: boolean; error: boolean }) {
  const category = info.slug;
  const id = `secao-${category}`;
  const shown = products.slice(0, porSecao(category));
  return (
    <section className={`container ${styles.section}`} aria-labelledby={id}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitle}>
          <span className="eyebrow">{info.comando}</span>
          <h2 id={id} className={styles.h2}>
            {info.titulo}
          </h2>
          <p className={styles.sectionLead}>{info.descricao}</p>
        </div>
        <Link to={`/categoria/${category}`} className={styles.seeAll}>
          Ver todos{products.length ? ` (${products.length})` : ''}
          <Icon name="arrowRight" size={16} />
          <span className="visually-hidden"> de {info.nome_curto}</span>
        </Link>
      </div>

      {category === 'decoracao' && info.subcategorias.length > 0 && (
        <ul className={styles.uses} aria-label="Decoração por tipo">
          {info.subcategorias.map((s) => (
            <li key={s.slug}>
              <Link to={`/categoria/${category}?tipo=${s.slug}`} className={styles.use}>
                Para a {s.nome.toLowerCase()}
                <span className={styles.useCount}>{s.quantidade_produtos}</span>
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
          skeletons={Math.min(porSecao(category), 4)}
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
        <PlatePreview size="xs" bare palette={coresDoSlug(map, 'dark')} shape={{ aspectRatio: 1, rounded: true }} texture="diamante" lines={['Ctrl+S']} />
        <PlatePreview size="sm" bare palette={coresDoSlug(map, 'build')} texture="fibra-carbono" lines={['// TODO:', 'arrumar o quarto']} />
        <PlatePreview size="xs" bare palette={coresDoSlug(map, 'light')} shape={{ aspectRatio: 1, rounded: false }} texture="texturizada" lines={['Home', 'sweet']} />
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
