import { useId, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCores, useMontador } from '@/api/queries';
import type { Filament, PlateBuild } from '@/api/types';
import { Button, ChipButton, ChipGroup, FilamentPicker, Icon, PlatePreview, TextField } from '@/components/ds';
import {
  buildIssues,
  buildToParams,
  buildVariant,
  customMaxChars,
  customMaxLines,
  filamentsFor,
  medidaDoFormato,
  opcoesDaPlaca,
  padraoDaPlaca,
  paramsToBuild,
  phraseFits,
  resolveBuild,
  vistaDoFormato,
  ID_DA_PLACA_MONTADA,
  type OpcoesDaPlaca,
} from '@/features/builder/builder';
import { DoorPreview } from '@/features/preview/DoorPreview';
import { notify } from '@/components/Toast';
import { CUSTOM_PHRASE_ID } from '@/api/types';
import { adicionarComAviso } from '@/features/cart/avisos';
import { formatMoney } from '@/lib/format';
import { useMediaQuery } from '@/lib/useMediaQuery';
import styles from './BuilderPage.module.css';

export function BuilderPage() {
  const montador = useMontador();
  const cores = useCores();
  const options = useMemo(() => (montador.data && cores.data ? opcoesDaPlaca(montador.data, cores.data) : undefined), [montador.data, cores.data]);
  if (montador.isError || cores.isError)
    return (
      <main className={`container ${styles.page}`}>
        <p role="alert">Não foi possível carregar o montador agora. Tente de novo em instantes.</p>
      </main>
    );
  if (!options)
    return (
      <main className={`container ${styles.page}`} aria-busy="true">
        <Intro />
        <div className={styles.layout}>
          <div className={styles.stage}>
            <PlatePreview size="lg" lines={['', '']} />
          </div>
        </div>
      </main>
    );
  return <Builder options={options} />;
}

function Intro() {
  return (
    <header className={styles.intro}>
      <span className="eyebrow">./monte-sua-placa --interativo</span>
      <h1 className={styles.title}>Monte a sua placa.</h1>
      <p className={styles.lead}>Escolha o formato, as cores do filamento, a frase e o acabamento. A prévia muda na hora, do jeito que vai sair da impressora.</p>
    </header>
  );
}

/** Grupo de rádio em "tiles" (formato, frase, textura). */
function Tiles<T extends string>({
  legend,
  value,
  onChange,
  options,
  columns = 'auto',
}: {
  legend: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; visual?: ReactNode; label: ReactNode; detail?: ReactNode; disabled?: boolean }[];
  columns?: 'auto' | 'wide';
}) {
  const name = useId();
  return (
    <fieldset className={styles.fieldset}>
      <legend className="visually-hidden">{legend}</legend>
      <div className={columns === 'wide' ? styles.tilesWide : styles.tiles}>
        {options.map((o) => (
          <label key={o.value} className={[styles.tile, o.disabled && styles.tileOff].filter(Boolean).join(' ')}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              disabled={o.disabled}
              onChange={() => onChange(o.value)}
              className={styles.radio}
            />
            {o.visual && <span className={styles.tileVisual}>{o.visual}</span>}
            <span className={styles.tileLabel}>{o.label}</span>
            {o.detail && <span className={styles.tileDetail}>{o.detail}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: ReactNode; children: ReactNode }) {
  const id = `passo-${n}`;
  return (
    <section className={styles.step} aria-labelledby={id}>
      <div className={styles.stepHead}>
        <h2 id={id} className={styles.stepTitle}>
          <span className={styles.stepNum}>{String(n).padStart(2, '0')}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

/** Combinação aleatória válida: frase que cabe e fonte diferente da base. */
function surprise(o: OpcoesDaPlaca): PlateBuild {
  const m = o.montador;
  const shape = pick(m.formatos);
  const phrases = m.frases.filter((p) => phraseFits(p, shape));
  const materialId = pick(m.materiais).slug as PlateBuild['materialId'];
  const cols = filamentsFor(o, materialId);
  const base = pick(cols).slug;
  const others = cols.filter((f) => f.slug !== base);
  const text = (others.length ? pick(others) : cols[0]!).slug;
  const accent = (others.length ? pick(others) : cols[0]!).slug;
  return { shapeId: shape.slug, materialId, textureId: pick(m.acabamentos).slug, baseColor: base, textColor: text, accentColor: accent, phraseId: pick(phrases.length ? phrases : m.frases).slug };
}

function Builder({ options: o }: { options: OpcoesDaPlaca }) {
  const m = o.montador;
  // Abre pelo link compartilhado (?f=…&m=…) se houver; senão, nos padrões.
  const [params] = useSearchParams();
  const [build, setBuild] = useState<PlateBuild>(() => (params.get('f') ? paramsToBuild(o, params) : padraoDaPlaca(o)));
  const [tag, setTag] = useState<string>('todas');
  const set = <K extends keyof PlateBuild>(k: K, v: PlateBuild[K]) => setBuild((b) => ({ ...b, [k]: v }));

  const { shape, texture, phrase, colors, priceCents } = resolveBuild(o, build);
  const issues = buildIssues(o, build);
  const blocking = issues.some((i) => i.level === 'error');
  const issueFor = (field: 'text' | 'accent' | 'phrase') => {
    const i = issues.find((x) => x.field === field);
    return i ? { level: i.level, text: i.message } : undefined;
  };

  const tags = useMemo(() => Array.from(new Set(m.frases.map((p) => p.grupo))), [m.frases]);
  const phrases = m.frases.filter((p) => tag === 'todas' || p.grupo === tag);
  const lines = phrase?.linhas ?? [''];
  const shapeView = shape ? vistaDoFormato(shape) : undefined;

  /** Link com todas as escolhas: abre o montador igualzinho. Usa o compartilhamento do celular quando existe. */
  async function share() {
    const url = `${window.location.origin}/monte-sua-placa?${buildToParams(build).toString()}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Olha a placa que eu montei', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      notify.ok('Link copiado.', { description: 'Quem abrir vê a mesma placa no montador.' });
    } catch {
      // Sem como copiar sozinho: o link fica à vista até a pessoa copiar e fechar.
      notify.ok('Copie o link da placa', { description: url, persistent: true });
    }
  }

  function addToCart() {
    if (blocking || !shape || !texture || !phrase) return;
    adicionarComAviso(
      {
        productId: ID_DA_PLACA_MONTADA,
        slug: ID_DA_PLACA_MONTADA,
        title: 'Placa montada',
        typeLabel: 'Placa montada',
        optionId: '',
        sizeLabel: `${shape.nome} · ${medidaDoFormato(shape)}`,
        materialId: build.materialId,
        unitPriceCents: priceCents,
        baseLines: phrase.linhas,
        productionDays: m.dias_producao,
        build,
        buildView: { colors, shape: shapeView!, texture: texture.slug, variant: buildVariant(o, build) },
      },
      buildVariant(o, build),
    );
  }

  const color = (k: 'baseColor' | 'textColor' | 'accentColor') => (f: Filament) => set(k, f);
  // Mesmo ponto de quebra do CSS (BuilderPage.module.css), onde a prévia deixa de acompanhar a rolagem.
  const empilhado = useMediaQuery('(max-width: 960px)');
  const colorsForMaterial = filamentsFor(o, build.materialId);

  /** Troca o material e, se alguma cor não existir nele, troca pela primeira disponível. */
  function changeMaterial(materialId: PlateBuild['materialId']) {
    const ok = filamentsFor(o, materialId).map((f) => f.slug);
    const fix = (c: string, avoid?: string) => (ok.includes(c) && c !== avoid ? c : (ok.find((x) => x !== avoid) ?? ok[0] ?? c));
    setBuild((b) => {
      const baseColor = fix(b.baseColor);
      return { ...b, materialId, baseColor, textColor: fix(b.textColor, baseColor), accentColor: ok.includes(b.accentColor) ? b.accentColor : fix(b.accentColor, baseColor) };
    });
  }

  // Total e botão de compra. Com duas colunas, ficam na coluna da prévia, que acompanha a
  // rolagem: o preço segue à vista sem cobrir as opções. Com as colunas empilhadas, ficam no
  // fim dos passos, depois da última escolha.
  const compra = (
    <div className={styles.buy}>
      <div className={styles.total}>
        <span>
          <span className="eyebrow">Total da placa</span>
          <span className={styles.price} aria-live="polite">
            {formatMoney(priceCents)}
          </span>
        </span>
        <span className={styles.prod}>
          <Icon name="clock" size={16} />
          Produção em {m.dias_producao} dias úteis
        </span>
      </div>
      <Button block onClick={addToCart} disabled={blocking}>
        Adicionar ao carrinho
      </Button>
      {blocking && <p className={styles.blockMsg}>Resolva o que está em vermelho para continuar.</p>}
      <div className={styles.secondaryActions}>
        <Button variant="ghost" size="sm" onClick={share}>
          <Icon name="copy" size={16} /> Compartilhar esta placa
        </Button>
      </div>
    </div>
  );

  return (
    <main className={`container ${styles.page}`}>
      <Intro />

      <div className={styles.layout}>
        {/* Palco: prévia ao vivo */}
        <div className={styles.stage}>
          <div className={styles.stageBox}>
            <span className={styles.liveTag} aria-hidden="true">
              prévia ao vivo
            </span>
            <PlatePreview palette={colors} shape={shapeView} texture={texture?.slug} size="lg" lines={lines} />
          </div>
          {!empilhado && compra}
          <dl className={styles.specs}>
            <div>
              <dt>Formato</dt>
              <dd>{shape ? `${shape.nome} · ${medidaDoFormato(shape)}` : '—'}</dd>
            </div>
            <div>
              <dt>Acabamento</dt>
              <dd>{texture?.nome ?? '—'}</dd>
            </div>
            <div>
              <dt>Cores</dt>
              <dd>{buildVariant(o, build).split(' · ').pop()}</dd>
            </div>
          </dl>
          <DoorPreview
            label="Ver na minha porta ou mesa"
            widthCm={shape ? shape.largura_mm / 10 : undefined}
            plate={<PlatePreview bare palette={colors} shape={shapeView} texture={texture?.slug} size="lg" lines={lines} />}
          />
          <p className={styles.note}>A prévia mostra formato, cores, texto e acabamento. Toda placa é impressa de cabeça para baixo: o acabamento sai na frente e o texto fica rente à superfície, sem relevo.</p>
        </div>

        {/* Passos */}
        <div className={styles.steps}>
          <Step
            n={1}
            title="Formato"
            aside={
              <button type="button" className={styles.surprise} onClick={() => setBuild(surprise(o))}>
                <Icon name="arrowRight" size={16} />
                Surpreenda-me
              </button>
            }
          >
            <Tiles
              legend="Formato"
              value={build.shapeId}
              onChange={(v) => set('shapeId', v)}
              options={m.formatos.map((s) => ({
                value: s.slug,
                visual: <span className={styles.shapeIcon} style={{ aspectRatio: String(vistaDoFormato(s).aspectRatio), borderRadius: s.arredondado ? '50%' : undefined }} />,
                label: s.nome,
                detail: `${medidaDoFormato(s)} · até ${s.max_linhas} linhas`,
              }))}
            />
          </Step>

          <Step n={2} title="Material">
            <Tiles
              legend="Material"
              value={build.materialId}
              onChange={changeMaterial}
              options={m.materiais.map((mt) => ({
                value: mt.slug as PlateBuild['materialId'],
                label: (
                  <>
                    {mt.rotulo}
                    {mt.acrescimo_centavos > 0 && <span className={styles.delta}> +{formatMoney(mt.acrescimo_centavos)}</span>}
                  </>
                ),
                detail: `${mt.dica} ${filamentsFor(o, mt.slug as PlateBuild['materialId']).length} cores.`,
              }))}
            />
          </Step>

          <Step n={3} title="Cores">
            <div className={styles.colors}>
              <FilamentPicker legend="Cor da base" filaments={colorsForMaterial} value={build.baseColor} onChange={color('baseColor')} />
              <FilamentPicker legend="Cor da fonte" filaments={colorsForMaterial} value={build.textColor} onChange={color('textColor')} message={issueFor('text')} />
              <FilamentPicker
                legend="Cor principal (borda e 1ª linha)"
                filaments={colorsForMaterial}
                value={build.accentColor}
                onChange={color('accentColor')}
                message={issueFor('accent')}
              />
            </div>
          </Step>

          <Step
            n={4}
            title="Frase"
            aside={
              <ChipGroup label="Filtrar frases">
                <ChipButton size="sm" active={tag === 'todas'} onClick={() => setTag('todas')}>
                  Todas
                </ChipButton>
                {tags.map((t) => (
                  <ChipButton key={t} size="sm" active={tag === t} onClick={() => setTag(t)}>
                    {t[0]!.toUpperCase() + t.slice(1)}
                  </ChipButton>
                ))}
              </ChipGroup>
            }
          >
            <Tiles
              legend="Frase"
              columns="wide"
              value={build.phraseId}
              onChange={(v) => set('phraseId', v)}
              options={[
                {
                  value: CUSTOM_PHRASE_ID,
                  label: (
                    <span className={styles.phrase}>
                      <span className={styles.phraseFirst}>Escrever a minha</span>
                      <span>frase curta</span>
                    </span>
                  ),
                  detail: `até ${customMaxLines(o, shape)} linha${customMaxLines(o, shape) > 1 ? 's' : ''} de ${customMaxChars(o, shape)} caracteres`,
                },
                ...phrases.map((p) => {
                const fits = !shape || phraseFits(p, shape);
                return {
                  value: p.slug,
                  label: (
                    <span className={styles.phrase}>
                      {p.linhas.map((l, i) => (
                        <span key={i} className={i === 0 ? styles.phraseFirst : undefined}>
                          {l}
                        </span>
                      ))}
                    </span>
                  ),
                  detail: fits ? undefined : `não cabe no ${shape?.nome.toLowerCase()}`,
                  disabled: !fits && p.slug !== build.phraseId,
                };
              }),
              ]}
            />
            {build.phraseId === CUSTOM_PHRASE_ID && (
              <div className={styles.customPhrase}>
                {Array.from({ length: customMaxLines(o, shape) }, (_, i) => {
                  const v = build.customLines?.[i] ?? '';
                  const max = customMaxChars(o, shape);
                  return (
                    <TextField
                      key={i}
                      label={i === 0 ? 'Linha 1 (destaque)' : `Linha ${i + 1} (opcional)`}
                      mono
                      value={v}
                      maxLength={max}
                      placeholder={i === 0 ? 'ana@quarto' : 'não perturbe'}
                      autoComplete="off"
                      spellCheck={false}
                      meta={`${v.length}/${max}`}
                      onChange={(e) =>
                        setBuild((b) => {
                          const lines = [...(b.customLines ?? [])];
                          lines[i] = e.target.value;
                          return { ...b, customLines: lines };
                        })
                      }
                    />
                  );
                })}
                <p className={styles.note}>Sai exatamente como você digitar. Confira acentos e letras maiúsculas.</p>
              </div>
            )}
            {issueFor('phrase') && (
              <p className={styles.error} role="alert">
                <Icon name="alert" size={14} />
                {issueFor('phrase')!.text}
                {build.phraseId !== CUSTOM_PHRASE_ID && ' Escolha outra frase ou outro formato.'}
              </p>
            )}
          </Step>

          <Step n={5} title="Acabamento">
            <Tiles
              legend="Acabamento"
              value={build.textureId}
              onChange={(v) => set('textureId', v)}
              options={m.acabamentos.map((t) => ({
                value: t.slug,
                visual: (
                  <span className={styles.textureSwatch}>
                    <PlatePreview bare size="sm" palette={{ ...colors, name: t.nome }} shape={{ aspectRatio: 2, rounded: false }} texture={t.slug} lines={['']} />
                  </span>
                ),
                label: (
                  <>
                    {t.nome}
                    {t.acrescimo_centavos > 0 && <span className={styles.delta}> +{formatMoney(t.acrescimo_centavos)}</span>}
                  </>
                ),
                detail: t.dica,
              }))}
            />
          </Step>

          {empilhado && compra}
        </div>
      </div>
    </main>
  );
}
