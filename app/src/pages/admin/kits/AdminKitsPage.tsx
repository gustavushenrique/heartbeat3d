import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  atualizarKit,
  criarKit,
  excluirKit,
  listarKitsDoAdmin,
  listarProdutosDoAdmin,
  obterProdutoDoAdmin,
  type EdicaoDoKit,
  type KitDoAdmin,
  type Paleta,
  type ProdutoDoAdmin,
  type StatusDoCadastro,
} from '@/api/endpoints';
import { queryKeys, usePaletas } from '@/api/queries';
import { Badge, Button, Icon, Modal, Swatches } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { AvisoAoSair } from '@/features/admin/produtos/AvisoAoSair';
import { useRecarregarCatalogo } from '@/features/admin/produtos/mutacoes';
import { Alert, Switch } from '@/features/admin/produtos/pecas';
import { errosDoServidor, paletasPermitidasDoKit, somaAvulsa } from '@/features/admin/produtos/regras';
import { formatMoney, plural } from '@/lib/format';
import { coresDaPaleta } from '@/lib/palettes';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminKitsPage.module.css';
import { AdminHeader } from '@/layouts/AdminHeader';

/** Uma peça do kit como o editor mostra: o que vai no PUT mais o que a tela precisa exibir. */
interface Peca {
  opcao_id: string;
  quantidade: number;
  produto_id: string;
  produto_titulo: string;
  tipo_rotulo: string;
  opcao_nome: string;
  preco_unitario_centavos: number;
  paletas_permitidas: string[];
  dias_producao: number | null;
  motivo_fora_da_loja: string | null;
}

interface Rascunho extends Omit<EdicaoDoKit, 'itens'> {
  pecas: Peca[];
}

const VAZIO: Rascunho = {
  titulo: '',
  chamada: '',
  descricao: '',
  preco_centavos: 0,
  dias_producao: 5,
  paleta_padrao: '',
  paletas: [],
  status: 'RASCUNHO',
  visivel: true,
  ordem: 0,
  pecas: [],
};

function rascunhoDoKit(k: KitDoAdmin): Rascunho {
  return {
    titulo: k.titulo,
    chamada: k.chamada,
    descricao: k.descricao,
    preco_centavos: k.preco_centavos,
    dias_producao: k.dias_producao,
    paleta_padrao: k.paleta_padrao,
    paletas: k.paletas,
    status: k.status,
    visivel: k.visivel,
    ordem: k.ordem,
    pecas: k.itens.map((i) => ({
      opcao_id: i.opcao_id,
      quantidade: i.quantidade,
      produto_id: i.produto_id,
      produto_titulo: i.produto_titulo,
      tipo_rotulo: i.tipo_rotulo,
      opcao_nome: i.opcao_nome,
      preco_unitario_centavos: i.preco_unitario_centavos,
      paletas_permitidas: i.paletas_permitidas,
      dias_producao: i.dias_producao,
      motivo_fora_da_loja: i.motivo_fora_da_loja,
    })),
  };
}

const edicao = ({ pecas, ...r }: Rascunho): EdicaoDoKit => ({
  ...r,
  itens: pecas.map((p) => ({ opcao_id: p.opcao_id, quantidade: p.quantidade })),
});

/** A peça de um produto e uma opção, com o preço avulso no material mais barato (RN-054) e as paletas que ela aceita (RN-038). */
function pecaDe(p: ProdutoDoAdmin, opcaoId: string, quantidade: number, paletas: Map<string, Paleta>): Peca {
  const o = p.opcoes.find((x) => x.id === opcaoId)!;
  const menor = p.materiais.length ? Math.min(...p.materiais.map((m) => m.acrescimo_centavos)) : 0;
  const porta = p.subcategoria === 'porta';
  return {
    opcao_id: o.id,
    quantidade,
    produto_id: p.id,
    produto_titulo: p.titulo,
    tipo_rotulo: p.tipo_rotulo,
    opcao_nome: o.nome,
    preco_unitario_centavos: o.preco_centavos + menor,
    paletas_permitidas: p.paletas.filter((s) => !porta || paletas.get(s)?.permitida_em_porta),
    dias_producao: p.dias_producao,
    motivo_fora_da_loja:
      p.status !== 'ATIVO'
        ? `${p.titulo} não está ativo`
        : !p.visivel
          ? `${p.titulo} está oculto`
          : p.disponibilidade === 'EM_BREVE'
            ? `${p.titulo} está em breve`
            : !o.ativa
              ? `a opção ${o.nome} está desativada`
              : null,
  };
}

export function AdminKitsPage() {
  const { id } = useParams();
  const kits = useQuery({
    queryKey: queryKeys.kitsDoAdmin,
    queryFn: ({ signal }) => listarKitsDoAdmin(signal),
  });
  const [busca, setBusca] = useState('');
  const navigate = useNavigate();
  const atual = kits.data?.find((k) => k.id === id);
  const lista = (kits.data ?? []).filter((k) => k.titulo.toLowerCase().includes(busca.trim().toLowerCase()));
  const editando = id === 'novo' || !!atual;

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="cadastro"
        title="Kits"
        lead="De 2 a 6 itens, uma paleta para o kit inteiro e preço próprio, menor que a soma avulsa (RN-050). Item oculto, inativo ou em breve tira o kit da loja."
      >
        <Button onClick={() => navigate('/admin/kits/novo')}>
          <Icon name="plus" size={18} /> Novo kit
        </Button>
      </AdminHeader>

      {!kits.data ? (
        <p className={styles.muted} role={kits.isError ? 'alert' : undefined}>
          {kits.isError ? 'Não foi possível carregar os kits.' : 'Carregando…'}
        </p>
      ) : (
        <div className={own.cols}>
          <nav className={own.lista} aria-label="Kits">
            <div className={styles.field}>
              <label htmlFor="busca-kit" className={styles.label}>
                Buscar kit
              </label>
              <input id="busca-kit" type="search" className={styles.input} value={busca} onChange={(e) => setBusca(e.target.value)} />
            </div>
            {kits.data.length === 0 ? (
              <p className={styles.muted}>
                <code>kits.length === 0</code>. Monte o primeiro com “Novo kit”.
              </p>
            ) : (
              <ul className={own.itens}>
                {lista.map((k) => (
                  <li key={k.id}>
                    <Link to={`/admin/kits/${k.id}`} className={own.item} aria-current={k.id === id ? 'page' : undefined}>
                      <strong>{k.titulo}</strong>
                      <span className={styles.help}>
                        {plural(k.itens.length, 'item', 'itens')} · {formatMoney(k.preco_centavos)}
                      </span>
                      <span className={styles.badges}>
                        <Badge tone={k.status === 'ATIVO' ? 'marinho' : 'neutral'}>
                          {
                            {
                              RASCUNHO: 'Rascunho',
                              ATIVO: 'Ativo',
                              INATIVO: 'Inativo',
                            }[k.status]
                          }
                        </Badge>
                        {k.status === 'ATIVO' && !k.na_loja && <Badge tone="warn">Fora da loja</Badge>}
                      </span>
                      {k.status === 'ATIVO' && !k.na_loja && k.motivo_fora_da_loja && <span className={styles.help}>{k.motivo_fora_da_loja}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </nav>
          {editando ? (
            <EditorDeKit key={id} kit={atual} />
          ) : (
            <p className={`${styles.muted} ${own.vazio}`}>{id ? 'Este kit não existe mais.' : 'Escolha um kit na lista ou crie um novo.'}</p>
          )}
        </div>
      )}
    </main>
  );
}

function EditorDeKit({ kit }: { kit?: KitDoAdmin }) {
  const base = useMemo(() => (kit ? rascunhoDoKit(kit) : VAZIO), [kit]);
  const [r, setR] = useState<Rascunho>(base);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [excluindo, setExcluindo] = useState(false);
  // Descartar volta o editor ao kit salvo (ou ao kit vazio, se é novo); o cadastro não muda.
  const [descartando, setDescartando] = useState(false);
  const paletas = usePaletas();
  const porSlug = useMemo(() => new Map((paletas.data ?? []).map((p) => [p.slug, p])), [paletas.data]);
  const recarregar = useRecarregarCatalogo();
  const navigate = useNavigate();
  const uid = useId();
  const sujo = JSON.stringify(r) !== JSON.stringify(base);
  // Depois de salvar ou excluir, a navegação é do próprio editor: não pergunta se quer sair.
  const [saindo, setSaindo] = useState(false);
  const soma = somaAvulsa(r.pecas);
  const permitidas = paletasPermitidasDoKit(r.pecas);
  const sugeridos = Math.max(0, ...r.pecas.map((p) => p.dias_producao ?? 0));
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));
  // RN-050: preço do kit maior ou igual à soma avulsa não salva; o servidor confere de novo.
  const precoAlto = r.pecas.length > 0 && r.preco_centavos >= soma;
  const foraDaLoja = r.pecas.find((p) => p.motivo_fora_da_loja);

  const salvar = useMutation({
    mutationFn: () => (kit ? atualizarKit(kit.id, edicao(r)) : criarKit(edicao(r))),
    onSuccess: (salvo) => {
      setErros({});
      if (kit) notify.ok('Kit salvo', { description: salvo.titulo });
      else notify.created('Kit cadastrado', { description: salvo.titulo });
      recarregar();
      if (!kit) {
        setSaindo(true);
        setTimeout(() => navigate(`/admin/kits/${salvo.id}`, { replace: true }));
      } else setR(rascunhoDoKit(salvo));
    },
    onError: (err) => {
      setErros(errosDoServidor(err));
      notifyFromProblem(err, { title: 'Não deu para salvar o kit.' });
    },
  });
  const remover = useMutation({
    mutationFn: () => excluirKit(kit!.id),
    onSuccess: () => {
      notify.ok('Kit excluído', { description: kit!.titulo });
      recarregar();
      setSaindo(true);
      setTimeout(() => navigate('/admin/kits'));
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir o kit.' }),
  });

  const erro = (campo: string) =>
    erros[campo] ? (
      <span id={`${uid}-${campo}-erro`} className={styles.err}>
        <Icon name="alert" size={14} />
        {erros[campo]}
      </span>
    ) : null;
  const ariaDe = (campo: string) => ({
    'aria-invalid': erros[campo] ? true : undefined,
    'aria-describedby': erros[campo] ? `${uid}-${campo}-erro` : undefined,
  });

  return (
    <>
      <form
        className={own.editor}
        noValidate
        aria-label={kit ? `Editando ${kit.titulo}` : 'Novo kit'}
        onSubmit={(e) => {
          e.preventDefault();
          if (precoAlto) {
            setErros({
              preco_centavos: 'Precisa ser menor que a soma avulsa.',
            });
            return;
          }
          salvar.mutate();
        }}
      >
        <div className={own.editorHead}>
          <div>
            <span className={styles.eyebrow}>{kit ? 'Editando' : 'Novo kit'}</span>
            <h2 className={styles.h2}>{r.titulo || 'Sem título'}</h2>
            {sujo && <span className={styles.help}>Alterações não salvas</span>}
          </div>
          <span className={own.acoesDoEditor}>
            {sujo && (
              <Button variant="ghost" onClick={() => setDescartando(true)} disabled={salvar.isPending}>
                Descartar alterações
              </Button>
            )}
            <Button type="submit" loading={salvar.isPending}>
              Salvar kit
            </Button>
          </span>
        </div>

        {kit && r.status === 'ATIVO' && foraDaLoja && (
          <Alert tone="warn" role="status">
            <strong>Este kit está fora da loja.</strong> {foraDaLoja.motivo_fora_da_loja}. O kit volta sozinho quando o item ficar à venda, ou troque o item agora (RN-051).
          </Alert>
        )}

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Dados</legend>
          <p className={styles.help}>Título e chamada aparecem no card do kit.</p>
          <div className={styles.grid2}>
            <div className={styles.field}>
              <label htmlFor={`${uid}-titulo`} className={styles.label}>
                Título
              </label>
              <input id={`${uid}-titulo`} className={styles.input} value={r.titulo} maxLength={120} onChange={(e) => set('titulo', e.target.value)} {...ariaDe('titulo')} />
              {erro('titulo')}
            </div>
            <div className={styles.field}>
              <label htmlFor={`${uid}-chamada`} className={styles.label}>
                Chamada
              </label>
              <input id={`${uid}-chamada`} className={styles.input} value={r.chamada} maxLength={120} onChange={(e) => set('chamada', e.target.value)} {...ariaDe('chamada')} />
              {erro('chamada')}
            </div>
          </div>
          <div className={styles.field}>
            <label htmlFor={`${uid}-descricao`} className={styles.label}>
              Descrição
            </label>
            <textarea
              id={`${uid}-descricao`}
              className={styles.input}
              value={r.descricao}
              maxLength={2000}
              onChange={(e) => set('descricao', e.target.value)}
              {...ariaDe('descricao')}
            />
            {erro('descricao')}
          </div>
          <div className={styles.grid3}>
            <div className={styles.field}>
              <label htmlFor={`${uid}-status`} className={styles.label}>
                Status
              </label>
              <select id={`${uid}-status`} className={styles.input} value={r.status} onChange={(e) => set('status', e.target.value as StatusDoCadastro)}>
                <option value="RASCUNHO">Rascunho</option>
                <option value="ATIVO">Ativo</option>
                <option value="INATIVO">Inativo</option>
              </select>
            </div>
            <div className={styles.field}>
              <span className={styles.label}>Nas listas</span>
              <Switch checked={r.visivel} onChange={(v) => set('visivel', v)} label="Visível" />
            </div>
            <div className={styles.field}>
              <label htmlFor={`${uid}-ordem`} className={styles.label}>
                Ordem
              </label>
              <input
                id={`${uid}-ordem`}
                type="number"
                min={0}
                className={`${styles.input} ${styles.mono}`}
                value={r.ordem}
                onChange={(e) => set('ordem', Number(e.target.value) || 0)}
              />
            </div>
          </div>
        </fieldset>

        <Itens r={r} setR={setR} erros={erros} erro={erro} porSlug={porSlug} />

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Paletas</legend>
          <p className={styles.help}>Só as que valem para todos os itens podem ser marcadas.</p>
          {erro('paletas')}
          {erro('paleta_padrao')}
          <ul className={own.paletas}>
            {(paletas.data ?? []).map((p) => {
              const vale = permitidas.includes(p.slug);
              const marcada = r.paletas.includes(p.slug);
              const naoValePara = r.pecas.filter((x) => !x.paletas_permitidas.includes(p.slug)).map((x) => x.produto_titulo);
              return (
                <li key={p.slug} className={own.paleta}>
                  <label className={`${styles.check} ${!vale ? styles.checkDisabled : ''}`}>
                    <input
                      type="checkbox"
                      checked={marcada}
                      disabled={!vale && !marcada}
                      onChange={(e) => {
                        const lista = e.target.checked ? [...r.paletas, p.slug] : r.paletas.filter((s) => s !== p.slug);
                        setR((x) => ({
                          ...x,
                          paletas: lista,
                          paleta_padrao: lista.includes(x.paleta_padrao) ? x.paleta_padrao : (lista[0] ?? ''),
                        }));
                      }}
                    />
                    <Swatches palette={coresDaPaleta(p)} />
                    {p.nome}
                  </label>
                  {marcada && (
                    <label className={styles.check}>
                      <input type="radio" name={`${uid}-padrao`} checked={r.paleta_padrao === p.slug} onChange={() => set('paleta_padrao', p.slug)} />
                      Padrão
                    </label>
                  )}
                  {!vale && naoValePara.length > 0 && <span className={styles.help}>Não vale para: {naoValePara.join(', ')}</span>}
                </li>
              );
            })}
          </ul>
        </fieldset>

        {kit && (
          <div>
            <button type="button" className={styles.dangerBtn} onClick={() => setExcluindo(true)}>
              Excluir kit…
            </button>
          </div>
        )}
      </form>

      <aside className={own.resumo} aria-label="Resumo de preço">
        <h2 className={styles.h3}>Preço</h2>
        <ul className={own.linhas}>
          {r.pecas.map((p) => (
            <li key={p.opcao_id}>
              <span>
                {p.produto_titulo} · {p.opcao_nome}
                {p.quantidade > 1 ? ` × ${p.quantidade}` : ''}
              </span>
              <span className={styles.mono}>{formatMoney(p.preco_unitario_centavos * p.quantidade)}</span>
            </li>
          ))}
        </ul>
        <p className={own.total}>
          <span>Soma avulsa</span>
          <span className={styles.mono}>{formatMoney(soma)}</span>
        </p>
        <div className={styles.field}>
          <label htmlFor={`${uid}-preco`} className={styles.label}>
            Preço do kit
          </label>
          <span className={styles.affix}>
            <span>R$</span>
            <input
              id={`${uid}-preco`}
              type="number"
              min={0}
              step="0.01"
              className={`${styles.input} ${styles.mono}`}
              value={r.preco_centavos ? r.preco_centavos / 100 : ''}
              onChange={(e) => set('preco_centavos', e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
              aria-invalid={precoAlto || erros.preco_centavos ? true : undefined}
              aria-describedby={`${uid}-preco-ajuda`}
            />
          </span>
          <span id={`${uid}-preco-ajuda`} className={precoAlto || erros.preco_centavos ? styles.err : styles.help}>
            {erros.preco_centavos ?? 'Precisa ser menor que a soma avulsa.'}
          </span>
        </div>
        <p className={own.total}>
          <span>
            Economia <br />
            <span className={styles.help}>Calculada pelo servidor ao salvar</span>
          </span>
          <span className={styles.mono}>{kit && !sujo ? formatMoney(kit.economia_centavos) : '—'}</span>
        </p>
        <div className={styles.field}>
          <label htmlFor={`${uid}-dias`} className={styles.label}>
            Dias de produção
          </label>
          <span className={styles.affix}>
            <input
              id={`${uid}-dias`}
              type="number"
              min={1}
              max={60}
              className={`${styles.input} ${styles.mono}`}
              value={r.dias_producao}
              onChange={(e) => set('dias_producao', Number(e.target.value) || 0)}
              aria-describedby={`${uid}-dias-ajuda`}
              {...(erros.dias_producao ? { 'aria-invalid': true } : {})}
            />
            <span>dias</span>
          </span>
          <span id={`${uid}-dias-ajuda`} className={erros.dias_producao ? styles.err : styles.help}>
            {erros.dias_producao ?? (sugeridos ? `Sugerido: ${plural(sugeridos, 'dia', 'dias')}, o maior entre os itens.` : 'O maior prazo entre os itens é a sugestão.')}
          </span>
        </div>
      </aside>

      {excluindo && kit && (
        <Modal
          open
          onClose={() => setExcluindo(false)}
          title={`Excluir “${kit.titulo}”?`}
          description="O kit sai do cadastro e da loja. Os produtos dele não mudam, e pedidos já feitos guardam a composição do kit (RN-052)."
        >
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setExcluindo(false)} data-autofocus>
              Cancelar
            </Button>
            <button type="button" className={styles.dangerBtn} onClick={() => remover.mutate()} disabled={remover.isPending}>
              Excluir de vez
            </button>
          </div>
        </Modal>
      )}
      {descartando && (
        <Modal open onClose={() => setDescartando(false)} title="Descartar as alterações deste kit?" description="O editor volta ao que foi salvo por último. O que está na loja e no cadastro não muda.">
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setDescartando(false)} data-autofocus>
              Continuar editando
            </Button>
            <button
              type="button"
              className={styles.dangerBtn}
              onClick={() => {
                setR(base);
                setErros({});
                setDescartando(false);
              }}
            >
              Descartar alterações
            </button>
          </div>
        </Modal>
      )}
      <AvisoAoSair sujo={sujo && !saindo && !salvar.isPending} doQue="deste kit" />
    </>
  );
}

/** Itens do kit: busca de produto → opção → quantidade (decisão 18). */
function Itens({
  r,
  setR,
  erros,
  erro,
  porSlug,
}: {
  r: Rascunho;
  setR: React.Dispatch<React.SetStateAction<Rascunho>>;
  erros: Record<string, string>;
  erro: (c: string) => React.ReactNode;
  porSlug: Map<string, Paleta>;
}) {
  const uid = useId();
  const [busca, setBusca] = useState('');
  const [produtoId, setProdutoId] = useState('');
  const [opcaoId, setOpcaoId] = useState('');
  const produtos = useQuery({
    queryKey: queryKeys.produtosDoAdmin({}),
    queryFn: ({ signal }) => listarProdutosDoAdmin({}, signal),
  });
  const escolhido = useQuery({
    queryKey: queryKeys.produtoDoAdmin(produtoId),
    queryFn: ({ signal }) => obterProdutoDoAdmin(produtoId, signal),
    enabled: !!produtoId,
  });
  const termo = busca.trim().toLowerCase();
  const candidatos = (produtos.data?.itens ?? []).filter((p) => !termo || p.titulo.toLowerCase().includes(termo) || p.slug.includes(termo));
  const cheio = r.pecas.length >= 6;
  useEffect(() => setOpcaoId(escolhido.data?.opcoes.find((o) => o.ativa)?.id ?? ''), [escolhido.data]);

  const quantidade = (i: number, q: number) =>
    setR((x) => ({
      ...x,
      pecas: x.pecas.map((p, j) => (j === i ? { ...p, quantidade: Math.min(20, Math.max(1, q)) } : p)),
    }));
  const tirar = (i: number) => setR((x) => ({ ...x, pecas: x.pecas.filter((_, j) => j !== i) }));
  const adicionar = () => {
    if (!escolhido.data || !opcaoId) return;
    const existente = r.pecas.findIndex((p) => p.opcao_id === opcaoId);
    if (existente >= 0) quantidade(existente, r.pecas[existente]!.quantidade + 1);
    else
      setR((x) => ({
        ...x,
        pecas: [...x.pecas, pecaDe(escolhido.data!, opcaoId, 1, porSlug)],
      }));
    setProdutoId('');
    setBusca('');
  };

  return (
    <fieldset className={styles.panel}>
      <legend className={styles.h3}>
        Itens <span className={styles.help}>{r.pecas.length} de 6</span>
      </legend>
      <p className={styles.help}>Cada item é uma opção de um produto, com quantidade.</p>
      {erro('itens')}
      <ul className={own.pecas}>
        {r.pecas.map((p, i) => (
          <li key={p.opcao_id} className={`${own.peca} ${p.motivo_fora_da_loja ? own.pecaFora : ''}`}>
            <div>
              <span className={styles.eyebrow}>{p.tipo_rotulo}</span>
              <br />
              <strong>{p.produto_titulo}</strong> <span className={styles.help}>· {p.opcao_nome}</span>
              {p.motivo_fora_da_loja && (
                <>
                  <br />
                  <Badge tone="warn">{p.motivo_fora_da_loja}</Badge>
                </>
              )}
              {erros[`itens[${i}].opcao_id`] && <span className={styles.err}>{erros[`itens[${i}].opcao_id`]}</span>}
            </div>
            <span className={own.stepper} role="group" aria-label={`Quantidade de ${p.produto_titulo}`}>
              <button type="button" className={styles.iconBtn} aria-label="Menos um" disabled={p.quantidade <= 1} onClick={() => quantidade(i, p.quantidade - 1)}>
                −
              </button>
              <span className={styles.mono} aria-live="polite">
                {p.quantidade}
              </span>
              <button type="button" className={styles.iconBtn} aria-label="Mais um" onClick={() => quantidade(i, p.quantidade + 1)}>
                +
              </button>
            </span>
            <span className={styles.mono}>{formatMoney(p.preco_unitario_centavos * p.quantidade)}</span>
            <button type="button" className={styles.iconBtn} aria-label={`Tirar ${p.produto_titulo} do kit`} onClick={() => tirar(i)}>
              <Icon name="x" size={16} />
            </button>
          </li>
        ))}
      </ul>
      {!cheio && (
        <div className={own.adicionar}>
          <div className={styles.field}>
            <label htmlFor={`${uid}-busca`} className={styles.label}>
              Buscar produto
            </label>
            <input id={`${uid}-busca`} type="search" className={styles.input} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Título ou slug" />
          </div>
          <div className={styles.field}>
            <label htmlFor={`${uid}-produto`} className={styles.label}>
              Produto
            </label>
            <select id={`${uid}-produto`} className={styles.input} value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
              <option value="">{candidatos.length ? `Escolha (${candidatos.length})` : 'Nenhum produto com essa busca'}</option>
              {candidatos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titulo} · {p.tipo_rotulo}
                  {p.status !== 'ATIVO' ? ` (${p.status.toLowerCase()})` : !p.visivel ? ' (oculto)' : p.disponibilidade === 'EM_BREVE' ? ' (em breve)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor={`${uid}-opcao`} className={styles.label}>
              Opção
            </label>
            <select id={`${uid}-opcao`} className={styles.input} value={opcaoId} onChange={(e) => setOpcaoId(e.target.value)} disabled={!escolhido.data}>
              {(escolhido.data?.opcoes ?? [])
                .filter((o) => o.ativa)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome} · {formatMoney(o.preco_centavos)}
                  </option>
                ))}
            </select>
          </div>
          <Button variant="secondary" onClick={adicionar} disabled={!escolhido.data || !opcaoId}>
            <Icon name="plus" size={16} /> Adicionar item
          </Button>
        </div>
      )}
      <p className={styles.help}>Item oculto, inativo ou em breve entra no kit, mas tira o kit da loja.</p>
    </fieldset>
  );
}
