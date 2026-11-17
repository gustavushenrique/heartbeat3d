import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listRegistry, type RegistryKind } from '@/api/endpoints';
import { queryKeys, usePaletas, useProdutos } from '@/api/queries';
import type { FilamentColor, PlateShape, PlateTexture } from '@/api/types';
import { Icon, PlatePreview } from '@/components/ds';
import { RegistryEditor, type FieldDef } from '@/features/admin/RegistryEditor';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import styles from './AdminPersonalizationPage.module.css';

const TABS: { id: string; kind: RegistryKind; label: string; lead: string }[] = [
  {
    id: 'cores',
    kind: 'filaments',
    label: 'Cores',
    lead: 'As cores de filamento que você tem. Só as disponíveis aparecem no montador e nas paletas da loja; uma paleta some se qualquer cor dela ficar indisponível.',
  },
  {
    id: 'formatos',
    kind: 'shapes',
    label: 'Formatos',
    lead: 'Os formatos de placa que podem ser impressos personalizados no "Monte sua placa". O limite de linhas e caracteres garante texto legível.',
  },
  {
    id: 'acabamentos',
    kind: 'finishes',
    label: 'Acabamentos',
    lead: 'As placas de impressão que você tem. O acabamento sai na frente da peça (impressa de cabeça para baixo). Indisponível = some do montador.',
  },
];

const colorFields: FieldDef<FilamentColor>[] = [
  { key: 'name', label: 'Nome', type: 'text', wide: true },
  { key: 'hex', label: 'Tom (hex)', type: 'hex', hint: 'Aproximado. Calibre com foto da peça.', wide: true },
  { key: 'materials', label: 'Tenho em', type: 'materials' },
  { key: 'available', label: 'Disponível na loja', type: 'checkbox' },
];

const shapeFields: FieldDef<PlateShape>[] = [
  { key: 'name', label: 'Nome', type: 'text', wide: true },
  { key: 'widthCm', label: 'Largura (cm)', type: 'number', min: 1, max: 30, step: 0.5 },
  { key: 'heightCm', label: 'Altura (cm)', type: 'number', min: 1, max: 30, step: 0.5 },
  { key: 'maxLines', label: 'Máx. de linhas', type: 'number', min: 1, max: 6 },
  { key: 'maxCharsPerLine', label: 'Máx. caracteres/linha', type: 'number', min: 4, max: 40 },
  { key: 'priceDeltaCents', label: 'Acréscimo no preço', type: 'money', hint: 'Negativo = mais barato que o padrão.' },
  { key: 'rounded', label: 'Contorno redondo', type: 'checkbox' },
  { key: 'available', label: 'Disponível na loja', type: 'checkbox' },
];

const finishFields: FieldDef<PlateTexture>[] = [
  { key: 'name', label: 'Nome', type: 'text', wide: true },
  { key: 'hint', label: 'Descrição para o cliente', type: 'textarea', wide: true },
  { key: 'priceDeltaCents', label: 'Acréscimo no preço', type: 'money' },
  { key: 'available', label: 'Disponível na loja', type: 'checkbox' },
];

export function AdminPersonalizationPage() {
  const [params] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get('aba')) ?? TABS[0]!;
  return (
    <main className={styles.page}>
      <div className={styles.head}>
        <span className="eyebrow">cadastro</span>
        <h1 className={styles.title}>Personalização</h1>
        <p className={styles.lead}>O que você consegue imprimir hoje. A loja só oferece o que estiver marcado como disponível aqui.</p>
      </div>

      <nav aria-label="Seções do cadastro" className={styles.tabs}>
        {TABS.map((t) => (
          <Link key={t.id} to={`/admin/personalizacao?aba=${t.id}`} className={styles.tab} aria-current={t.id === tab.id ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="aba-titulo" className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 id="aba-titulo" className={styles.h2}>
            {tab.label}
          </h2>
          <p className={styles.muted}>{tab.lead}</p>
        </div>
        {tab.kind === 'filaments' && <ColorsTab />}
        {tab.kind === 'shapes' && <ShapesTab />}
        {tab.kind === 'finishes' && <FinishesTab />}
      </section>
    </main>
  );
}

function useRegistry<K extends RegistryKind>(kind: K) {
  return useQuery({ queryKey: queryKeys.registry(kind), queryFn: ({ signal }) => listRegistry(kind, signal) });
}

function Summary({ items }: { items: { available: boolean }[] }) {
  const on = items.filter((i) => i.available).length;
  return (
    <p className={styles.summary}>
      <span>
        <Icon name="check" size={14} /> {on} disponíve{on === 1 ? 'l' : 'is'}
      </span>
      <span>
        <Icon name="x" size={14} /> {items.length - on} indisponíve{items.length - on === 1 ? 'l' : 'is'}
      </span>
    </p>
  );
}

function Loading({ error }: { error: boolean }) {
  return error ? (
    <p role="alert" className={styles.muted}>
      Não foi possível carregar o cadastro.
    </p>
  ) : (
    <p className={styles.muted}>Carregando…</p>
  );
}

function ColorsTab() {
  const q = useRegistry('filaments');
  // O cadastro ainda é mock (módulo 4); as paletas que usam a cor já vêm do catálogo real.
  const palettes = usePaletas();
  if (!q.data) return <Loading error={q.isError} />;
  const usedIn = (c: FilamentColor) => {
    const names = (palettes.data ?? []).filter((p) => [p.cor_base, p.cor_texto, p.cor_destaque, p.cor_realce].includes(c.id)).map((p) => p.nome);
    return names.length ? `Usada nas paletas ${names.join(', ')}.` : undefined;
  };
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        kind="filaments"
        noun="cor"
        newLabel="Nova cor"
        items={q.data}
        fields={colorFields}
        empty={{ id: undefined as unknown as string, name: '', hex: '#888888', available: true, materials: ['pla'] }}
        usage={usedIn}
        preview={(c) => (
          <span className={styles.colorPreview}>
            {/* Cor vinda do cadastro (dado), não do código: por isso o estilo inline. */}
            <span className={styles.swatch} style={{ background: /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : 'transparent' }} aria-hidden="true" />
            <code className={styles.hex}>{c.hex}</code>
          </span>
        )}
      />
    </>
  );
}

function ShapesTab() {
  const q = useRegistry('shapes');
  const { map } = usePaletteMap();
  if (!q.data) return <Loading error={q.isError} />;
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        kind="shapes"
        noun="formato"
        newLabel="Novo formato"
        items={q.data}
        fields={shapeFields}
        empty={{ id: undefined as unknown as string, name: '', widthCm: 15, heightCm: 15, aspectRatio: 1, rounded: false, maxLines: 3, maxCharsPerLine: 16, priceDeltaCents: 0, available: true }}
        preview={(s) => {
          const ratio = s.widthCm > 0 && s.heightCm > 0 ? s.widthCm / s.heightCm : 1;
          return (
            <span className={styles.shapePreview} style={{ width: `${Math.min(150, 72 * ratio)}px` }}>
              <PlatePreview bare size="sm" palette={coresDoSlug(map, 'deep')} shape={{ aspectRatio: ratio, rounded: s.rounded }} lines={[`${s.widthCm}×${s.heightCm}`, `${s.maxLines} linhas`]} />
            </span>
          );
        }}
      />
    </>
  );
}

function FinishesTab() {
  const q = useRegistry('finishes');
  const products = useProdutos();
  const { map } = usePaletteMap();
  if (!q.data) return <Loading error={q.isError} />;
  const usedIn = (f: PlateTexture) => {
    const n = (products.data ?? []).filter((p) => p.acabamento?.slug === f.id).length;
    return n ? `Acabamento fixo de ${n} produto${n === 1 ? '' : 's'} do catálogo.` : undefined;
  };
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        kind="finishes"
        noun="acabamento"
        newLabel="Novo acabamento"
        items={q.data}
        fields={finishFields}
        empty={{ id: undefined as unknown as string, name: '', hint: '', priceDeltaCents: 0, available: true }}
        usage={usedIn}
        preview={(f) => (
          <span className={styles.finishPreview}>
            <PlatePreview bare size="sm" palette={coresDoSlug(map, 'dark')} texture={f.id} lines={['HTTP/1.1 200 OK']} />
          </span>
        )}
      />
    </>
  );
}
