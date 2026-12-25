import { Link } from 'react-router-dom';
import type { Categoria, ProdutoResumo } from '@/api/endpoints';
import { useCategorias, useFilaPublica, useProdutos } from '@/api/queries';
import { ButtonLink, Carrossel, Icon, PlatePreview, ProductVisual } from '@/components/ds';
import { useBanners } from '@/api/queries';
import { brand } from '@/config/brand';
import { SlideDoBanner } from '@/features/banners/SlideDoBanner';
import { superficieDoFundo } from '@/features/banners/textos';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { ProductGrid } from './ProductGrid';
import { QueueStrip } from '@/features/queue/QueueStrip';
import { useKits } from '@/api/queries';
import { KitCard } from './KitsPages';
import styles from './HomePage.module.css';

/**
 * Os diferenciais da home. O prazo do terceiro vem da API (prazo base de produção, RN-091),
 * porque o dono o edita na configuração da loja; sem resposta ainda, o texto não promete número.
 */
function perks(prazoBaseDias: number | undefined) {
  const prazo = prazoBaseDias
    ? `Produção em ${prazoBaseDias} ${prazoBaseDias === 1 ? 'dia útil' : 'dias úteis'} depois da confirmação do pagamento.`
    : 'Produção em poucos dias úteis depois da confirmação do pagamento.';
  return [
    ['01 · design autoral', 'Referências de tecnologia que fazem sentido para quem é da área.'],
    ['02 · com o seu nome', 'Terminal, JSON ou do zero no montador: você escolhe, a gente imprime.'],
    ['03 · sob demanda', prazo],
    ['04 · PLA ou PETG', 'PLA para ambientes internos, PETG para a porta de entrada e peças que pegam calor.'],
  ] as const;
}

/** Quantos produtos cada seção mostra na home. Categoria nova, sem número aqui, mostra 4. */
const PER_SECTION: Record<string, number> = { decoracao: 8, personalizaveis: 3 };
const porSecao = (slug: string) => PER_SECTION[slug] ?? 4;

/**
 * O topo da home: o carrossel de banners cadastrados no admin (RN-170), já resolvidos pelo servidor.
 * Enquanto carrega, o espaço fica reservado; sem banner no ar, ou sem resposta da API, entra a
 * faixa simples (RN-175), e a home nunca abre vazia.
 */
function BannersDaHome() {
  const banners = useBanners();
  if (banners.isPending) return <div className={`container ${styles.reservaDoTopo}`} aria-busy="true" />;
  const lista = banners.data ?? [];
  if (lista.length === 0) {
    return (
      <section className={`container ${styles.faixa}`}>
        <h1 className={styles.faixaTitulo}>{brand.name}</h1>
        <p className={styles.heroLead}>Placas, chaveiros e acessórios impressos em 3D para quem vive de tecnologia.</p>
        <div className={styles.actions}>
          <ButtonLink to="/catalogo">Ver catálogo</ButtonLink>
        </div>
      </section>
    );
  }
  return (
    <div className={`container ${styles.topo}`}>
      <Carrossel
        rotulo="Destaques"
        slides={lista.map((b, i) => ({
          id: b.id,
          rotulo: b.titulo.replace(/\s+/g, ' '),
          superficie: superficieDoFundo(b.fundo),
          conteudo: <SlideDoBanner banner={b} principal={i === 0} />,
        }))}
      />
    </div>
  );
}

export function HomePage() {
  const products = useProdutos();
  const categorias = useCategorias();
  const { map } = usePaletteMap();
  const kits = useKits();
  // A mesma consulta do QueueStrip: o TanStack Query a compartilha, sem segunda chamada.
  const fila = useFilaPublica();
  const all = products.data ?? [];
  const byCat = (c: string) => all.filter((p) => p.categoria === c);

  return (
    <main>
      <BannersDaHome />

      <QueueStrip />

      <section aria-label="Diferenciais" className={styles.perksBand}>
        <ul className={`container ${styles.perks}`}>
          {perks(fila.data?.prazo_base_dias).map(([t, d]) => (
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
