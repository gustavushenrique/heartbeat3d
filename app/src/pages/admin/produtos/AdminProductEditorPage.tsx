import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Controller, useFieldArray, useForm, type UseFormReturn } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import {
  atualizarProduto,
  cadastroDeAcabamentos,
  cadastroDeCores,
  cadastroDeProfissoes,
  obterProdutoDoAdmin,
  publicarProduto,
  type EdicaoDoProduto,
  type Paleta,
  type ProdutoDoAdmin,
} from '@/api/endpoints';
import { queryKeys, useCategorias, usePaletas } from '@/api/queries';
import { Badge, Button, Icon, Modal, ProductCard, ProductVisual, Swatches } from '@/components/ds';
import { ARTS } from '@/components/ds/ProductVisual/arts';
import { notify, notifyFromProblem } from '@/components/Toast';
import { AvisoAoSair } from '@/features/admin/produtos/AvisoAoSair';
import { DialogoDeRemocao } from '@/features/admin/produtos/dialogos';
import { linkNaLoja, useDuplicar, useRecarregarCatalogo } from '@/features/admin/produtos/mutacoes';
import { Alert, InternalBox, NaLoja, StateBadges, Switch } from '@/features/admin/produtos/pecas';
import {
  CARACTERES_ACEITOS,
  ITENS_DA_CONFERENCIA,
  SECOES,
  edicaoDoProduto,
  errosDoServidor,
  idDoCampo,
  moverOpcao,
  opcaoVazia,
  opcoesParaTipo,
  pendenciasParaPublicar,
  rotuloDoCampo,
  secaoDoCampo,
  tipoDasOpcoes,
  type Pendencia,
  type Secao,
  type TipoDeOpcao,
} from '@/features/admin/produtos/regras';
import { formatDateShort, formatMoney, plural } from '@/lib/format';
import { applyCustomText } from '@/lib/personalization';
import { coresDaPaleta } from '@/lib/palettes';
import styles from '@/features/admin/produtos/admin.module.css';
import { AdminDivider, AdminHeader, AdminTools } from '@/layouts/AdminHeader';
import { useAlturaDoCabecalho } from '@/layouts/useAlturaDoCabecalho';
import own from './AdminProductEditorPage.module.css';

type Form = UseFormReturn<EdicaoDoProduto>;

/** Slug a partir do título, como o servidor faz na criação (RN-034): sem acento, minúsculas, hífen. */
const slugDoTitulo = (titulo: string) =>
  titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/** Campo numérico que pode faltar: vazio vira nulo, como a API espera (zero e nulo = não informado). */
const nuloOuNumero = (v: unknown) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

export function AdminProductEditorPage() {
  const { id = '' } = useParams();
  const q = useQuery({
    queryKey: queryKeys.produtoDoAdmin(id),
    queryFn: ({ signal }) => obterProdutoDoAdmin(id, signal),
    staleTime: Infinity,
  });
  if (!q.data) {
    return (
      <main className={styles.page}>
        <AdminHeader eyebrow="cadastro" title="Produto" />
        <p className={styles.muted} role={q.isError ? 'alert' : undefined}>
          {q.isError ? (q.error instanceof ApiError && q.error.status === 404 ? 'Este produto não existe mais.' : 'Não foi possível carregar o produto.') : 'Carregando…'}
        </p>
        {q.isError && <Link to="/admin/produtos">Voltar para os produtos</Link>}
      </main>
    );
  }
  return <Editor key={q.data.id} produto={q.data} />;
}

type Resumo = { tipo: 'publicar' | 'salvar'; campos: string[] } | null;

function Editor({ produto: inicial }: { produto: ProdutoDoAdmin }) {
  const [produto, setProduto] = useState(inicial);
  const form = useForm<EdicaoDoProduto>({
    defaultValues: edicaoDoProduto(inicial),
  });
  const { watch, reset, formState, handleSubmit, setValue } = form;
  const valores = watch();
  const pendencias = useMemo(() => pendenciasParaPublicar(valores), [valores]);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [resumo, setResumo] = useState<Resumo>(null);
  const [salvoAs, setSalvoAs] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState<'inativar' | 'excluir' | null>(null);
  const [recolhidas, setRecolhidas] = useState<Set<number>>(new Set());
  const slugManual = useRef(inicial.slug !== slugDoTitulo(inicial.titulo));
  const recarregar = useRecarregarCatalogo();
  const navigate = useNavigate();
  const duplicar = useDuplicar();
  const medirBarra = useAlturaDoCabecalho();

  // O slug acompanha o título enquanto o rascunho nunca foi publicado e ninguém o editou à mão.
  const titulo = valores.titulo;
  useEffect(() => {
    if (!produto.slug_travado && !slugManual.current) setValue('slug', slugDoTitulo(titulo), { shouldDirty: true });
  }, [titulo, produto.slug_travado, setValue]);

  // Descartar volta o formulário ao último estado salvo; o que está no servidor não muda.
  const [descartando, setDescartando] = useState(false);
  const descartar = () => {
    reset(edicaoDoProduto(produto));
    slugManual.current = produto.slug !== slugDoTitulo(produto.titulo);
    setErros({});
    setResumo(null);
    setDescartando(false);
  };

  const depoisDeSalvar = (salvo: ProdutoDoAdmin) => {
    setProduto(salvo);
    reset(edicaoDoProduto(salvo));
    setErros({});
    setResumo(null);
    setSalvoAs(
      new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    );
    recarregar();
  };

  const mostrarErros = (err: unknown, tipo: 'salvar' | 'publicar') => {
    const campos = errosDoServidor(err);
    setErros(campos);
    if (Object.keys(campos).length) {
      setResumo({ tipo, campos: Object.keys(campos) });
      // Opção recolhida com erro abre, para o campo aparecer.
      setRecolhidas((r) => new Set([...r].filter((i) => !Object.keys(campos).some((c) => c.startsWith(`opcoes[${i}]`)))));
    }
    notifyFromProblem(err, {
      title: tipo === 'publicar' ? 'Não deu para publicar.' : 'Não deu para salvar.',
    });
  };

  const salvar = useMutation({
    mutationFn: (v: EdicaoDoProduto) => atualizarProduto(produto.id, v),
  });
  const publicar = useMutation({
    mutationFn: () => publicarProduto(produto.id),
  });
  const ocupado = salvar.isPending || publicar.isPending;

  const onSalvar = handleSubmit((v) =>
    salvar.mutate(v, {
      onSuccess: (salvo) => {
        depoisDeSalvar(salvo);
        notify.ok('Produto salvo', { description: salvo.titulo });
      },
      onError: (err) => mostrarErros(err, 'salvar'),
    }),
  );

  // Publicar salva e depois publica: o que estava na tela entra junto (decisão 7).
  const onPublicar = handleSubmit(async (v) => {
    let salvo: ProdutoDoAdmin;
    try {
      salvo = await salvar.mutateAsync(v);
      depoisDeSalvar(salvo);
    } catch (err) {
      mostrarErros(err, 'salvar');
      return;
    }
    try {
      const publicado = await publicar.mutateAsync();
      depoisDeSalvar(publicado);
      notify.ok('Publicado', {
        description: `${publicado.titulo} está na loja.`,
        actions: [
          {
            label: 'Ver na loja',
            onClick: () => navigate(linkNaLoja(publicado.slug)),
          },
        ],
      });
    } catch (err) {
      mostrarErros(err, 'publicar');
    }
  });

  // Depois de excluir, a navegação é do próprio editor: não pergunta se quer sair.
  const [saindo, setSaindo] = useState(false);
  const sujo = formState.isDirty && !ocupado && !saindo;

  /** Mensagem do campo: o erro do servidor (danger) vem antes da pendência de publicação (warn). */
  const pendenciaDe = (campo: string) => pendencias.find((p) => p.campo === campo);
  const ctx: Contexto = { form, erros, pendenciaDe, produto };

  const irPara = (campo: string) => {
    const m = /^opcoes\[(\d+)\]/.exec(campo);
    if (m) setRecolhidas((r) => new Set([...r].filter((i) => i !== Number(m[1]))));
    requestAnimationFrame(() => {
      const el = document.getElementById(idDoCampo(campo)) ?? document.getElementById(`secao-${rotuloSecao(campo)}`);
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
    });
  };

  const mensagemDoTopo =
    salvar.isPending || publicar.isPending
      ? 'Salvando…'
      : formState.isDirty
        ? 'Alterações não salvas'
        : salvoAs
          ? `Salvo às ${salvoAs}`
          : `Atualizado em ${formatDateShort(produto.atualizado_em)}`;

  return (
    <main className={own.page}>
      {/* A barra é fixa no topo: os avisos aparecem logo abaixo dela, mesmo com a página rolada. */}
      <div ref={medirBarra} className={own.bar}>
        <div className={own.barInner}>
          <div className={own.barTitle}>
            <nav aria-label="Caminho" className={styles.help}>
              <Link to="/admin/produtos">Produtos</Link> / {produto.tipo_rotulo}
            </nav>
            <h1 className={own.h1}>{valores.titulo || produto.titulo}</h1>
            <StateBadges status={produto.status} visivel={produto.visivel} disponibilidade={produto.disponibilidade} previsao={produto.previsao_texto} />
          </div>
          <div className={own.barActions}>
            <span className={styles.help} role="status" aria-live="polite">
              {ocupado && <span className={styles.spin} aria-hidden="true" />} {mensagemDoTopo}
            </span>
            {formState.isDirty && (
              <Button variant="ghost" onClick={() => setDescartando(true)} disabled={ocupado}>
                Descartar alterações
              </Button>
            )}
            {produto.status === 'ATIVO' ? (
              <Button onClick={onSalvar} disabled={ocupado}>
                {salvar.isPending ? 'Salvando…' : 'Salvar alterações'}
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={onSalvar} disabled={ocupado}>
                  {salvar.isPending && !publicar.isPending ? 'Salvando…' : 'Salvar'}
                </Button>
                <Button onClick={onPublicar} disabled={ocupado}>
                  Publicar
                </Button>
              </>
            )}
            <AdminDivider />
            <AdminTools />
          </div>
        </div>
      </div>

      <div className={own.cols}>
        <aside className={own.index} aria-label="Seções do editor">
          <ul className={own.nav}>
            {SECOES.map((s) => {
              const n =
                pendencias.filter((p) => p.secao === s.id).length + Object.keys(erros).filter((c) => rotuloSecao(c) === s.id && !pendencias.some((p) => p.campo === c)).length;
              return (
                <li key={s.id}>
                  <a href={`#secao-${s.id}`} className={own.navLink}>
                    {s.rotulo}
                    {s.id === 'modelo3d' && <span className={styles.help}>só admin</span>}
                    {n > 0 && (
                      <span className={own.navCount}>
                        {n}
                        <span className="visually-hidden"> {n === 1 ? 'pendência' : 'pendências'}</span>
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
          <Conferencia pendencias={pendencias} publicado={produto.status === 'ATIVO'} irPara={irPara} />
        </aside>

        <form className={own.form} onSubmit={onSalvar} noValidate aria-label="Cadastro do produto">
          {resumo && (
            <Alert tone="danger" role="alert">
              <strong>
                {resumo.tipo === 'publicar'
                  ? `Não deu para publicar: ${plural(resumo.campos.length, 'falta 1 campo', `faltam ${resumo.campos.length} campos`).replace(/^\d+ /, '')}.`
                  : `Não deu para salvar: ${plural(resumo.campos.length, 'campo', 'campos')} com problema.`}
              </strong>
              {resumo.tipo === 'publicar' && <p>O rascunho foi salvo e nada se perdeu. Ele continua fora da loja até estes campos serem preenchidos:</p>}
              <ul className={own.resumo}>
                {resumo.campos.map((c) => (
                  <li key={c}>
                    <button type="button" className={styles.linkBtn} onClick={() => irPara(c)}>
                      {rotuloDoCampo(c, valores)}
                    </button>{' '}
                    <span className={styles.help}>· {SECOES.find((s) => s.id === rotuloSecao(c))?.rotulo}</span>
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          <fieldset disabled={ocupado} className={own.fieldset}>
            <legend className="visually-hidden">Cadastro do produto</legend>
            <SecaoDados ctx={ctx} slugManual={slugManual} />
            <SecaoEstado ctx={ctx} />
            <SecaoOpcoes ctx={ctx} recolhidas={recolhidas} setRecolhidas={setRecolhidas} />
            <SecaoMateriais ctx={ctx} />
            <SecaoPaletas ctx={ctx} />
            <SecaoProfissoes ctx={ctx} />
            <SecaoFicha ctx={ctx} />
            <SecaoPersonalizacao ctx={ctx} />
            <SecaoModelo3D ctx={ctx} />
            <Bloco
              id="excluir"
              titulo="Inativar e excluir"
              lead={
                produto.pode_excluir
                  ? 'Nunca foi vendido: dá para excluir de vez, ou só inativar e manter o histórico.'
                  : 'Já foi vendido: os pedidos dependem dele, então ele não sai de vez. Inativado, some da loja e dos kits.'
              }
            >
              {produto.kits.length > 0 && (
                <p className={styles.help}>
                  Está em {plural(produto.kits.length, 'kit', 'kits')}: {produto.kits.map((k) => k.titulo).join(', ')}. Inativado,{' '}
                  {produto.kits.length === 1 ? 'ele sai' : 'eles saem'} da loja até o item ser trocado.
                </p>
              )}
              <div className={own.row}>
                <Button variant="secondary" onClick={() => duplicar.mutate(produto.id)} loading={duplicar.isPending}>
                  Duplicar produto
                </Button>
                {produto.status === 'ATIVO' && (
                  <button type="button" className={styles.dangerBtn} onClick={() => setRemovendo('inativar')}>
                    Inativar…
                  </button>
                )}
                {produto.pode_excluir && (
                  <button type="button" className={styles.dangerBtn} onClick={() => setRemovendo('excluir')}>
                    Excluir…
                  </button>
                )}
              </div>
            </Bloco>
          </fieldset>
        </form>

        <Previa valores={valores} produto={produto} />
      </div>

      {removendo && (
        <DialogoDeRemocao
          produto={{ ...produto, opcoes: produto.opcoes }}
          modo={removendo}
          onClose={() => setRemovendo(null)}
          onExcluido={() => {
            setSaindo(true);
            // A navegação espera o aviso de saída ver que não há mais o que perder.
            setTimeout(() => navigate('/admin/produtos'));
          }}
        />
      )}
      <AvisoAoSair sujo={sujo} doQue="deste produto" />
      {descartando && (
        <Modal open onClose={() => setDescartando(false)} title="Descartar as alterações deste produto?" description="O formulário volta ao que foi salvo por último. O que está na loja e no cadastro não muda.">
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setDescartando(false)} data-autofocus>
              Continuar editando
            </Button>
            <button type="button" className={styles.dangerBtn} onClick={descartar}>
              Descartar alterações
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}

/** A seção de um campo, para o índice contar também os erros que vieram do servidor. */
const rotuloSecao = (campo: string): Secao => secaoDoCampo(campo);

// ---------- Peças do formulário ----------

interface Contexto {
  form: Form;
  erros: Record<string, string>;
  pendenciaDe: (campo: string) => Pendencia | undefined;
  produto: ProdutoDoAdmin;
}

function Bloco({ id, titulo, lead, children, interno }: { id: Secao; titulo: string; lead?: ReactNode; children: ReactNode; interno?: boolean }) {
  return (
    <section id={`secao-${id}`} aria-labelledby={`titulo-${id}`} className={`${styles.panel} ${own.bloco}`} tabIndex={-1}>
      <div>
        <h2 id={`titulo-${id}`} className={styles.h2}>
          {titulo}
          {interno && <span className={styles.internalTag}> · só admin, o cliente não vê</span>}
        </h2>
        {lead && <p className={styles.muted}>{lead}</p>}
      </div>
      {children}
    </section>
  );
}

/** Ajuda, pendência (warn) ou erro do servidor (danger), ligados ao campo por aria-describedby. */
function Mensagem({ ctx, campo, ajuda }: { ctx: Contexto; campo: string; ajuda?: ReactNode }) {
  const id = `${idDoCampo(campo)}-msg`;
  const erro = ctx.erros[campo];
  const pend = ctx.pendenciaDe(campo);
  if (erro)
    return (
      <span id={id} className={styles.err}>
        <Icon name="alert" size={14} />
        {erro}
      </span>
    );
  if (pend)
    return (
      <span id={id} className={styles.pend}>
        <Icon name="clock" size={14} />
        {pend.mensagem}. Falta para publicar.
      </span>
    );
  return ajuda ? (
    <span id={id} className={styles.help}>
      {ajuda}
    </span>
  ) : null;
}

/** Atributos de acessibilidade do campo: id para o link do resumo, inválido e a mensagem. */
function aria(ctx: Contexto, campo: string, temAjuda = false) {
  const invalido = !!ctx.erros[campo];
  const pend = !!ctx.pendenciaDe(campo);
  return {
    id: idDoCampo(campo),
    'aria-invalid': invalido || undefined,
    'aria-describedby': invalido || pend || temAjuda ? `${idDoCampo(campo)}-msg` : undefined,
    className: [styles.input, pend && !invalido ? styles.pending : ''].filter(Boolean).join(' '),
  };
}

function Rotulo({ campo, children, opcional }: { campo: string; children: ReactNode; opcional?: boolean }) {
  return (
    <label htmlFor={idDoCampo(campo)} className={styles.label}>
      {children}
      {opcional && <span className={styles.optional}> (opcional)</span>}
    </label>
  );
}

function CampoTexto({
  ctx,
  campo,
  rotulo,
  ajuda,
  opcional,
  mono,
  textarea,
  maxLength,
}: {
  ctx: Contexto;
  campo: keyof EdicaoDoProduto & string;
  rotulo: string;
  ajuda?: ReactNode;
  opcional?: boolean;
  mono?: boolean;
  textarea?: boolean;
  maxLength?: number;
}) {
  const a = aria(ctx, campo, !!ajuda);
  const reg = ctx.form.register(campo);
  return (
    <div className={styles.field}>
      <Rotulo campo={campo} opcional={opcional}>
        {rotulo}
      </Rotulo>
      {textarea ? <textarea {...reg} {...a} maxLength={maxLength} /> : <input {...reg} {...a} className={`${a.className} ${mono ? styles.mono : ''}`} maxLength={maxLength} />}
      <Mensagem ctx={ctx} campo={campo} ajuda={ajuda} />
    </div>
  );
}

/** Número que pode faltar, com a unidade ao lado (mm, g, min, dias). */
function CampoNumero({ ctx, campo, rotulo, unidade, ajuda }: { ctx: Contexto; campo: string; rotulo: string; unidade?: string; ajuda?: ReactNode }) {
  const a = aria(ctx, campo, !!ajuda);
  const caminho = campo.replace(/\[(\d+)\]/g, '.$1') as Parameters<Form['register']>[0];
  const reg = ctx.form.register(caminho, { setValueAs: nuloOuNumero });
  return (
    <div className={styles.field}>
      <Rotulo campo={campo}>{rotulo}</Rotulo>
      <span className={styles.affix}>
        <input type="number" min={0} inputMode="numeric" {...reg} {...a} className={`${a.className} ${styles.mono}`} />
        {unidade && <span>{unidade}</span>}
      </span>
      <Mensagem ctx={ctx} campo={campo} ajuda={ajuda} />
    </div>
  );
}

/** Dinheiro em reais na tela e em centavos inteiros no formulário e na API. */
function CampoDinheiro({ ctx, campo, rotulo, prefixo = 'R$' }: { ctx: Contexto; campo: string; rotulo: string; prefixo?: string }) {
  const a = aria(ctx, campo);
  const caminho = campo.replace(/\[(\d+)\]/g, '.$1') as Parameters<Form['register']>[0];
  return (
    <div className={styles.field}>
      <Rotulo campo={campo}>{rotulo}</Rotulo>
      <Controller
        control={ctx.form.control}
        name={caminho}
        render={({ field }) => (
          <span className={styles.affix}>
            <span>{prefixo}</span>
            <input
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              {...a}
              className={`${a.className} ${styles.mono}`}
              value={typeof field.value === 'number' && field.value ? field.value / 100 : ''}
              onChange={(e) => field.onChange(e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
              onBlur={field.onBlur}
            />
          </span>
        )}
      />
      <Mensagem ctx={ctx} campo={campo} />
    </div>
  );
}

function Segmentado<T extends string>({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: T; opcoes: { valor: T; rotulo: string }[]; onChange: (v: T) => void }) {
  return (
    <div className={styles.seg} role="radiogroup" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => onChange(o.valor)}>
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}

// ---------- Seções ----------

function SecaoDados({ ctx, slugManual }: { ctx: Contexto; slugManual: React.MutableRefObject<boolean> }) {
  const { form, produto } = ctx;
  const categorias = useCategorias();
  const acabamentos = useQuery({
    queryKey: queryKeys.cadastro('acabamentos'),
    queryFn: ({ signal }) => cadastroDeAcabamentos.listar(signal),
  });
  const tipo = form.watch('tipo');
  const linhas = form.watch('linhas_previa');
  const categoria = form.watch('categoria');
  const subcategoria = form.watch('subcategoria');
  const slugReg = form.register('slug', {
    onChange: () => (slugManual.current = true),
  });
  const slugAria = aria(ctx, 'slug', true);

  return (
    <Bloco id="dados" titulo="Dados" lead="O que o cliente lê no card e na página do produto.">
      <CampoTexto ctx={ctx} campo="titulo" rotulo="Título" maxLength={120} />
      <div className={styles.field}>
        <Rotulo campo="slug">Slug {produto.slug_travado && <Icon name="lock" size={14} />}</Rotulo>
        <span className={styles.affix}>
          <span>/produto/</span>
          <input
            {...slugReg}
            {...slugAria}
            className={`${slugAria.className} ${styles.mono} ${produto.slug_travado ? styles.locked : ''}`}
            readOnly={produto.slug_travado}
            maxLength={80}
          />
        </span>
        <Mensagem
          ctx={ctx}
          campo="slug"
          ajuda={
            produto.slug_travado
              ? 'Travado depois da publicação: o link já pode ter sido compartilhado. Para outro endereço, duplique o produto.'
              : 'Sai do título enquanto o produto nunca foi publicado. Depois da primeira publicação, não muda mais.'
          }
        />
      </div>
      <div className={styles.grid2}>
        <div className={styles.field}>
          <span className={styles.label} id="rotulo-tipo">
            Tipo
          </span>
          <Segmentado
            rotulo="Tipo"
            valor={tipo}
            onChange={(v) => form.setValue('tipo', v, { shouldDirty: true })}
            opcoes={[
              { valor: 'PLACA', rotulo: 'Placa' },
              { valor: 'CHAVEIRO', rotulo: 'Chaveiro' },
              { valor: 'ACESSORIO', rotulo: 'Acessório' },
            ]}
          />
        </div>
        <CampoTexto ctx={ctx} campo="tipo_rotulo" rotulo="Rótulo do tipo" ajuda="Aparece em caixa alta acima do título: PLACA DE PORTA." maxLength={60} />
      </div>
      <div className={styles.grid2}>
        <div className={styles.field}>
          <Rotulo campo="categoria">Categoria</Rotulo>
          <select
            {...aria(ctx, 'categoria')}
            value={subcategoria ? `${categoria}/${subcategoria}` : categoria}
            onChange={(e) => {
              const [raiz, sub] = e.target.value.split('/');
              form.setValue('categoria', raiz ?? '', { shouldDirty: true });
              form.setValue('subcategoria', sub ?? null, { shouldDirty: true });
            }}
          >
            {(categorias.data ?? []).map((c) => [
              <option key={c.slug} value={c.slug}>
                {c.nome}
              </option>,
              ...c.subcategorias.map((s) => (
                <option key={`${c.slug}/${s.slug}`} value={`${c.slug}/${s.slug}`}>
                  {c.nome} › {s.nome}
                </option>
              )),
            ])}
          </select>
          <Mensagem ctx={ctx} campo="categoria" />
        </div>
        <div className={styles.field}>
          <Rotulo campo="acabamento">Acabamento</Rotulo>
          <select
            {...aria(ctx, 'acabamento', true)}
            value={form.watch('acabamento') ?? ''}
            onChange={(e) =>
              form.setValue('acabamento', e.target.value || null, {
                shouldDirty: true,
              })
            }
          >
            <option value="">Sem acabamento (acessório sem face visível)</option>
            {(acabamentos.data ?? []).map((a) => (
              <option key={a.slug} value={a.slug}>
                {a.nome}
                {a.disponivel ? '' : ' (indisponível)'}
              </option>
            ))}
          </select>
          <Mensagem ctx={ctx} campo="acabamento" ajuda="Fixo por produto (RN-036). Acessório sem face visível não tem." />
        </div>
      </div>
      <CampoTexto ctx={ctx} campo="descricao" rotulo="Descrição" textarea ajuda="Obrigatória para publicar. Duas ou três frases bastam." maxLength={2000} />

      <fieldset className={styles.field}>
        <legend className={styles.label}>
          Linhas da prévia <span className={styles.optional}>(o texto da placa)</span>
        </legend>
        {linhas.map((l, i) => {
          const campo = `linhas_previa[${i}]`;
          const a = aria(ctx, campo);
          return (
            <span key={i} className={own.linha}>
              <span className={styles.mono} aria-hidden="true">
                {i + 1}
              </span>
              <input
                {...a}
                className={`${a.className} ${styles.mono}`}
                aria-label={`Linha ${i + 1}`}
                value={l}
                maxLength={40}
                onChange={(e) =>
                  form.setValue(
                    'linhas_previa',
                    linhas.map((x, j) => (j === i ? e.target.value : x)),
                    { shouldDirty: true },
                  )
                }
              />
              <span className={styles.help}>{l.length}/40</span>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={`Tirar a linha ${i + 1}`}
                onClick={() =>
                  form.setValue(
                    'linhas_previa',
                    linhas.filter((_, j) => j !== i),
                    { shouldDirty: true },
                  )
                }
              >
                <Icon name="x" size={16} />
              </button>
            </span>
          );
        })}
        {linhas.length < 8 && (
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() =>
              form.setValue('linhas_previa', [...linhas, ''], {
                shouldDirty: true,
              })
            }
          >
            Adicionar linha
          </button>
        )}
        {form.watch('personalizacao.ativa') && (
          <span className={styles.help}>
            A linha do cliente vem da personalização: <code>{applyCustomText(linhas, form.watch('personalizacao'), form.watch('personalizacao.exemplo') ?? '').join(' / ')}</code>{' '}
            no exemplo.
          </span>
        )}
      </fieldset>

      <div className={styles.grid3}>
        <div className={styles.field}>
          <Rotulo campo="selo">Selo</Rotulo>
          <select
            {...aria(ctx, 'selo')}
            value={form.watch('selo') ?? ''}
            onChange={(e) =>
              form.setValue('selo', e.target.value || null, {
                shouldDirty: true,
              })
            }
          >
            <option value="">Nenhum</option>
            <option value="Mais vendido">Mais vendido</option>
            <option value="Novo">Novo</option>
            <option value="Personalizável">Personalizável</option>
          </select>
        </div>
        <CampoNumero ctx={ctx} campo="dias_producao" rotulo="Dias de produção" unidade="dias" />
        <CampoNumero ctx={ctx} campo="ordem" rotulo="Ordem no catálogo" />
      </div>
      {tipo === 'ACESSORIO' && (
        <div className={styles.field}>
          <Rotulo campo="ilustracao" opcional>
            Ilustração (só acessório sem foto)
          </Rotulo>
          <select
            {...aria(ctx, 'ilustracao', true)}
            value={form.watch('ilustracao') ?? ''}
            onChange={(e) =>
              form.setValue('ilustracao', e.target.value || null, {
                shouldDirty: true,
              })
            }
          >
            <option value="">Nenhuma</option>
            {Object.keys(ARTS).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <Mensagem ctx={ctx} campo="ilustracao" ajuda="Placa e chaveiro sem foto usam a prévia gerada." />
        </div>
      )}
    </Bloco>
  );
}

function SecaoEstado({ ctx }: { ctx: Contexto }) {
  const { form, produto } = ctx;
  const visivel = form.watch('visivel');
  const disponibilidade = form.watch('disponibilidade');
  return (
    <Bloco id="estado" titulo="Estado e visibilidade" lead="Três chaves independentes. A frase embaixo diz o que o cliente vê com a combinação atual.">
      <div className={styles.grid3}>
        <div className={styles.field}>
          <span className={styles.label}>Status</span>
          <span>
            <Badge tone={produto.status === 'ATIVO' ? 'marinho' : 'neutral'} icon={produto.status === 'ATIVO' ? 'dot' : undefined}>
              {{ RASCUNHO: 'Rascunho', ATIVO: 'Ativo', INATIVO: 'Inativo' }[produto.status]}
            </Badge>
          </span>
          <span className={styles.help}>Muda pelos botões Publicar e Inativar, no topo e no fim da página.</span>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>Nas listas</span>
          <Switch checked={visivel} onChange={(v) => form.setValue('visivel', v, { shouldDirty: true })} label="Visível" id={idDoCampo('visivel')} />
          <span className={styles.help}>Desligado, o produto só abre pelo link direto (RN-031).</span>
        </div>
        <div className={styles.field}>
          <span className={styles.label}>Disponibilidade</span>
          <Segmentado
            rotulo="Disponibilidade"
            valor={disponibilidade}
            onChange={(v) => form.setValue('disponibilidade', v, { shouldDirty: true })}
            opcoes={[
              { valor: 'DISPONIVEL', rotulo: 'Disponível' },
              { valor: 'EM_BREVE', rotulo: 'Em breve' },
            ]}
          />
        </div>
      </div>
      {disponibilidade === 'EM_BREVE' && (
        <div className={styles.field}>
          <Rotulo campo="previsao_texto">Previsão</Rotulo>
          <input
            {...aria(ctx, 'previsao_texto', true)}
            value={form.watch('previsao_texto') ?? ''}
            maxLength={40}
            placeholder="dezembro"
            onChange={(e) =>
              form.setValue('previsao_texto', e.target.value || null, {
                shouldDirty: true,
              })
            }
          />
          <Mensagem ctx={ctx} campo="previsao_texto" ajuda="Aparece na loja; em breve não vende e aceita “me avise quando sair” (RN-032)." />
        </div>
      )}
      <p className={styles.help}>
        <strong>Na loja: </strong>
        <NaLoja status={produto.status} visivel={visivel} disponibilidade={disponibilidade} />
      </p>
    </Bloco>
  );
}

function SecaoOpcoes({ ctx, recolhidas, setRecolhidas }: { ctx: Contexto; recolhidas: Set<number>; setRecolhidas: (fn: (r: Set<number>) => Set<number>) => void }) {
  const { form } = ctx;
  const { fields, move, append, remove, replace } = useFieldArray({
    control: form.control,
    name: 'opcoes',
    keyName: 'chave',
  });
  const opcoes = form.watch('opcoes');
  const tipo = tipoDasOpcoes(opcoes);
  const [trocandoPara, setTrocandoPara] = useState<TipoDeOpcao | null>(null);
  const grupo = useId();

  const trocar = (novo: TipoDeOpcao) => {
    if (novo === tipo) return;
    // Opção já preenchida pede confirmação: ela fica inativa, não some (RN-035).
    if (opcoes.some((o) => o.ativa && (o.nome || o.preco_centavos))) setTrocandoPara(novo);
    else replace(opcoesParaTipo(form.getValues('opcoes'), novo));
  };
  const recomendar = (i: number) => opcoes.forEach((_, j) => form.setValue(`opcoes.${j}.recomendada`, j === i, { shouldDirty: true }));

  return (
    <Bloco id="opcoes" titulo="Opções e preços" lead="Cada opção tem o próprio preço final, não um acréscimo. Uma só pode ser a recomendada.">
      <div className={styles.field}>
        <span className={styles.label}>Tipo de opção</span>
        <Segmentado
          rotulo="Tipo de opção"
          valor={tipo}
          onChange={trocar}
          opcoes={[
            { valor: 'TAMANHO', rotulo: 'Tamanho' },
            { valor: 'NIVEL', rotulo: 'Nível' },
          ]}
        />
        <Mensagem ctx={ctx} campo="opcoes" ajuda={tipo === 'NIVEL' ? 'Essencial, Padrão e Premium, nesta ordem (RN-035).' : undefined} />
      </div>
      <div role="radiogroup" aria-label="Opção recomendada" className={own.opcoes}>
        {fields.map((f, i) => {
          const o = opcoes[i];
          if (!o) return null;
          if (!o.ativa && o.tipo !== tipo) return null; // As arquivadas da troca de tipo ficam fora da tela, mas vão no PUT.
          const aberto = !recolhidas.has(i);
          const c = (campo: string) => `opcoes[${i}].${campo}`;
          const faltaEmbalagem = ['peso_embalado_g', 'embalagem_largura_mm', 'embalagem_altura_mm', 'embalagem_profundidade_mm'].some((x) => ctx.pendenciaDe(c(x)));
          return (
            <article key={f.chave} className={`${own.opcao} ${o.recomendada ? own.opcaoReco : ''}`} aria-label={`Opção ${i + 1}: ${o.nome || 'sem nome'}`}>
              <div className={own.opcaoHead}>
                <span className={styles.mono}>{i + 1}</span>
                <button
                  type="button"
                  className={own.opcaoToggle}
                  aria-expanded={aberto}
                  onClick={() => setRecolhidas((r) => (aberto ? new Set([...r, i]) : new Set([...r].filter((x) => x !== i))))}
                >
                  <strong>{o.nome || 'Sem nome'}</strong> <span className={styles.mono}>{o.preco_centavos ? formatMoney(o.preco_centavos) : 'sem preço'}</span>
                  {!o.ativa && <span className={styles.help}> · inativa: some da página, continua nos pedidos antigos</span>}
                </button>
                <label className={styles.check}>
                  <input type="radio" name={`${grupo}-reco`} checked={o.recomendada} onChange={() => recomendar(i)} />
                  Recomendada
                </label>
                <Switch checked={o.ativa} onChange={(v) => form.setValue(`opcoes.${i}.ativa`, v, { shouldDirty: true })} label="Ativa" />
                {tipo === 'TAMANHO' && (
                  <>
                    <button type="button" className={styles.iconBtn} aria-label={`Subir ${o.nome || `opção ${i + 1}`}`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Descer ${o.nome || `opção ${i + 1}`}`}
                      disabled={i === fields.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      ↓
                    </button>
                    {!o.id && (
                      <button type="button" className={styles.iconBtn} aria-label={`Tirar ${o.nome || `opção ${i + 1}`}`} onClick={() => remove(i)}>
                        <Icon name="x" size={16} />
                      </button>
                    )}
                  </>
                )}
              </div>
              {aberto && (
                <div className={own.opcaoBody}>
                  <div className={styles.grid2}>
                    <div className={styles.field}>
                      <Rotulo campo={c('nome')}>Nome</Rotulo>
                      <input {...form.register(`opcoes.${i}.nome`)} {...aria(ctx, c('nome'))} readOnly={o.tipo === 'NIVEL'} maxLength={60} />
                      <Mensagem ctx={ctx} campo={c('nome')} />
                    </div>
                    <div className={styles.field}>
                      <Rotulo campo={c('medida_texto')} opcional>
                        Medida exibida
                      </Rotulo>
                      <input
                        {...form.register(`opcoes.${i}.medida_texto`, {
                          setValueAs: (v) => v || null,
                        })}
                        {...aria(ctx, c('medida_texto'))}
                        maxLength={60}
                        placeholder="24 × 12 cm"
                      />
                    </div>
                    <CampoDinheiro ctx={ctx} campo={c('preco_centavos')} rotulo="Preço" />
                    <CampoNumero
                      ctx={ctx}
                      campo={c('max_caracteres')}
                      rotulo="Limite de caracteres"
                      ajuda="Do texto do cliente nesta opção, quando ele difere do geral da personalização."
                    />
                  </div>
                  <div className={styles.field}>
                    <Rotulo campo={c('descricao')} opcional>
                      Descrição
                    </Rotulo>
                    <input
                      {...form.register(`opcoes.${i}.descricao`, {
                        setValueAs: (v) => v || null,
                      })}
                      {...aria(ctx, c('descricao'))}
                      maxLength={300}
                    />
                  </div>
                  <fieldset className={own.grupo}>
                    <legend className={styles.h3}>Peça impressa</legend>
                    <div className={styles.grid4}>
                      <CampoNumero ctx={ctx} campo={c('largura_mm')} rotulo="Largura" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('altura_mm')} rotulo="Altura" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('profundidade_mm')} rotulo="Espessura" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('peso_g')} rotulo="Peso" unidade="g" />
                    </div>
                  </fieldset>
                  <fieldset className={own.grupo}>
                    <legend className={styles.h3}>Embalagem · usada no frete</legend>
                    <div className={styles.grid4}>
                      <CampoNumero ctx={ctx} campo={c('embalagem_largura_mm')} rotulo="Largura" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('embalagem_altura_mm')} rotulo="Altura" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('embalagem_profundidade_mm')} rotulo="Profundidade" unidade="mm" />
                      <CampoNumero ctx={ctx} campo={c('peso_embalado_g')} rotulo="Peso" unidade="g" />
                    </div>
                    {faltaEmbalagem && o.ativa && <span className={styles.pend}>Medidas e peso da embalagem faltam para publicar. Sem eles não dá para calcular o frete.</span>}
                  </fieldset>
                  <InternalBox titulo="produção">
                    <div className={styles.grid2}>
                      <CampoNumero ctx={ctx} campo={c('filamento_g')} rotulo="Filamento" unidade="g" />
                      <CampoNumero ctx={ctx} campo={c('impressao_min')} rotulo="Tempo de impressão" unidade="min" />
                    </div>
                  </InternalBox>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {tipo === 'TAMANHO' && (
        <Button
          variant="secondary"
          onClick={() =>
            append(
              opcaoVazia('TAMANHO', {
                recomendada: !opcoes.some((o) => o.recomendada),
              }),
            )
          }
        >
          <Icon name="plus" size={16} /> Adicionar tamanho
        </Button>
      )}
      {trocandoPara && (
        <Modal
          open
          onClose={() => setTrocandoPara(null)}
          title={trocandoPara === 'NIVEL' ? 'Trocar tamanhos por níveis?' : 'Trocar níveis por tamanhos?'}
          description="As opções atuais não somem: ficam inativas, fora da página, e continuam nos pedidos antigos e nos kits. Dá para voltar depois."
        >
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setTrocandoPara(null)} data-autofocus>
              Cancelar
            </Button>
            <Button
              onClick={() => {
                replace(opcoesParaTipo(form.getValues('opcoes'), trocandoPara));
                setTrocandoPara(null);
              }}
            >
              Trocar para {trocandoPara === 'NIVEL' ? 'nível' : 'tamanho'}
            </Button>
          </div>
        </Modal>
      )}
    </Bloco>
  );
}

/** Os materiais que existem, tirados das cores: a API não tem rota de materiais (são PLA e PETG). */
function useMateriais() {
  const cores = useQuery({
    queryKey: queryKeys.cadastro('cores'),
    queryFn: ({ signal }) => cadastroDeCores.listar(signal),
  });
  return useMemo(() => [...new Set((cores.data ?? []).flatMap((c) => c.materiais))].sort(), [cores.data]);
}

function SecaoMateriais({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const existentes = useMateriais();
  const materiais = form.watch('materiais');
  const set = (lista: EdicaoDoProduto['materiais']) => form.setValue('materiais', lista, { shouldDirty: true });
  const grupo = useId();
  const todos = [...new Set([...existentes, ...materiais.map((m) => m.material)])];

  return (
    <Bloco id="materiais" titulo="Materiais" lead="PLA, PETG ou os dois. O acréscimo soma ao preço da opção. Um só é o padrão (RN-037).">
      <Mensagem ctx={ctx} campo="materiais" />
      <div className={styles.tableWrap}>
        <table className={`${styles.table} ${own.tabelaCurta}`}>
          <thead>
            <tr>
              <th scope="col">Oferecer</th>
              <th scope="col">Rótulo</th>
              <th scope="col">Acréscimo</th>
              <th scope="col">Dica</th>
              <th scope="col">Padrão</th>
            </tr>
          </thead>
          <tbody>
            {todos.map((slug) => {
              const i = materiais.findIndex((m) => m.material === slug);
              const m = materiais[i];
              const nome = slug.toUpperCase();
              return (
                <tr key={slug}>
                  <td>
                    <label className={styles.check}>
                      <input
                        type="checkbox"
                        checked={!!m}
                        onChange={(e) =>
                          set(
                            e.target.checked
                              ? [
                                  ...materiais,
                                  {
                                    material: slug,
                                    rotulo: nome,
                                    dica: '',
                                    acrescimo_centavos: 0,
                                    padrao: materiais.length === 0,
                                  },
                                ]
                              : materiais.filter((x) => x.material !== slug).map((x, j, l) => (l.some((y) => y.padrao) ? x : { ...x, padrao: j === 0 })),
                          )
                        }
                      />
                      {nome}
                    </label>
                  </td>
                  {m ? (
                    <>
                      <td>
                        <input {...form.register(`materiais.${i}.rotulo`)} {...aria(ctx, `materiais[${i}].rotulo`)} aria-label={`Rótulo de ${nome}`} maxLength={60} />
                        <Mensagem ctx={ctx} campo={`materiais[${i}].rotulo`} />
                      </td>
                      <td>
                        <Controller
                          control={form.control}
                          name={`materiais.${i}.acrescimo_centavos`}
                          render={({ field }) => (
                            <span className={styles.affix}>
                              <span>+ R$</span>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                className={`${styles.input} ${styles.mono}`}
                                aria-label={`Acréscimo de ${nome}`}
                                value={field.value ? field.value / 100 : ''}
                                onChange={(e) => field.onChange(e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
                              />
                            </span>
                          )}
                        />
                      </td>
                      <td>
                        <input {...form.register(`materiais.${i}.dica`)} {...aria(ctx, `materiais[${i}].dica`)} aria-label={`Dica de ${nome}`} maxLength={200} />
                        <Mensagem ctx={ctx} campo={`materiais[${i}].dica`} />
                      </td>
                      <td>
                        <label className={styles.check}>
                          <input
                            type="radio"
                            name={`${grupo}-padrao`}
                            checked={m.padrao}
                            onChange={() =>
                              set(
                                materiais.map((x) => ({
                                  ...x,
                                  padrao: x.material === slug,
                                })),
                              )
                            }
                          />
                          <span className="visually-hidden">{nome} é o </span>
                          Padrão
                        </label>
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className={styles.help}>
                      Não oferecido
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Bloco>
  );
}

function SecaoPaletas({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const todas = usePaletas();
  const paletas = form.watch('paletas');
  const padrao = form.watch('paleta_padrao');
  const ehPorta = form.watch('subcategoria') === 'porta';
  const materiais = form.watch('materiais').map((m) => m.material);
  const set = (lista: string[], novaPadrao = padrao) => {
    form.setValue('paletas', lista, { shouldDirty: true });
    form.setValue('paleta_padrao', lista.includes(novaPadrao ?? '') ? novaPadrao : (lista[0] ?? null), { shouldDirty: true });
  };
  const grupo = useId();
  // As marcadas primeiro, na ordem da página; depois as outras do cadastro.
  const porSlug = new Map((todas.data ?? []).map((p) => [p.slug, p]));
  const ordem: Paleta[] = [...paletas.map((s) => porSlug.get(s)).filter((p): p is Paleta => !!p), ...(todas.data ?? []).filter((p) => !paletas.includes(p.slug))];

  return (
    <Bloco id="paletas" titulo="Paletas" lead="Marque as oferecidas e use as setas para definir a ordem na página. A primeira não precisa ser a padrão.">
      <Mensagem ctx={ctx} campo="paletas" />
      <Mensagem ctx={ctx} campo="paleta_padrao" />
      <ul className={own.paletas}>
        {ordem.map((p) => {
          const marcada = paletas.includes(p.slug);
          const i = paletas.indexOf(p.slug);
          const proibida = ehPorta && !p.permitida_em_porta;
          const so = materiais.filter((m) => p.disponivel_em.includes(m));
          const parcial = marcada && materiais.length > 0 && so.length < materiais.length;
          return (
            <li key={p.slug} className={`${own.paleta} ${proibida ? own.paletaOff : ''}`}>
              <label className={`${styles.check} ${proibida ? styles.checkDisabled : ''}`}>
                <input
                  type="checkbox"
                  checked={marcada}
                  disabled={proibida && !marcada}
                  onChange={(e) => set(e.target.checked ? [...paletas, p.slug] : paletas.filter((s) => s !== p.slug))}
                  aria-describedby={proibida ? `${grupo}-${p.slug}` : undefined}
                />
                <Swatches palette={coresDaPaleta(p)} />
                {p.nome}
              </label>
              {parcial && <Badge tone="warn">{so.length ? `Só em ${so.map((m) => m.toUpperCase()).join(' e ')}` : 'Sem material disponível'}</Badge>}
              {proibida && (
                <span id={`${grupo}-${p.slug}`} className={styles.help}>
                  Não vale em placa de porta (RN-038).
                </span>
              )}
              {marcada && (
                <span className={own.paletaAcoes}>
                  <label className={styles.check}>
                    <input type="radio" name={`${grupo}-padrao`} checked={padrao === p.slug} onChange={() => set(paletas, p.slug)} />
                    Padrão
                  </label>
                  <button type="button" className={styles.iconBtn} aria-label={`Subir ${p.nome}`} disabled={i === 0} onClick={() => set(moverOpcao(paletas, i, i - 1))}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={`Descer ${p.nome}`}
                    disabled={i === paletas.length - 1}
                    onClick={() => set(moverOpcao(paletas, i, i + 1))}
                  >
                    ↓
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {/* TODO(decisão): a referência tem a chave "O cliente escolhe a cor"; sem ela no cadastro (PN-026), toda publicação exige paleta. */}
    </Bloco>
  );
}

function SecaoProfissoes({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const q = useQuery({
    queryKey: queryKeys.profissoesDoAdmin,
    queryFn: ({ signal }) => cadastroDeProfissoes.listar(signal),
  });
  const marcadas = form.watch('profissoes');
  return (
    <Bloco id="profissoes" titulo="Profissões" lead="O produto aparece na página de cada profissão marcada. Este é o único lugar onde se faz essa ligação (RN-053).">
      <div className={own.checks}>
        {(q.data ?? []).map((p) => (
          <label key={p.slug} className={styles.check}>
            <input
              type="checkbox"
              checked={marcadas.includes(p.slug)}
              onChange={(e) => form.setValue('profissoes', e.target.checked ? [...marcadas, p.slug] : marcadas.filter((s) => s !== p.slug), { shouldDirty: true })}
            />
            {p.nome}
            {!p.ativa && <span className={styles.help}> (inativa)</span>}
          </label>
        ))}
      </div>
      <Link to="/admin/profissoes" className={styles.help}>
        Cadastrar profissão
      </Link>
    </Bloco>
  );
}

function SecaoFicha({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const { fields, append, remove, move } = useFieldArray({
    control: form.control,
    name: 'especificacoes',
    keyName: 'chave',
  });
  return (
    <Bloco id="ficha" titulo="Ficha técnica" lead="Pares de rótulo e valor, na ordem em que aparecem na página.">
      {fields.map((f, i) => (
        <div key={f.chave} className={own.ficha}>
          <input
            {...form.register(`especificacoes.${i}.rotulo`)}
            {...aria(ctx, `especificacoes[${i}].rotulo`)}
            aria-label={`Rótulo da linha ${i + 1}`}
            placeholder="Fixação"
            maxLength={40}
          />
          <input
            {...form.register(`especificacoes.${i}.valor`)}
            {...aria(ctx, `especificacoes[${i}].valor`)}
            aria-label={`Valor da linha ${i + 1}`}
            placeholder="fita dupla face"
            maxLength={300}
          />
          <button type="button" className={styles.iconBtn} aria-label={`Subir a linha ${i + 1}`} disabled={i === 0} onClick={() => move(i, i - 1)}>
            ↑
          </button>
          <button type="button" className={styles.iconBtn} aria-label={`Descer a linha ${i + 1}`} disabled={i === fields.length - 1} onClick={() => move(i, i + 1)}>
            ↓
          </button>
          <button type="button" className={styles.iconBtn} aria-label={`Tirar a linha ${i + 1}`} onClick={() => remove(i)}>
            <Icon name="x" size={16} />
          </button>
        </div>
      ))}
      {fields.length < 20 && (
        <button type="button" className={styles.linkBtn} onClick={() => append({ rotulo: '', valor: '' })}>
          Adicionar linha
        </button>
      )}
    </Bloco>
  );
}

function SecaoPersonalizacao({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const p = form.watch('personalizacao');
  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]) =>
    form.setValue(`personalizacao.${k}` as 'personalizacao.ativa', v as never, {
      shouldDirty: true,
    });
  const preset = CARACTERES_ACEITOS.find((c) => c.padrao === (p.padrao ?? null));
  return (
    <Bloco id="personalizacao" titulo="Personalização" lead="Um campo de texto que o cliente preenche. O molde decide onde o texto entra na placa.">
      <Switch checked={p.ativa} onChange={(v) => set('ativa', v)} label="Ligada" id={idDoCampo('personalizacao.ativa')} />
      {p.ativa && (
        <>
          <div className={styles.grid2}>
            <div className={styles.field}>
              <Rotulo campo="personalizacao.rotulo">Rótulo do campo</Rotulo>
              <input
                {...aria(ctx, 'personalizacao.rotulo')}
                value={p.rotulo ?? ''}
                maxLength={60}
                onChange={(e) => set('rotulo', e.target.value || null)}
                placeholder="Última linha (opcional)"
              />
              <Mensagem ctx={ctx} campo="personalizacao.rotulo" />
            </div>
            <div className={styles.field}>
              <Rotulo campo="personalizacao.exemplo">Exemplo</Rotulo>
              <input {...aria(ctx, 'personalizacao.exemplo')} value={p.exemplo ?? ''} maxLength={60} onChange={(e) => set('exemplo', e.target.value || null)} placeholder="ana" />
            </div>
            <div className={styles.field}>
              <Rotulo campo="personalizacao.modelo" opcional>
                Molde do texto
              </Rotulo>
              <input
                {...aria(ctx, 'personalizacao.modelo', true)}
                className={`${styles.input} ${styles.mono}`}
                value={p.modelo ?? ''}
                maxLength={80}
                onChange={(e) => set('modelo', e.target.value || null)}
                placeholder="{texto}@quarto:~$"
              />
              <Mensagem
                ctx={ctx}
                campo="personalizacao.modelo"
                ajuda={
                  <>
                    <code>{'{texto}'}</code> é trocado pelo que o cliente digitar.
                  </>
                }
              />
            </div>
            <div className={styles.field}>
              <Rotulo campo="personalizacao.padrao">Caracteres aceitos</Rotulo>
              <select
                {...aria(ctx, 'personalizacao.padrao')}
                value={preset?.rotulo ?? 'outro'}
                onChange={(e) => set('padrao', CARACTERES_ACEITOS.find((c) => c.rotulo === e.target.value)?.padrao ?? null)}
              >
                {CARACTERES_ACEITOS.map((c) => (
                  <option key={c.rotulo} value={c.rotulo}>
                    {c.rotulo}
                  </option>
                ))}
                {!preset && <option value="outro">Regra própria: {p.padrao}</option>}
              </select>
              <Mensagem ctx={ctx} campo="personalizacao.padrao" />
            </div>
            <div className={styles.field}>
              <Rotulo campo="personalizacao.max_caracteres">Limite de caracteres</Rotulo>
              <input
                type="number"
                min={1}
                max={60}
                {...aria(ctx, 'personalizacao.max_caracteres', true)}
                className={`${styles.input} ${styles.mono}`}
                value={p.max_caracteres ?? ''}
                onChange={(e) => set('max_caracteres', nuloOuNumero(e.target.value))}
              />
              <Mensagem ctx={ctx} campo="personalizacao.max_caracteres" ajuda="Do texto inteiro do cliente. Uma opção pode ter o próprio limite." />
            </div>
          </div>
          <label className={styles.check}>
            <input type="checkbox" checked={p.obrigatoria} onChange={(e) => set('obrigatoria', e.target.checked)} />
            Obrigatória: sem o texto, não vai para o carrinho
          </label>
        </>
      )}
    </Bloco>
  );
}

function SecaoModelo3D({ ctx }: { ctx: Contexto }) {
  const { form } = ctx;
  const m = form.watch('modelo_3d');
  const set = (k: keyof typeof m, v: string | null) => form.setValue(`modelo_3d.${k}`, v as never, { shouldDirty: true });
  return (
    <Bloco id="modelo3d" titulo="Modelo 3D" lead="De onde vem o arquivo que vai para a impressora." interno>
      <InternalBox>
        <div className={styles.grid2}>
          <div className={styles.field}>
            <Rotulo campo="modelo_3d.origem">Origem</Rotulo>
            <select {...aria(ctx, 'modelo_3d.origem')} value={m.origem ?? ''} onChange={(e) => set('origem', e.target.value || null)}>
              <option value="">Não informada</option>
              <option value="PROPRIO">Próprio</option>
              <option value="CRIAR">A criar</option>
              <option value="MAKERWORLD">MakerWorld</option>
              <option value="MAKERWORLD_REMIX">Remix de MakerWorld</option>
            </select>
          </div>
          <div className={styles.field}>
            <Rotulo campo="modelo_3d.url" opcional>
              Link do modelo original
            </Rotulo>
            <input {...aria(ctx, 'modelo_3d.url')} type="url" value={m.url ?? ''} onChange={(e) => set('url', e.target.value || null)} placeholder="https://" />
            <Mensagem ctx={ctx} campo="modelo_3d.url" />
          </div>
        </div>
        <div className={styles.field}>
          <Rotulo campo="modelo_3d.licenca" opcional>
            Licença conferida
          </Rotulo>
          <input {...aria(ctx, 'modelo_3d.licenca', true)} value={m.licenca ?? ''} maxLength={200} onChange={(e) => set('licenca', e.target.value || null)} />
          <Mensagem ctx={ctx} campo="modelo_3d.licenca" ajuda="Confira se permite vender impressões e remix antes de publicar." />
        </div>
      </InternalBox>
    </Bloco>
  );
}

// ---------- Laterais ----------

/** "Para publicar · 5/8": a mesma lista que o servidor confere, cada item leva ao campo (decisão 8). */
function Conferencia({ pendencias, publicado, irPara }: { pendencias: Pendencia[]; publicado: boolean; irPara: (campo: string) => void }) {
  const itens = ITENS_DA_CONFERENCIA.map((item) => ({
    ...item,
    falta: pendencias.find((p) => item.cobre(p.campo)),
  }));
  const prontos = itens.filter((i) => !i.falta).length;
  return (
    <section className={own.conferencia} aria-labelledby="conferencia">
      <h2 id="conferencia" className={styles.h3}>
        {publicado ? 'Na loja' : 'Para publicar'} · {prontos}/{itens.length}
      </h2>
      <p className={styles.help}>prontos. A mesma lista que o servidor confere.</p>
      <ul className={own.checklist}>
        {itens.map((i) => (
          <li key={i.rotulo} className={i.falta ? own.falta : own.ok}>
            <Icon name={i.falta ? 'clock' : 'check'} size={14} />
            {i.falta ? (
              <button type="button" className={styles.linkBtn} onClick={() => irPara(i.falta!.campo)}>
                {i.rotulo}
                <span className="visually-hidden">: falta</span>
              </button>
            ) : (
              <span>
                {i.rotulo}
                <span className="visually-hidden">: pronto</span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Prévia ao lado, fixa e ao vivo: lê o formulário, não o que está salvo (decisão 12). */
function Previa({ valores, produto }: { valores: EdicaoDoProduto; produto: ProdutoDoAdmin }) {
  const todas = usePaletas();
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const porSlug = new Map((todas.data ?? []).map((p) => [p.slug, p]));
  const oferecidas = valores.paletas.map((s) => porSlug.get(s)).filter((p): p is Paleta => !!p);
  const paleta = porSlug.get(escolhida && valores.paletas.includes(escolhida) ? escolhida : (valores.paleta_padrao ?? '')) ?? oferecidas[0];
  const cores = paleta ? coresDaPaleta(paleta) : undefined;
  const linhas = applyCustomText(valores.linhas_previa, { ...valores.personalizacao }, valores.personalizacao.exemplo ?? '');
  const ativas = valores.opcoes.filter((o) => o.ativa && o.preco_centavos > 0);
  const menorAcrescimo = valores.materiais.length ? Math.min(...valores.materiais.map((m) => m.acrescimo_centavos)) : 0;
  const preco = ativas.length && valores.materiais.length ? Math.min(...ativas.map((o) => o.preco_centavos)) + menorAcrescimo : 0;
  const reco = valores.opcoes.find((o) => o.recomendada && o.ativa) ?? ativas[0];

  return (
    <aside className={own.previa} aria-label="Prévia ao vivo">
      <h2 className={styles.h3}>Prévia ao vivo</h2>
      <ProductVisual kind={valores.tipo} art={valores.ilustracao ?? undefined} palette={cores} lines={linhas} texture={valores.acabamento ?? undefined} size="md" />
      {reco?.medida_texto && <p className={styles.help}>{reco.medida_texto}</p>}
      {oferecidas.length > 0 && (
        <div className={own.escolhaPaleta} role="radiogroup" aria-label="Paleta da prévia">
          {oferecidas.map((p) => (
            <button key={p.slug} type="button" role="radio" aria-checked={paleta?.slug === p.slug} className={own.paletaBtn} onClick={() => setEscolhida(p.slug)}>
              <Swatches palette={coresDaPaleta(p)} />
              <span className="visually-hidden">{p.nome}</span>
            </button>
          ))}
        </div>
      )}
      <h3 className={styles.eyebrow}>No catálogo</h3>
      <ProductCard
        title={valores.titulo || 'Sem título'}
        category={valores.tipo_rotulo}
        price={preco ? formatMoney(preco) : '[PREÇO]'}
        palette={cores}
        lines={linhas}
        palettes={oferecidas}
        badge={valores.selo ?? undefined}
        kind={valores.tipo}
        art={valores.ilustracao ?? undefined}
        comingSoon={valores.disponibilidade === 'EM_BREVE' ? (valores.previsao_texto ?? true) : undefined}
        to={produto.status === 'ATIVO' ? linkNaLoja(produto.slug) : '#'}
      />
      {produto.status === 'ATIVO' ? (
        <Link to={linkNaLoja(produto.slug)} target="_blank" rel="noopener" className={styles.help}>
          Abrir página na loja
        </Link>
      ) : (
        <p className={styles.help}>A página na loja abre depois de publicar.</p>
      )}
    </aside>
  );
}
