import { useEffect, useId, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { criarProduto, listarProdutosDoAdmin, obterProdutoDoAdmin, type FiltroDoAdmin, type NovoProduto, type ProdutoNaLista, type StatusDoCadastro } from '@/api/endpoints';
import { queryKeys, useCategorias } from '@/api/queries';
import { Button, ChipButton, ChipGroup, Icon, Modal, ProductVisual } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { DialogoDeRemocao, DialogoEmBreve } from '@/features/admin/produtos/dialogos';
import { linkNaLoja, useDuplicar, useRecarregarCatalogo, useVitrine } from '@/features/admin/produtos/mutacoes';
import { NaLoja, StateBadges } from '@/features/admin/produtos/pecas';
import { errosDoServidor } from '@/features/admin/produtos/regras';
import { formatDateShort, formatMoney, plural } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminProductsPage.module.css';
import { AdminHeader } from '@/layouts/AdminHeader';

const STATUS: { valor?: StatusDoCadastro; rotulo: string }[] = [
  { rotulo: 'Todos' },
  { valor: 'RASCUNHO', rotulo: 'Rascunho' },
  { valor: 'ATIVO', rotulo: 'Ativo' },
  { valor: 'INATIVO', rotulo: 'Inativo' },
];
const TIPOS = [
  { valor: 'PLACA', rotulo: 'Placa' },
  { valor: 'CHAVEIRO', rotulo: 'Chaveiro' },
  { valor: 'ACESSORIO', rotulo: 'Acessório' },
] as const;
const CHAVES = ['status', 'tipo', 'categoria', 'visivel', 'disponibilidade', 'busca'] as const;

/** Os filtros vivem na query string: o link pode ser compartilhado e o voltar do navegador funciona. */
function useFiltro(): [FiltroDoAdmin, (mudanca: Partial<Record<(typeof CHAVES)[number], string | undefined>>) => void] {
  const [params, setParams] = useSearchParams();
  const filtro = Object.fromEntries(CHAVES.map((k) => [k, params.get(k) ?? undefined]).filter(([, v]) => v)) as FiltroDoAdmin;
  const mudar = (mudanca: Partial<Record<(typeof CHAVES)[number], string | undefined>>) =>
    setParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        for (const [k, v] of Object.entries(mudanca)) {
          if (v) proximo.set(k, v);
          else proximo.delete(k);
        }
        return proximo;
      },
      { replace: 'busca' in mudanca },
    );
  return [filtro, mudar];
}

/** `novo`: a rota /admin/produtos/novo abre a lista já com o diálogo de criação. */
export function AdminProductsPage({ novo = false }: { novo?: boolean }) {
  const [filtro, mudar] = useFiltro();
  const navigate = useNavigate();
  // A busca da API pede de 2 a 60 caracteres: com um só, a lista espera o próximo.
  const filtroDaApi = {
    ...filtro,
    busca: filtro.busca && filtro.busca.trim().length >= 2 ? filtro.busca : undefined,
  };
  const q = useQuery({
    queryKey: queryKeys.produtosDoAdmin(filtroDaApi),
    queryFn: ({ signal }) => listarProdutosDoAdmin(filtroDaApi, signal),
    placeholderData: keepPreviousData,
  });
  const [criando, setCriando] = useState(novo);
  const porStatus = q.data?.por_status;
  const total = porStatus ? porStatus.RASCUNHO + porStatus.ATIVO + porStatus.INATIVO : 0;
  const temFiltro = CHAVES.some((k) => filtro[k]);

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="cadastro"
        title="Produtos"
        lead="Placas, chaveiros e acessórios do catálogo. Todo produto nasce em rascunho e só entra na loja depois de publicado. Visibilidade e “em breve” são independentes do status."
      >
        {total > 0 && (
          <Button onClick={() => setCriando(true)}>
            <Icon name="plus" size={18} /> Novo produto
          </Button>
        )}
      </AdminHeader>

      {!q.data ? (
        <p className={styles.muted} role={q.isError ? 'alert' : undefined}>
          {q.isError ? 'Não foi possível carregar os produtos.' : 'Carregando…'}
        </p>
      ) : total === 0 && !temFiltro ? (
        <section className={styles.empty} aria-labelledby="vazio">
          <h2 id="vazio" className={styles.emptyTitle}>
            produtos.length === 0
          </h2>
          <p className={styles.muted}>
            Nenhum produto cadastrado ainda. Comece pelo título, pelo tipo e pela categoria: o resto você preenche no editor, e ele nasce em rascunho, fora da loja.
          </p>
          <Button onClick={() => setCriando(true)}>Criar o primeiro produto</Button>
        </section>
      ) : (
        <>
          <Filtros filtro={filtro} mudar={mudar} porStatus={porStatus!} total={total} />
          <ListaOuVazio itens={q.data.itens} total={total} filtro={filtro} mudar={mudar} />
        </>
      )}

      {criando && (
        <NovoProdutoModal
          onClose={() => {
            setCriando(false);
            if (novo) navigate('/admin/produtos', { replace: true });
          }}
        />
      )}
    </main>
  );
}

function Filtros({
  filtro,
  mudar,
  porStatus,
  total,
}: {
  filtro: FiltroDoAdmin;
  mudar: ReturnType<typeof useFiltro>[1];
  porStatus: Record<StatusDoCadastro, number>;
  total: number;
}) {
  const categorias = useCategorias();
  const id = useId();
  const ativos: { chave: (typeof CHAVES)[number]; rotulo: string }[] = [];
  if (filtro.busca) ativos.push({ chave: 'busca', rotulo: `Busca: “${filtro.busca}”` });
  if (filtro.tipo)
    ativos.push({
      chave: 'tipo',
      rotulo: `Tipo: ${TIPOS.find((t) => t.valor === filtro.tipo)?.rotulo}`,
    });
  if (filtro.categoria)
    ativos.push({
      chave: 'categoria',
      rotulo: `Categoria: ${categorias.data?.find((c) => c.slug === filtro.categoria)?.nome_curto ?? filtro.categoria}`,
    });
  if (filtro.visivel)
    ativos.push({
      chave: 'visivel',
      rotulo: filtro.visivel === 'true' ? 'Só visíveis' : 'Só ocultos',
    });
  if (filtro.disponibilidade)
    ativos.push({
      chave: 'disponibilidade',
      rotulo: filtro.disponibilidade === 'EM_BREVE' ? 'Em breve' : 'Disponível',
    });

  return (
    <section className={styles.panel} aria-label="Filtros">
      <div className={own.filtros}>
        <div className={`${styles.field} ${own.busca}`}>
          <label htmlFor={`${id}-busca`} className={styles.label}>
            Buscar produto
          </label>
          <input
            id={`${id}-busca`}
            type="search"
            className={styles.input}
            placeholder="Título ou slug"
            value={filtro.busca ?? ''}
            onChange={(e) => mudar({ busca: e.target.value || undefined })}
          />
        </div>
        <Selecao rotulo="Tipo" valor={filtro.tipo} onChange={(v) => mudar({ tipo: v })} opcoes={[{ valor: '', rotulo: 'Todos' }, ...TIPOS]} />
        <Selecao
          rotulo="Categoria"
          valor={filtro.categoria}
          onChange={(v) => mudar({ categoria: v })}
          opcoes={[
            { valor: '', rotulo: 'Todas' },
            ...(categorias.data ?? []).map((c) => ({
              valor: c.slug,
              rotulo: c.nome_curto,
            })),
          ]}
        />
        <Selecao
          rotulo="Nas listas"
          valor={filtro.visivel}
          onChange={(v) => mudar({ visivel: v })}
          opcoes={[
            { valor: '', rotulo: 'Visíveis e ocultos' },
            { valor: 'true', rotulo: 'Só visíveis' },
            { valor: 'false', rotulo: 'Só ocultos' },
          ]}
        />
        <Selecao
          rotulo="Disponibilidade"
          valor={filtro.disponibilidade}
          onChange={(v) => mudar({ disponibilidade: v })}
          opcoes={[
            { valor: '', rotulo: 'Todas' },
            { valor: 'DISPONIVEL', rotulo: 'Disponível' },
            { valor: 'EM_BREVE', rotulo: 'Em breve' },
          ]}
        />
      </div>
      <ChipGroup label="Status">
        {STATUS.map((s) => (
          <ChipButton key={s.rotulo} active={filtro.status === s.valor} onClick={() => mudar({ status: s.valor })}>
            {s.rotulo} <span className={own.count}>{s.valor ? porStatus[s.valor] : total}</span>
          </ChipButton>
        ))}
      </ChipGroup>
      {ativos.length > 0 && (
        <div className={own.ativos}>
          <span className={styles.help}>Filtros ativos:</span>
          {ativos.map((a) => (
            <span key={a.chave} className={own.ativo}>
              {a.rotulo}
              <button type="button" className={own.tirar} onClick={() => mudar({ [a.chave]: undefined })} aria-label={`Tirar o filtro ${a.rotulo}`}>
                <Icon name="x" size={14} />
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function Selecao({ rotulo, valor, onChange, opcoes }: { rotulo: string; valor?: string; onChange: (v?: string) => void; opcoes: readonly { valor: string; rotulo: string }[] }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {rotulo}
      </label>
      <select id={id} className={styles.input} value={valor ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </div>
  );
}

type Acao = {
  tipo: 'inativar' | 'excluir' | 'emBreve';
  produto: ProdutoNaLista;
};

function ListaOuVazio({ itens, total, filtro, mudar }: { itens: ProdutoNaLista[]; total: number; filtro: FiltroDoAdmin; mudar: ReturnType<typeof useFiltro>[1] }) {
  const [acao, setAcao] = useState<Acao | null>(null);
  const { map } = usePaletteMap();

  if (!itens.length) {
    return (
      <section className={styles.empty} aria-labelledby="sem-resultado">
        <p className={styles.help}>0 de {plural(total, 'produto', 'produtos')}</p>
        <h2 id="sem-resultado" className={styles.emptyTitle}>
          404: nenhum produto com esses filtros
        </h2>
        <p className={styles.muted}>Nenhum produto combina com todos os filtros ativos. Tire um filtro ou procure por outra palavra.</p>
        <Button variant="secondary" onClick={() => mudar(Object.fromEntries(CHAVES.map((k) => [k, undefined])))}>
          Limpar filtros
        </Button>
      </section>
    );
  }

  return (
    <>
      <p className={styles.help} role="status">
        Mostrando {itens.length} de {total} · mais recentes primeiro. A coluna <strong>Na loja</strong> junta os três estados numa frase.
        {filtro.busca && filtro.busca.trim().length < 2 && ' Digite pelo menos 2 letras para buscar.'}
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Produtos do cadastro</caption>
          <thead>
            <tr>
              <th scope="col">Prévia</th>
              <th scope="col">Produto</th>
              <th scope="col">A partir de</th>
              <th scope="col">Estado</th>
              <th scope="col">Na loja</th>
              <th scope="col">Atualizado</th>
              <th scope="col">
                <span className="visually-hidden">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {itens.map((p) => (
              <tr key={p.id}>
                <td className={own.thumb}>
                  <ProductVisual
                    kind={p.tipo}
                    art={p.ilustracao ?? undefined}
                    palette={coresDoSlug(map, p.paleta_padrao)}
                    lines={p.linhas_previa.slice(0, 2)}
                    size="xs"
                    bare
                    texture={p.acabamento ?? undefined}
                  />
                </td>
                <td>
                  <span className={styles.eyebrow}>
                    {p.tipo_rotulo} · {p.subcategoria ?? p.categoria}
                  </span>
                  <br />
                  <Link to={`/admin/produtos/${p.id}`} className={styles.rowTitle}>
                    {p.titulo}
                  </Link>
                </td>
                <td className={styles.mono}>{p.preco_a_partir_de_centavos ? formatMoney(p.preco_a_partir_de_centavos) : <span className={styles.help}>sem preço</span>}</td>
                <td>
                  <StateBadges status={p.status} visivel={p.visivel} disponibilidade={p.disponibilidade} previsao={p.previsao_texto} />
                </td>
                <td>
                  <NaLoja status={p.status} visivel={p.visivel} disponibilidade={p.disponibilidade} />
                  {p.status === 'RASCUNHO' && p.quantidade_pendencias > 0 && (
                    <>
                      <br />
                      <span className={styles.pend}>Faltam {plural(p.quantidade_pendencias, 'item', 'itens')} para publicar</span>
                    </>
                  )}
                </td>
                <td className={styles.help}>{formatDateShort(p.atualizado_em)}</td>
                <td>
                  <AcoesDaLinha produto={p} onAcao={(tipo) => setAcao({ tipo, produto: p })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {acao?.tipo === 'emBreve' && <DialogoEmBreve produto={acao.produto} onClose={() => setAcao(null)} />}
      {acao && acao.tipo !== 'emBreve' && <RemocaoDaLista acao={acao as Acao & { tipo: 'inativar' | 'excluir' }} onClose={() => setAcao(null)} />}
    </>
  );
}

/** O diálogo de inativar e excluir lê o produto inteiro: precisa dos kits e de "pode excluir". */
function RemocaoDaLista({ acao, onClose }: { acao: Acao & { tipo: 'inativar' | 'excluir' }; onClose: () => void }) {
  const q = useQuery({
    queryKey: queryKeys.produtoDoAdmin(acao.produto.id),
    queryFn: ({ signal }) => obterProdutoDoAdmin(acao.produto.id, signal),
  });
  if (!q.data) return null;
  return <DialogoDeRemocao produto={q.data} modo={acao.tipo} onClose={onClose} />;
}

/** Na linha, só Duplicar e o menu "⋯" (decisão 4). Publicar fica no editor, que tem a conferência. */
function AcoesDaLinha({ produto, onAcao }: { produto: ProdutoNaLista; onAcao: (tipo: Acao['tipo']) => void }) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const duplicar = useDuplicar();
  const vitrine = useVitrine();
  const menuId = useId();

  useEffect(() => {
    if (!aberto) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const fora = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !botao.current?.contains(e.target as Node)) setAberto(false);
    };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);

  const fechar = () => {
    setAberto(false);
    botao.current?.focus();
  };
  const escolher = (fn: () => void) => () => {
    setAberto(false);
    fn();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const itens = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      fechar();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const passo = e.key === 'ArrowDown' ? 1 : -1;
      itens[(atual + passo + itens.length) % itens.length]?.focus();
    }
  };

  return (
    <span className={own.acoes}>
      <Button variant="ghost" size="sm" onClick={() => duplicar.mutate(produto.id)} loading={duplicar.isPending}>
        Duplicar<span className="visually-hidden"> {produto.titulo}</span>
      </Button>
      <span className={styles.menuWrap}>
        <button
          ref={botao}
          type="button"
          className={styles.iconBtn}
          aria-haspopup="menu"
          aria-expanded={aberto}
          aria-controls={aberto ? menuId : undefined}
          onClick={() => setAberto((v) => !v)}
          aria-label={`Mais ações para ${produto.titulo}`}
        >
          ⋯
        </button>
        {aberto && (
          <div ref={menu} id={menuId} role="menu" aria-label={`Ações de ${produto.titulo}`} className={styles.menu} onKeyDown={onKeyDown}>
            <button
              type="button"
              role="menuitem"
              onClick={escolher(() =>
                vitrine.mutate({
                  id: produto.id,
                  alteracao: { visivel: !produto.visivel },
                }),
              )}
            >
              {produto.visivel ? 'Ocultar das listas' : 'Mostrar nas listas'}
            </button>
            {produto.disponibilidade === 'EM_BREVE' ? (
              <button
                type="button"
                role="menuitem"
                onClick={escolher(() =>
                  vitrine.mutate({
                    id: produto.id,
                    alteracao: { disponibilidade: 'DISPONIVEL' },
                  }),
                )}
              >
                Marcar como disponível
              </button>
            ) : (
              <button type="button" role="menuitem" onClick={escolher(() => onAcao('emBreve'))}>
                Marcar como em breve…
              </button>
            )}
            {produto.status === 'ATIVO' && (
              <Link role="menuitem" to={linkNaLoja(produto.slug)} target="_blank" rel="noopener">
                Abrir na loja
              </Link>
            )}
            <span className={styles.menuSep} role="separator" />
            {produto.status === 'ATIVO' && (
              <button type="button" role="menuitem" onClick={escolher(() => onAcao('inativar'))}>
                Inativar…
              </button>
            )}
            <button type="button" role="menuitem" className={styles.menuDanger} onClick={escolher(() => onAcao('excluir'))}>
              Excluir…
            </button>
          </div>
        )}
      </span>
    </span>
  );
}

/** Criação: só título, tipo e categoria; nasce em rascunho e abre o editor (RN-030). */
function NovoProdutoModal({ onClose }: { onClose: () => void }) {
  const categorias = useCategorias();
  const navigate = useNavigate();
  const recarregar = useRecarregarCatalogo();
  const id = useId();
  const [dados, setDados] = useState<{
    titulo: string;
    tipo: NovoProduto['tipo'];
    local: string;
  }>({ titulo: '', tipo: 'PLACA', local: '' });
  const [erros, setErros] = useState<Record<string, string>>({});
  const criar = useMutation({
    mutationFn: () => {
      const [categoria, subcategoria] = dados.local.split('/');
      return criarProduto({
        titulo: dados.titulo,
        tipo: dados.tipo,
        categoria: categoria ?? '',
        subcategoria: subcategoria ?? null,
      });
    },
    onSuccess: (p) => {
      notify.created('Rascunho criado', {
        description: `${p.titulo} · fora da loja até ser publicado.`,
      });
      recarregar();
      navigate(`/admin/produtos/${p.id}`);
    },
    onError: (err) => {
      setErros(errosDoServidor(err));
      notifyFromProblem(err, { title: 'Não deu para criar o produto.' });
    },
  });
  const erro = (campo: string) =>
    erros[campo] ? (
      <span id={`${id}-${campo}-erro`} className={styles.err}>
        <Icon name="alert" size={14} />
        {erros[campo]}
      </span>
    ) : null;

  return (
    <Modal
      open
      onClose={onClose}
      title="Novo produto"
      description="Comece pelo título, pelo tipo e pela categoria. O resto você preenche no editor; ele nasce em rascunho, fora da loja."
    >
      <form
        className={own.novo}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const local: Record<string, string> = {};
          if (!dados.titulo.trim()) local.titulo = 'Campo obrigatório';
          if (!dados.local) local.categoria = 'Escolha a categoria';
          setErros(local);
          if (!Object.keys(local).length) criar.mutate();
        }}
      >
        <div className={styles.field}>
          <label htmlFor={`${id}-titulo`} className={styles.label}>
            Título
          </label>
          <input
            id={`${id}-titulo`}
            className={styles.input}
            value={dados.titulo}
            maxLength={120}
            onChange={(e) => setDados((d) => ({ ...d, titulo: e.target.value }))}
            aria-invalid={erros.titulo ? true : undefined}
            aria-describedby={erros.titulo ? `${id}-titulo-erro` : undefined}
            data-autofocus
          />
          {erro('titulo')}
        </div>
        <fieldset className={styles.field}>
          <legend className={styles.label}>Tipo</legend>
          <div className={styles.seg} role="radiogroup" aria-label="Tipo">
            {TIPOS.map((t) => (
              <button key={t.valor} type="button" role="radio" aria-checked={dados.tipo === t.valor} onClick={() => setDados((d) => ({ ...d, tipo: t.valor }))}>
                {t.rotulo}
              </button>
            ))}
          </div>
        </fieldset>
        <div className={styles.field}>
          <label htmlFor={`${id}-categoria`} className={styles.label}>
            Categoria
          </label>
          <select
            id={`${id}-categoria`}
            className={styles.input}
            value={dados.local}
            onChange={(e) => setDados((d) => ({ ...d, local: e.target.value }))}
            aria-invalid={erros.categoria ? true : undefined}
            aria-describedby={erros.categoria ? `${id}-categoria-erro` : undefined}
          >
            <option value="">Escolha</option>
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
          {erro('categoria')}
        </div>
        <div className={styles.dialogActions}>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={criar.isPending}>
            Criar rascunho
          </Button>
        </div>
      </form>
    </Modal>
  );
}
