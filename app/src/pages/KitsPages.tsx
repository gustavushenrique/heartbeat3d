import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { getKit } from '@/api/endpoints';
import { useKits } from '@/api/queries';
import type { Kit, PaletteId } from '@/api/types';
import { Badge, Button, Icon, PalettePicker, ProductVisual } from '@/components/ds';
import { useCart } from '@/features/cart/store';
import { formatMoney } from '@/lib/format';
import { palettesForProduct, usePaletteMap } from '@/lib/palettes';
import { NotFoundPage } from './NotFoundPage';
import styles from './Kits.module.css';

/** As peças do kit lado a lado, nas cores escolhidas. */
function KitCollage({ kit, palette, size = 'sm' }: { kit: Kit; palette?: PaletteId; size?: 'sm' | 'md' }) {
  const { map } = usePaletteMap();
  const p = map.get(palette ?? kit.defaultPalette);
  return (
    <span className={size === 'md' ? `${styles.collage} ${styles.collageMd}` : styles.collage} aria-hidden="true">
      {kit.items.map((it, i) => (
        <span key={`${it.productId}-${i}`} className={styles.piece}>
          <ProductVisual bare size={size} kind={it.kind} art={it.art} palette={p} texture={it.finish?.id} lines={it.previewLines} />
        </span>
      ))}
    </span>
  );
}

const saving = (k: Kit) => k.fullPriceCents - k.priceCents;

export function KitCard({ kit }: { kit: Kit }) {
  return (
    <Link to={`/kit/${kit.slug}`} className={styles.card}>
      <KitCollage kit={kit} />
      <span className={styles.cardBody}>
        <span className="eyebrow">kit · {kit.items.length} peças</span>
        <span className={styles.cardTitle}>{kit.title}</span>
        <span className={styles.tagline}>{kit.tagline}</span>
        <span className={styles.priceRow}>
          <span className={styles.price}>{formatMoney(kit.priceCents)}</span>
          <s className={styles.full}>
            <span className="visually-hidden">avulso </span>
            {formatMoney(kit.fullPriceCents)}
          </s>
          <Badge tone="marinho">economize {formatMoney(saving(kit))}</Badge>
        </span>
      </span>
    </Link>
  );
}

export function KitsPage() {
  const kits = useKits();
  return (
    <main className={`container ${styles.page}`}>
      <header className={styles.head}>
        <span className="eyebrow">cat ./kits/*</span>
        <h1 className={styles.title}>Kits prontos para presentear</h1>
        <p className={styles.lead}>Combinações escolhidas a dedo, numa paleta só e com preço de kit. Para o colega novo, o amigo secreto ou o seu próprio setup.</p>
      </header>
      {kits.isPending ? (
        <p className={styles.muted}>Carregando…</p>
      ) : (
        <ul className={styles.grid}>
          {(kits.data ?? []).map((k) => (
            <li key={k.id}>
              <KitCard kit={k} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export function KitPage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: ['kit', slug], queryFn: ({ signal }) => getKit(slug, signal) });
  if (q.isError && q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
  if (!q.data) return <main className={`container ${styles.page}`}>{q.isError ? <p role="alert">Não foi possível carregar o kit.</p> : <p className={styles.muted}>Carregando…</p>}</main>;
  return <KitView kit={q.data} />;
}

function KitView({ kit }: { kit: Kit }) {
  const navigate = useNavigate();
  const add = useCart((s) => s.add);
  const { palettes, map } = usePaletteMap();
  const available = palettesForProduct(palettes, kit.palettes, false);
  const [paletteId, setPaletteId] = useState<PaletteId>(kit.defaultPalette);
  const current = available.find((p) => p.id === paletteId) ?? available[0];
  const first = kit.items[0]!;

  function addToCart() {
    if (!current) return;
    add({
      productId: kit.id,
      kitId: kit.id,
      slug: kit.slug,
      title: kit.title,
      category: 'personalizaveis',
      paletteId: current.id,
      sizeId: 'kit',
      sizeLabel: `Kit · ${kit.items.length} peças`,
      materialId: 'pla',
      unitPriceCents: kit.priceCents,
      baseLines: first.previewLines,
      productionDays: kit.productionDays,
      kind: first.kind,
      ...(first.art ? { art: first.art } : {}),
      ...(first.finish ? { finish: first.finish } : {}),
    });
    navigate('/carrinho');
  }

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / <Link to="/kits">kits</Link> / <span aria-current="page">{kit.slug}</span>
      </nav>
      <div className={styles.layout}>
        <div className={styles.stage}>
          <KitCollage kit={kit} palette={current?.id} size="md" />
        </div>
        <div className={styles.info}>
          <span className="eyebrow">kit · {kit.items.length} peças · {map.get(current?.id ?? kit.defaultPalette)?.name}</span>
          <h1 className={styles.title}>{kit.title}</h1>
          <p className={styles.tagline}>{kit.tagline}</p>
          <p className={styles.lead}>{kit.description}</p>
          <span className={styles.priceRow}>
            <span className={styles.bigPrice}>{formatMoney(kit.priceCents)}</span>
            <s className={styles.full}>
              <span className="visually-hidden">avulso </span>
              {formatMoney(kit.fullPriceCents)}
            </s>
            <Badge tone="marinho">economize {formatMoney(saving(kit))}</Badge>
          </span>

          <PalettePicker label="Uma paleta para o kit inteiro" palettes={available} value={current?.id ?? paletteId} onChange={setPaletteId} />

          <div>
            <h2 className={styles.h2}>O que vem no kit</h2>
            <ul className={styles.items}>
              {kit.items.map((it, i) => (
                <li key={`${it.productId}-${i}`}>
                  <Link to={`/produto/${it.slug}`}>{it.title}</Link>
                  {it.tierLabel && <span className={styles.muted}> · opção {it.tierLabel}</span>}
                  {it.quantity > 1 && <span className={styles.muted}> · {it.quantity}×</span>}
                </li>
              ))}
            </ul>
          </div>

          <Button block onClick={addToCart}>
            Adicionar o kit ao carrinho
          </Button>
          <p className={styles.muted}>
            <Icon name="clock" size={14} /> Produção em {kit.productionDays} dias úteis. Dá para marcar como presente no checkout.
          </p>
        </div>
      </div>
    </main>
  );
}
