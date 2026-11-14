import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { useProduct } from '@/api/queries';
import type { Material, PaletteId, ProductDetail, TierId } from '@/api/types';
import { Badge, Button, Icon, OptionGroup, PalettePicker, PersonalizeField, PlatePreview, ProductVisual } from '@/components/ds';
import { useCart } from '@/features/cart/store';
import { formatMoney } from '@/lib/format';
import { categoryLabel } from '@/lib/labels';
import { palettesForProduct, usePaletteMap } from '@/lib/palettes';
import { applyCustomText, maxCharsFor, validateCustomText } from '@/lib/personalization';
import { NotFoundPage } from './NotFoundPage';
import { DoorPreview } from '@/features/preview/DoorPreview';
import { QueueStrip } from '@/features/queue/QueueStrip';
import { NotifyMe } from '@/features/waitlist/NotifyMe';
import styles from './ProductPage.module.css';

export function ProductPage() {
  const { slug = '' } = useParams();
  const product = useProduct(slug);

  if (product.isError) {
    if (product.error instanceof ApiError && product.error.status === 404) return <NotFoundPage />;
    return (
      <main className={`container ${styles.page}`}>
        <p role="alert">Não foi possível carregar o produto. Tente de novo em instantes.</p>
      </main>
    );
  }
  if (product.isPending) return <ProductSkeleton />;
  return <ProductView key={product.data.id} product={product.data} />;
}

function ProductSkeleton() {
  return (
    <main className={`container ${styles.page}`} aria-busy="true">
      <span className="visually-hidden">Carregando produto…</span>
      <div className={styles.layout}>
        <div className={styles.media}>
          <PlatePreview size="lg" lines={['', '', '', '']} />
        </div>
        <div className={styles.info}>
          <span className={styles.bar} style={{ width: '30%' }} />
          <span className={styles.bar} style={{ width: '70%', height: 36 }} />
          <span className={styles.bar} style={{ width: '90%' }} />
        </div>
      </div>
    </main>
  );
}

function ProductView({ product }: { product: ProductDetail }) {
  const navigate = useNavigate();
  const add = useCart((s) => s.add);
  const { palettes: allPalettes, map } = usePaletteMap();

  const available = useMemo(() => palettesForProduct(allPalettes, product.palettes, product.subcategory?.id === 'porta'), [allPalettes, product]);
  const isDoor = product.subcategory?.id === 'porta';
  const isPlate = product.kind !== 'acessorio';

  const [paletteId, setPaletteId] = useState<PaletteId>(product.defaultPalette);
  const [sizeId, setSizeId] = useState(product.sizes[0]?.id ?? '');
  const [materialId, setMaterialId] = useState<Material>(product.materials[0]?.id ?? 'pla');
  // Abre na opção recomendada (Padrão): é a que deve vender mais.
  const [tierId, setTierId] = useState<TierId | undefined>((product.tiers?.find((t) => t.recommended) ?? product.tiers?.[0])?.id);
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);

  // Se a paleta padrão não estiver disponível (ex.: Build Passing em porta), usa a primeira permitida.
  const palette = available.find((p) => p.id === paletteId) ?? available[0];
  const size = product.sizes.find((s) => s.id === sizeId);
  const material = product.materials.find((m) => m.id === materialId);
  const tier = product.tiers?.find((t) => t.id === tierId);
  const perso = product.personalization;
  const max = maxCharsFor(perso, size);
  const error = perso.enabled ? validateCustomText(text, perso, max) : null;

  const lines = applyCustomText(product.previewLines, perso, text);
  const price = product.basePriceCents + (size?.priceDeltaCents ?? 0) + (material?.priceDeltaCents ?? 0) + (tier?.priceDeltaCents ?? 0);

  function addToCart() {
    setTried(true);
    if (error || !palette || !size || !material) return;
    add({
      productId: product.id,
      slug: product.slug,
      title: product.title,
      category: product.category,
      paletteId: palette.id,
      sizeId: size.id,
      sizeLabel: size.label,
      materialId: material.id,
      customText: perso.enabled ? text : undefined,
      unitPriceCents: price,
      baseLines: product.previewLines,
      personalization: perso.enabled ? perso : undefined,
      maxChars: perso.enabled ? max : undefined,
      productionDays: product.productionDays,
      finish: product.finish,
      kind: product.kind,
      art: product.art,
      ...(tier ? { tierId: tier.id, tierLabel: tier.label } : {}),
    });
    navigate('/carrinho');
  }

  const photoSlots = product.photos.length
    ? product.photos
    : // TODO(decisão): fotos reais da peça.
      isPlate
      ? [{ url: '', alt: isDoor ? '[FOTO na porta]' : '[FOTO na mesa]' }, { url: '', alt: '[FOTO detalhe do acabamento]' }, { url: '', alt: '[VÍDEO impressão]' }]
      : [{ url: '', alt: '[FOTO no setup]' }, { url: '', alt: '[FOTO de perto]' }, { url: '', alt: '[VÍDEO impressão]' }];

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / <Link to={`/categoria/${product.category}`}>{product.category}</Link> /{' '}
        <span aria-current="page">{product.slug}</span>
      </nav>

      <div className={styles.layout}>
        <div className={styles.media}>
          <div className={styles.previewBox}>
            <ProductVisual
              kind={product.kind}
              art={product.art}
              palette={palette ?? map.get(product.defaultPalette)}
              texture={product.finish?.id}
              size="lg"
              lines={lines}
              label={`${product.title}${tier ? `, opção ${tier.label}` : ''}, cores ${palette?.name ?? ''}`}
            />
            <span className={styles.previewTag} aria-hidden="true">
              prévia ao vivo
            </span>
          </div>
          <ul className={styles.photos}>
            {photoSlots.map((p, i) => (
              <li key={i} className={styles.photo}>
                {p.url ? <img src={p.url} alt={p.alt} /> : <span>{p.alt}</span>}
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            {isPlate ? 'A prévia mostra cores e texto. As fotos mostram a peça real.' : 'A ilustração mostra as cores escolhidas. As fotos mostram a peça real.'}
          </p>
        </div>

        <div className={styles.info}>
          <div className={styles.head}>
            <span className="eyebrow">{product.typeLabel ?? categoryLabel[product.category]}</span>
            <h1 className={styles.title}>{product.title}</h1>
            <p className={styles.desc}>{product.description}</p>
            <span className={styles.price} aria-live="polite">
              {formatMoney(price)}
            </span>
            {/* TODO(decisão): parcelamento e desconto do Pix. */}
            <span className={styles.terms}>ou em até [N]x no cartão · Pix com [X]% de desconto</span>
          </div>

          <div className={styles.group}>
            <PalettePicker label={isPlate ? 'Paleta de cores' : 'Cores (base e detalhe)'} palettes={available} value={palette?.id ?? paletteId} onChange={setPaletteId} />
            {isDoor && (
              <p className={styles.tip}>
                <strong>Onde vai ficar?</strong> Porta de madeira escura: Deep Blue ou Light Mode. Porta branca ou clara: Dark Mode.
              </p>
            )}
          </div>

          {product.tiers && product.tiers.length > 0 && (
            <OptionGroup
              legend="Escolha a opção"
              variant="card"
              layout="column"
              value={tierId}
              onChange={setTierId}
              options={product.tiers.map((t) => ({
                value: t.id,
                label: (
                  <span className={styles.tierLabel}>
                    {t.label}
                    {t.recommended && (
                      <Badge tone="marinho" icon="check">
                        Mais escolhido
                      </Badge>
                    )}
                  </span>
                ),
                detail: (
                  <>
                    {t.description}
                    <span className={styles.tierSize}> · {t.sizeLabel}</span>
                  </>
                ),
                aside: formatMoney(product.basePriceCents + t.priceDeltaCents + (material?.priceDeltaCents ?? 0)),
              }))}
            />
          )}

          {product.finish && (
            <div className={styles.finishRow}>
              <span className="eyebrow">Acabamento</span>
              <span className={styles.finishValue}>
                <span className={styles.finishSwatch} aria-hidden="true">
                  <PlatePreview bare size="xs" palette={palette} texture={product.finish.id} lines={['']} />
                </span>
                <strong>{product.finish.name}</strong>
                <span className={styles.hint}>fixo neste modelo · impressa de cabeça para baixo, texto rente</span>
              </span>
            </div>
          )}

          {product.sizes.length > 1 && (
            <OptionGroup legend="Tamanho" value={sizeId} onChange={setSizeId} options={product.sizes.map((s) => ({ value: s.id, label: s.label }))} />
          )}

          <div className={styles.group}>
            <OptionGroup
              legend="Material"
              value={materialId}
              onChange={setMaterialId}
              options={product.materials.map((m) => ({ value: m.id, label: m.label }))}
            />
            <span className={styles.hint}>{material?.hint}</span>
          </div>

          {perso.enabled && (
            <PersonalizeField
              label={perso.label}
              placeholder={perso.placeholder}
              required={perso.required}
              value={text}
              onChange={setText}
              max={max}
              error={error}
              showError={tried}
              hint={perso.template ? 'Seu texto entra na primeira linha da placa.' : 'Troca a última linha da placa. Deixe vazio para usar o padrão.'}
            />
          )}

          <div className={styles.buy}>
            {product.availability === 'em_breve' ? (
              <NotifyMe slug={product.slug} title={product.title} expected={product.expectedLabel} />
            ) : (
              <Button block onClick={addToCart}>
                Adicionar ao carrinho
              </Button>
            )}
            {product.kind !== 'acessorio' && (
              <DoorPreview
                label={isDoor ? 'Ver na minha porta' : 'Ver na minha mesa'}
                widthCm={size?.widthCm}
                plate={<ProductVisual bare kind={product.kind} palette={palette} texture={product.finish?.id} lines={lines} size="lg" />}
              />
            )}
            <QueueStrip variant="inline" />
            <ul className={styles.facts}>
              <li>
                <Icon name="clock" size={16} />
                Produção em {product.productionDays} dias úteis depois do pagamento (mais a fila do momento)
              </li>
              <li>
                <Icon name="truck" size={16} />
                Frete calculado no checkout pelo CEP
              </li>
              {isDoor && (
                <li>
                  <Icon name="screw" size={16} />
                  Inclui furos de 5 mm para parafuso e bucha · fita dupla face opcional
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <section className={styles.specs} aria-labelledby="specs-title">
        <h2 id="specs-title" className={styles.h2}>
          Detalhes técnicos
        </h2>
        <dl className={styles.specGrid}>
          {product.specs.map((s) => (
            <div key={s.label} className={styles.spec}>
              <dt className="eyebrow">{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
