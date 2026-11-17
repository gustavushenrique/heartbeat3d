import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { Kit } from '@/api/endpoints';
import { useKit, useKits } from '@/api/queries';
import { Badge, Button, Icon, PalettePicker, ProductVisual } from '@/components/ds';
import { adicionarComAviso } from '@/features/cart/avisos';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, paletasDosSlugs, usePaletteMap } from '@/lib/palettes';
import { NotFoundPage } from './NotFoundPage';
import styles from './Kits.module.css';

/** As peças do kit lado a lado, nas cores escolhidas. */
function KitCollage({ kit, palette, size = 'sm' }: { kit: Kit; palette?: string; size?: 'sm' | 'md' }) {
  const { map } = usePaletteMap();
  const p = coresDoSlug(map, palette ?? kit.paleta_padrao);
  return (
    <span className={size === 'md' ? `${styles.collage} ${styles.collageMd}` : styles.collage} aria-hidden="true">
      {kit.itens.map((it, i) => (
        <span key={`${it.opcao_id}-${i}`} className={styles.piece}>
          <ProductVisual bare size={size} kind={it.tipo} art={it.ilustracao ?? undefined} palette={p} texture={it.acabamento?.slug} lines={it.linhas_previa} />
        </span>
      ))}
    </span>
  );
}

export function KitCard({ kit }: { kit: Kit }) {
  return (
    <Link to={`/kit/${kit.slug}`} className={styles.card}>
      <KitCollage kit={kit} />
      <span className={styles.cardBody}>
        <span className="eyebrow">kit · {kit.itens.length} peças</span>
        <span className={styles.cardTitle}>{kit.titulo}</span>
        <span className={styles.tagline}>{kit.chamada}</span>
        <Precos kit={kit} />
      </span>
    </Link>
  );
}

/** Preço do kit, soma avulsa riscada e a economia, tudo calculado pelo servidor (RN-050). */
function Precos({ kit, grande }: { kit: Kit; grande?: boolean }) {
  return (
    <span className={styles.priceRow}>
      <span className={grande ? styles.bigPrice : styles.price}>{formatMoney(kit.preco_centavos)}</span>
      <s className={styles.full}>
        <span className="visually-hidden">avulso </span>
        {formatMoney(kit.preco_avulso_centavos)}
      </s>
      {kit.economia_centavos > 0 && <Badge tone="marinho">economize {formatMoney(kit.economia_centavos)}</Badge>}
    </span>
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
  const q = useKit(slug);
  if (q.isError && q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
  if (!q.data) return <main className={`container ${styles.page}`}>{q.isError ? <p role="alert">Não foi possível carregar o kit.</p> : <p className={styles.muted}>Carregando…</p>}</main>;
  return <KitView kit={q.data} />;
}

function KitView({ kit }: { kit: Kit }) {
  const { map } = usePaletteMap();
  // RN-038: o servidor já deixou só as paletas que servem em todas as peças.
  const available = paletasDosSlugs(map, kit.paletas);
  const [paletteId, setPaletteId] = useState(kit.paleta_padrao);
  const current = available.find((p) => p.slug === paletteId) ?? available[0];
  const first = kit.itens[0]!;

  function addToCart() {
    if (!current) return;
    adicionarComAviso(
      {
        productId: kit.id,
        kitId: kit.id,
        slug: kit.slug,
        title: kit.titulo,
        typeLabel: 'Kit',
        paletteId: current.slug,
        optionId: '',
        sizeLabel: `Kit · ${kit.itens.length} peças`,
        materialId: 'pla',
        unitPriceCents: kit.preco_centavos,
        baseLines: first.linhas_previa,
        productionDays: kit.dias_producao,
        kind: first.tipo,
        art: first.ilustracao,
        finish: first.acabamento,
      },
      [kit.titulo, current.nome].join(' · '),
    );
  }

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / <Link to="/kits">kits</Link> / <span aria-current="page">{kit.slug}</span>
      </nav>
      <div className={styles.layout}>
        <div className={styles.stage}>
          <KitCollage kit={kit} palette={current?.slug} size="md" />
        </div>
        <div className={styles.info}>
          <span className="eyebrow">kit · {kit.itens.length} peças · {current?.nome}</span>
          <h1 className={styles.title}>{kit.titulo}</h1>
          <p className={styles.tagline}>{kit.chamada}</p>
          <p className={styles.lead}>{kit.descricao}</p>
          <Precos kit={kit} grande />

          <PalettePicker label="Uma paleta para o kit inteiro" palettes={available} value={current?.slug ?? paletteId} onChange={setPaletteId} />

          <div>
            <h2 className={styles.h2}>O que vem no kit</h2>
            <ul className={styles.items}>
              {kit.itens.map((it, i) => (
                <li key={`${it.opcao_id}-${i}`}>
                  <Link to={`/produto/${it.produto_slug}`}>{it.titulo}</Link>
                  {it.opcao_tipo === 'NIVEL' && <span className={styles.muted}> · opção {it.opcao_nome}</span>}
                  {it.quantidade > 1 && <span className={styles.muted}> · {it.quantidade}×</span>}
                </li>
              ))}
            </ul>
          </div>

          <Button block onClick={addToCart}>
            Adicionar o kit ao carrinho
          </Button>
          <p className={styles.muted}>
            <Icon name="clock" size={14} /> Produção em {kit.dias_producao} dias úteis. Dá para marcar como presente no checkout.
          </p>
        </div>
      </div>
    </main>
  );
}
