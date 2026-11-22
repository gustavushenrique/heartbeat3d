import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { Produto } from '@/api/endpoints';
import { useProduto } from '@/api/queries';
import type { Material } from '@/api/types';
import { Badge, Button, Icon, OptionGroup, PalettePicker, PersonalizeField, PlatePreview, ProductVisual } from '@/components/ds';
import { adicionarComAviso } from '@/features/cart/avisos';
import { formatMoney } from '@/lib/format';
import { coresDaPaleta, coresDoSlug, paletasDosSlugs, usePaletteMap } from '@/lib/palettes';
import { applyCustomText, maxCharsFor, validateCustomText } from '@/lib/personalization';
import { NotFoundPage } from './NotFoundPage';
import { DoorPreview } from '@/features/preview/DoorPreview';
import { QueueStrip } from '@/features/queue/QueueStrip';
import { NotifyMe } from '@/features/waitlist/NotifyMe';
import styles from './ProductPage.module.css';

export function ProductPage() {
  const { slug = '' } = useParams();
  const product = useProduto(slug);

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

function ProductView({ product }: { product: Produto }) {
  const { map } = usePaletteMap();

  const isDoor = product.subcategoria === 'porta';
  const isPlate = product.tipo !== 'ACESSORIO';
  const niveis = product.opcoes.filter((o) => o.tipo === 'NIVEL');
  const tamanhos = product.opcoes.filter((o) => o.tipo === 'TAMANHO');

  // Abre na opção recomendada (Padrão), que é a que deve vender mais (RN-035), e no material
  // padrão do produto.
  const [optionId, setOptionId] = useState((product.opcoes.find((o) => o.recomendada) ?? product.opcoes[0])?.id ?? '');
  const [materialId, setMaterialId] = useState<Material>(((product.materiais.find((m) => m.padrao) ?? product.materiais[0])?.slug ?? 'pla') as Material);
  const [paletteId, setPaletteId] = useState(product.paleta_padrao ?? '');
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);

  // RN-038: o servidor diz em quais materiais cada paleta pode ser oferecida.
  const available = useMemo(
    () => paletasDosSlugs(map, product.paletas_oferecidas.filter((p) => p.materiais.includes(materialId)).map((p) => p.slug)),
    [map, product.paletas_oferecidas, materialId],
  );
  // Se a paleta escolhida não existe no material, vale a primeira oferecida.
  const palette = available.find((p) => p.slug === paletteId) ?? available[0];
  const cores = palette ? coresDaPaleta(palette) : coresDoSlug(map, product.paleta_padrao);
  const opcao = product.opcoes.find((o) => o.id === optionId);
  const material = product.materiais.find((m) => m.slug === materialId);
  const perso = product.personalizacao;
  const max = maxCharsFor(perso, opcao);
  const error = perso.ativa ? validateCustomText(text, perso, max) : null;

  const lines = applyCustomText(product.linhas_previa, perso, text);
  // Estimativa da tela: a opção mais o acréscimo do material. Quem cobra é o servidor.
  const price = (opcao?.preco_centavos ?? 0) + (material?.acrescimo_centavos ?? 0);
  const ehNivel = opcao?.tipo === 'NIVEL';

  function addToCart() {
    setTried(true);
    if (error || !palette || !opcao || !material) return;
    adicionarComAviso(
      {
        productId: product.id,
        slug: product.slug,
        title: product.titulo,
        typeLabel: product.tipo_rotulo,
        paletteId: palette.slug,
        optionId: opcao.id,
        sizeLabel: ehNivel ? (opcao.medida_texto ?? opcao.nome) : opcao.nome,
        materialId,
        customText: perso.ativa ? text : undefined,
        unitPriceCents: price,
        baseLines: product.linhas_previa,
        personalization: perso.ativa ? perso : undefined,
        maxChars: perso.ativa ? max : undefined,
        productionDays: product.dias_producao,
        finish: product.acabamento,
        kind: product.tipo,
        art: product.ilustracao,
        ...(ehNivel ? { tierLabel: opcao.nome } : {}),
      },
      [product.titulo, palette.nome, opcao.nome].join(' · '),
    );
  }

  // TODO(decisão): fotos reais da peça. A API ainda não entrega imagens (módulo 5, PT-026).
  const photoSlots = isPlate
    ? [{ alt: isDoor ? '[FOTO na porta]' : '[FOTO na mesa]' }, { alt: '[FOTO detalhe do acabamento]' }, { alt: '[VÍDEO impressão]' }]
    : [{ alt: '[FOTO no setup]' }, { alt: '[FOTO de perto]' }, { alt: '[VÍDEO impressão]' }];

  return (
    <main className={`container ${styles.page}`}>
      <nav aria-label="Caminho" className={styles.crumbs}>
        <Link to="/">~</Link> / <Link to={`/categoria/${product.categoria}`}>{product.categoria}</Link> /{' '}
        <span aria-current="page">{product.slug}</span>
      </nav>

      <div className={styles.layout}>
        <div className={styles.media}>
          <div className={styles.previewBox}>
            <ProductVisual
              kind={product.tipo}
              art={product.ilustracao ?? undefined}
              palette={cores}
              texture={product.acabamento?.slug}
              size="lg"
              lines={lines}
              label={`${product.titulo}${ehNivel ? `, opção ${opcao.nome}` : ''}, cores ${palette?.nome ?? ''}`}
            />
            <span className={styles.previewTag} aria-hidden="true">
              prévia ao vivo
            </span>
          </div>
          <ul className={styles.photos}>
            {photoSlots.map((p, i) => (
              <li key={i} className={styles.photo}>
                <span>{p.alt}</span>
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            {isPlate ? 'A prévia mostra cores e texto. As fotos mostram a peça real.' : 'A ilustração mostra as cores escolhidas. As fotos mostram a peça real.'}
          </p>
        </div>

        <div className={styles.info}>
          <div className={styles.head}>
            <span className="eyebrow">{product.tipo_rotulo}</span>
            <h1 className={styles.title}>{product.titulo}</h1>
            <p className={styles.desc}>{product.descricao}</p>
            <span className={styles.price} aria-live="polite">
              {formatMoney(price)}
            </span>
            {/* RN-085 e RN-086: as condições vêm do servidor, pela opção escolhida. Com acréscimo de
                material, o preço no Pix da opção não vale mais, e a tela só anuncia o desconto; as
                parcelas da opção nunca prometem mais do que o preço final dá. */}
            {opcao && (
              <span className={styles.terms}>
                {(material?.acrescimo_centavos ?? 0) === 0 ? `${formatMoney(opcao.preco_pix_centavos)} no Pix` : 'Desconto no Pix'}
                {opcao.parcelas_sem_juros > 1 ? ` · ou até ${opcao.parcelas_sem_juros}x sem juros no cartão` : ' · ou no cartão'}
              </span>
            )}
            {/* RN-065: os cupons anunciados neste produto. O desconto é conferido no carrinho. */}
            {product.cupons_destaque.map((c) => (
              <span key={c.codigo} className={styles.cupom}>
                <Icon name="tag" size={16} />
                {/* Um bloco de texto só: a frase quebra como texto corrido, e o código nunca se parte. */}
                <span>
                  {c.texto} · use o cupom <code className={styles.cupomCodigo}>{c.codigo}</code>
                </span>
              </span>
            ))}
          </div>

          <div className={styles.group}>
            <PalettePicker label={isPlate ? 'Paleta de cores' : 'Cores (base e detalhe)'} palettes={available} value={palette?.slug ?? paletteId} onChange={setPaletteId} />
            {isDoor && (
              <p className={styles.tip}>
                <strong>Onde vai ficar?</strong> Porta de madeira escura: Deep Blue ou Light Mode. Porta branca ou clara: Dark Mode.
              </p>
            )}
          </div>

          {niveis.length > 0 && (
            <OptionGroup
              legend="Escolha a opção"
              variant="card"
              layout="column"
              value={optionId}
              onChange={setOptionId}
              options={niveis.map((t) => ({
                value: t.id,
                label: (
                  <span className={styles.tierLabel}>
                    {t.nome}
                    {t.recomendada && (
                      <Badge tone="marinho" icon="check">
                        Mais escolhido
                      </Badge>
                    )}
                  </span>
                ),
                detail: (
                  <>
                    {t.descricao}
                    {t.medida_texto && <span className={styles.tierSize}> · {t.medida_texto}</span>}
                  </>
                ),
                aside: formatMoney(t.preco_centavos + (material?.acrescimo_centavos ?? 0)),
              }))}
            />
          )}

          {product.acabamento && (
            <div className={styles.finishRow}>
              <span className="eyebrow">Acabamento</span>
              <span className={styles.finishValue}>
                <span className={styles.finishSwatch} aria-hidden="true">
                  <PlatePreview bare size="xs" palette={cores} texture={product.acabamento.slug} lines={['']} />
                </span>
                <strong>{product.acabamento.nome}</strong>
                <span className={styles.hint}>fixo neste modelo · impressa de cabeça para baixo, texto rente</span>
              </span>
            </div>
          )}

          {tamanhos.length > 1 && (
            <OptionGroup legend="Tamanho" value={optionId} onChange={setOptionId} options={tamanhos.map((s) => ({ value: s.id, label: s.nome }))} />
          )}

          <div className={styles.group}>
            <OptionGroup
              legend="Material"
              value={materialId}
              onChange={setMaterialId}
              options={product.materiais.map((m) => ({ value: m.slug as Material, label: m.rotulo }))}
            />
            <span className={styles.hint}>{material?.dica}</span>
          </div>

          {perso.ativa && (
            <PersonalizeField
              label={perso.rotulo ?? 'Seu texto'}
              placeholder={perso.exemplo ?? undefined}
              required={perso.obrigatoria}
              value={text}
              onChange={setText}
              max={max}
              error={error}
              showError={tried}
              hint={perso.modelo ? 'Seu texto entra na primeira linha da placa.' : 'Troca a última linha da placa. Deixe vazio para usar o padrão.'}
            />
          )}

          <div className={styles.buy}>
            {product.disponibilidade === 'EM_BREVE' ? (
              <NotifyMe slug={product.slug} title={product.titulo} expected={product.previsao_texto ?? undefined} />
            ) : (
              <Button block onClick={addToCart}>
                Adicionar ao carrinho
              </Button>
            )}
            {isPlate && (
              <DoorPreview
                label={isDoor ? 'Ver na minha porta' : 'Ver na minha mesa'}
                widthCm={opcao?.largura_mm ? opcao.largura_mm / 10 : undefined}
                plate={<ProductVisual bare kind={product.tipo} palette={cores} texture={product.acabamento?.slug} lines={lines} size="lg" />}
              />
            )}
            <QueueStrip variant="inline" />
            <ul className={styles.facts}>
              <li>
                <Icon name="clock" size={16} />
                Produção em {product.dias_producao} dias úteis depois do pagamento (mais a fila do momento)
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
          {product.especificacoes.map((s) => (
            <div key={s.rotulo} className={styles.spec}>
              <dt className="eyebrow">{s.rotulo}</dt>
              <dd>{s.valor}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
