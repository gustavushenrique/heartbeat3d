import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  cadastroDeAcabamentos,
  cadastroDeCores,
  cadastroDeFormatos,
  cadastroDePaletas,
  type AcabamentoDoAdmin,
  type CorDoAdmin,
  type EdicaoDeAcabamento,
  type EdicaoDeCor,
  type EdicaoDeFormato,
  type EdicaoDePaleta,
  type FormatoDoAdmin,
  type PaletaDoAdmin,
} from '@/api/endpoints';
import { queryKeys } from '@/api/queries';
import { Icon, PlatePreview } from '@/components/ds';
import { MontadorEditor } from '@/features/admin/MontadorEditor';
import { RegistryEditor, type FieldDef } from '@/features/admin/RegistryEditor';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import styles from './AdminPersonalizationPage.module.css';

type Aba = 'cores' | 'formatos' | 'acabamentos' | 'paletas' | 'montador';

const TABS: { id: Aba; label: string; lead: string }[] = [
  {
    id: 'cores',
    label: 'Cores',
    lead: 'As cores de filamento que você tem. Só as disponíveis aparecem no montador e nas paletas da loja; uma paleta some se qualquer cor dela ficar indisponível.',
  },
  {
    id: 'formatos',
    label: 'Formatos',
    lead: 'Os formatos de placa que podem ser impressos personalizados no "Monte sua placa". O limite de linhas e caracteres garante texto legível.',
  },
  {
    id: 'acabamentos',
    label: 'Acabamentos',
    lead: 'As placas de impressão que você tem. O acabamento sai na frente da peça (impressa de cabeça para baixo). Indisponível = some do montador.',
  },
  {
    id: 'paletas',
    label: 'Paletas',
    lead: 'Combinações de quatro cores oferecidas nos produtos e kits. A paleta aparece na loja só no material em que as quatro cores estão disponíveis.',
  },
  {
    id: 'montador',
    label: 'Montador',
    lead: 'Preço base, prazo, limites da frase própria, o que já vem escolhido, os materiais e as frases prontas do "Monte sua placa".',
  },
];

const colorFields: FieldDef<EdicaoDeCor>[] = [
  { key: 'nome', label: 'Nome', type: 'text', wide: true },
  { key: 'hex', label: 'Tom (hex)', type: 'hex', hint: 'Aproximado. Calibre com foto da peça.', wide: true },
  { key: 'materiais', label: 'Tenho em', type: 'materials' },
  { key: 'disponivel', label: 'Disponível na loja', type: 'checkbox' },
];

const shapeFields: FieldDef<EdicaoDeFormato>[] = [
  { key: 'nome', label: 'Nome', type: 'text', wide: true },
  { key: 'largura_mm', label: 'Largura (cm)', type: 'cm', min: 1, max: 30, step: 0.5 },
  { key: 'altura_mm', label: 'Altura (cm)', type: 'cm', min: 1, max: 30, step: 0.5 },
  { key: 'max_linhas', label: 'Máx. de linhas', type: 'number', min: 1, max: 6 },
  { key: 'max_caracteres_linha', label: 'Máx. caracteres/linha', type: 'number', min: 4, max: 40 },
  { key: 'acrescimo_centavos', label: 'Acréscimo no preço', type: 'money', hint: 'Negativo = mais barato que o padrão.' },
  { key: 'arredondado', label: 'Contorno redondo', type: 'checkbox' },
  { key: 'disponivel', label: 'Disponível na loja', type: 'checkbox' },
];

const finishFields: FieldDef<EdicaoDeAcabamento>[] = [
  { key: 'nome', label: 'Nome', type: 'text', wide: true },
  { key: 'dica', label: 'Descrição para o cliente', type: 'textarea', wide: true },
  { key: 'acrescimo_centavos', label: 'Acréscimo no preço', type: 'money' },
  { key: 'disponivel', label: 'Disponível na loja', type: 'checkbox' },
];

const paletteFields: FieldDef<EdicaoDePaleta>[] = [
  { key: 'nome', label: 'Nome', type: 'text', wide: true },
  { key: 'cor_base', label: 'Base', type: 'cor' },
  { key: 'cor_texto', label: 'Texto', type: 'cor', hint: 'Outra cor que a base, para o texto não sumir.' },
  { key: 'cor_destaque', label: 'Borda', type: 'cor' },
  { key: 'cor_realce', label: '1ª linha', type: 'cor' },
  { key: 'permitida_em_porta', label: 'Pode em placa de porta', type: 'checkbox', wide: true },
];

// O que a API devolve sem estar na edição (id, slug, uso) fica de fora: o formulário manda de
// volta só o que o admin pode mudar.
const edicaoDaCor = (c: CorDoAdmin): EdicaoDeCor => ({ nome: c.nome, hex: c.hex, materiais: c.materiais, disponivel: c.disponivel });
const edicaoDoFormato = (f: FormatoDoAdmin): EdicaoDeFormato => ({
  nome: f.nome,
  largura_mm: f.largura_mm,
  altura_mm: f.altura_mm,
  max_linhas: f.max_linhas,
  max_caracteres_linha: f.max_caracteres_linha,
  acrescimo_centavos: f.acrescimo_centavos,
  arredondado: f.arredondado,
  disponivel: f.disponivel,
});
const edicaoDoAcabamento = (a: AcabamentoDoAdmin): EdicaoDeAcabamento => ({ nome: a.nome, dica: a.dica, acrescimo_centavos: a.acrescimo_centavos, disponivel: a.disponivel });
const edicaoDaPaleta = (p: PaletaDoAdmin): EdicaoDePaleta => ({
  nome: p.nome,
  cor_base: p.cor_base,
  cor_texto: p.cor_texto,
  cor_destaque: p.cor_destaque,
  cor_realce: p.cor_realce,
  permitida_em_porta: p.permitida_em_porta,
});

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
        {tab.id === 'cores' && <ColorsTab />}
        {tab.id === 'formatos' && <ShapesTab />}
        {tab.id === 'acabamentos' && <FinishesTab />}
        {tab.id === 'paletas' && <PalettesTab />}
        {tab.id === 'montador' && <MontadorTab />}
      </section>
    </main>
  );
}

// As listas do admin trazem também o indisponível e onde cada item é usado: não são as da vitrine.
const useCoresDoAdmin = () => useQuery({ queryKey: queryKeys.cadastro('cores'), queryFn: ({ signal }) => cadastroDeCores.listar(signal) });
const useFormatosDoAdmin = () => useQuery({ queryKey: queryKeys.cadastro('formatos'), queryFn: ({ signal }) => cadastroDeFormatos.listar(signal) });
const useAcabamentosDoAdmin = () => useQuery({ queryKey: queryKeys.cadastro('acabamentos'), queryFn: ({ signal }) => cadastroDeAcabamentos.listar(signal) });
const usePaletasDoAdmin = () => useQuery({ queryKey: queryKeys.cadastro('paletas'), queryFn: ({ signal }) => cadastroDePaletas.listar(signal) });

/**
 * Os materiais que existem, tirados das cores. A API não tem rota de materiais: eles são só PLA e
 * PETG, cadastrados pela migração, e toda cor está em pelo menos um (RN-040).
 */
function materiaisDasCores(cores: CorDoAdmin[] | undefined): string[] {
  return [...new Set((cores ?? []).flatMap((c) => c.materiais))].sort();
}

function Summary({ items }: { items: { disponivel: boolean }[] }) {
  const on = items.filter((i) => i.disponivel).length;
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
  const q = useCoresDoAdmin();
  const materiais = useMemo(() => materiaisDasCores(q.data), [q.data]);
  if (!q.data) return <Loading error={q.isError} />;
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        cadastro={cadastroDeCores}
        chave={queryKeys.cadastro('cores')}
        noun="cor"
        newLabel="Nova cor"
        items={q.data}
        fields={colorFields}
        empty={{ nome: '', hex: '#888888', materiais: ['pla'], disponivel: true }}
        paraEdicao={edicaoDaCor}
        materiais={materiais}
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
  const q = useFormatosDoAdmin();
  const { map } = usePaletteMap();
  if (!q.data) return <Loading error={q.isError} />;
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        cadastro={cadastroDeFormatos}
        chave={queryKeys.cadastro('formatos')}
        noun="formato"
        newLabel="Novo formato"
        items={q.data}
        fields={shapeFields}
        empty={{ nome: '', largura_mm: 150, altura_mm: 150, max_linhas: 3, max_caracteres_linha: 16, acrescimo_centavos: 0, arredondado: false, disponivel: true }}
        paraEdicao={edicaoDoFormato}
        preview={(s) => {
          const ratio = s.largura_mm > 0 && s.altura_mm > 0 ? s.largura_mm / s.altura_mm : 1;
          const cm = (mm: number) => String(mm / 10).replace('.', ',');
          return (
            <span className={styles.shapePreview} style={{ width: `${Math.min(150, 72 * ratio)}px` }}>
              <PlatePreview
                bare
                size="sm"
                palette={coresDoSlug(map, 'deep')}
                shape={{ aspectRatio: ratio, rounded: !!s.arredondado }}
                lines={[`${cm(s.largura_mm)}×${cm(s.altura_mm)}`, `${s.max_linhas} linhas`]}
              />
            </span>
          );
        }}
      />
    </>
  );
}

function FinishesTab() {
  const q = useAcabamentosDoAdmin();
  const { map } = usePaletteMap();
  if (!q.data) return <Loading error={q.isError} />;
  return (
    <>
      <Summary items={q.data} />
      <RegistryEditor
        cadastro={cadastroDeAcabamentos}
        chave={queryKeys.cadastro('acabamentos')}
        noun="acabamento"
        newLabel="Novo acabamento"
        items={q.data}
        fields={finishFields}
        empty={{ nome: '', dica: '', acrescimo_centavos: 0, disponivel: true }}
        paraEdicao={edicaoDoAcabamento}
        preview={(_f, item) => (
          <span className={styles.finishPreview}>
            {/* A textura é desenhada pelo slug; acabamento novo ainda não tem um e sai liso. */}
            <PlatePreview bare size="sm" palette={coresDoSlug(map, 'dark')} texture={item?.slug} lines={['HTTP/1.1 200 OK']} />
          </span>
        )}
      />
    </>
  );
}

function PalettesTab() {
  const q = usePaletasDoAdmin();
  const cores = useCoresDoAdmin();
  if (!q.data || !cores.data) return <Loading error={q.isError || cores.isError} />;
  // Cor indisponível continua na lista: a paleta pode ser montada antes de o filamento chegar e
  // só aparece na loja quando as quatro estiverem disponíveis (RN-038).
  const opcoes = cores.data.map((c) => ({ slug: c.slug, nome: c.disponivel ? c.nome : `${c.nome} (indisponível)` }));
  return (
    <RegistryEditor
      cadastro={cadastroDePaletas}
      chave={queryKeys.cadastro('paletas')}
      noun="paleta"
      newLabel="Nova paleta"
      items={q.data}
      fields={paletteFields}
      empty={{ nome: '', cor_base: '', cor_texto: '', cor_destaque: '', cor_realce: '', permitida_em_porta: false }}
      paraEdicao={edicaoDaPaleta}
      cores={opcoes}
      preview={(p) => {
        const completa = p.cor_base && p.cor_texto && p.cor_destaque && p.cor_realce;
        return (
          <span className={styles.finishPreview}>
            <PlatePreview
              bare
              size="sm"
              palette={completa ? { name: p.nome || 'nova paleta', base: p.cor_base, text: p.cor_texto, accent: p.cor_destaque, highlight: p.cor_realce } : undefined}
              lines={['Hello, world', 'console.log()']}
            />
          </span>
        );
      }}
    />
  );
}

function MontadorTab() {
  const cores = useCoresDoAdmin();
  const formatos = useFormatosDoAdmin();
  const acabamentos = useAcabamentosDoAdmin();
  const materiais = useMemo(() => materiaisDasCores(cores.data), [cores.data]);
  if (!cores.data || !formatos.data || !acabamentos.data) return <Loading error={cores.isError || formatos.isError || acabamentos.isError} />;
  return <MontadorEditor cores={cores.data} formatos={formatos.data} acabamentos={acabamentos.data} materiais={materiais} />;
}
