import { useId, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  atualizarCupom,
  criarCupom,
  desativarCupom,
  excluirCupom,
  listarProdutosDoAdmin,
  listarUsosDoCupom,
  type CupomDoAdmin,
  type EdicaoDeCupom,
} from '@/api/endpoints';
import { useCategorias } from '@/api/queries';
import { Badge, Button, EntradaDeData, Icon, Modal, OptionGroup } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { Switch } from '@/features/admin/produtos/pecas';
import { errosDoServidor } from '@/features/admin/produtos/regras';
import { useCupons } from '@/features/admin/cupons/consultas';
import { SeloDaSituacao } from '@/features/admin/cupons/pecas';
import { CHAVE_DOS_CUPONS, descreverDesconto, frasesDoCupom, hojeNaLoja, modeloDeCupom, situacaoDoCupom, type ModeloDeCupom } from '@/features/admin/cupons/resumo';
import { formatDate, formatMoney } from '@/lib/format';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminCupomEditorPage.module.css';

/** O editor trabalha com todos os campos preenchidos; o que o tipo e o escopo não usam, o servidor zera. */
type Rascunho = Required<EdicaoDeCupom>;

const VAZIO: Rascunho = {
  codigo: '',
  descricao: '',
  texto_destaque: '',
  tipo: 'PERCENTUAL',
  percentual: '',
  valor_centavos: 0,
  desconto_maximo_centavos: 0,
  aplicacao: 'CODIGO',
  escopo: 'PEDIDO',
  produto_ids: [],
  categorias: [],
  valor_minimo_centavos: 0,
  limite_usos_total: 0,
  limite_usos_cliente: 0,
  so_primeira_compra: false,
  aceita_kit: false,
  destacar_no_produto: false,
  valido_de: hojeNaLoja(),
  valido_ate: '',
  ativo: true,
};

function edicaoDoCupom(c: CupomDoAdmin): Rascunho {
  return {
    codigo: c.codigo,
    descricao: c.descricao,
    texto_destaque: c.texto_destaque ?? '',
    tipo: c.tipo,
    percentual: c.percentual ?? '',
    valor_centavos: c.valor_centavos ?? 0,
    desconto_maximo_centavos: c.desconto_maximo_centavos ?? 0,
    aplicacao: c.aplicacao,
    escopo: c.escopo,
    produto_ids: c.produto_ids,
    categorias: c.categorias,
    valor_minimo_centavos: c.valor_minimo_centavos ?? 0,
    limite_usos_total: c.limite_usos_total ?? 0,
    limite_usos_cliente: c.limite_usos_cliente ?? 0,
    so_primeira_compra: c.so_primeira_compra,
    aceita_kit: c.aceita_kit,
    destacar_no_produto: c.destacar_no_produto,
    valido_de: c.valido_de,
    valido_ate: c.valido_ate ?? '',
    ativo: c.ativo,
  };
}

/** De onde o editor foi aberto: o "voltar" devolve a lista com os mesmos filtros. */
function useVoltar() {
  const location = useLocation();
  const voltar = (location.state as { voltar?: string } | null)?.voltar ?? '';
  return { to: `/admin/cupons${voltar}`, state: { voltar } };
}

/** /admin/cupons/novo (com ?modelo=) e /admin/cupons/:id: o editor ocupa a página, como o de produto. */
export function AdminCupomEditorPage() {
  const { id = 'novo' } = useParams();
  const [params] = useSearchParams();
  const voltar = useVoltar();
  const novo = id === 'novo';
  const modelo = novo ? modeloDeCupom(params.get('modelo'))?.id : undefined;
  const cupons = useCupons();
  const atual = cupons.data?.find((c) => c.id === id);

  return (
    <main className={styles.page}>
      <Link to={voltar.to} className={own.voltar}>
        <Icon name="arrowLeft" size={16} /> Voltar para os cupons
      </Link>
      {!novo && !cupons.data ? (
        <p className={styles.muted} role={cupons.isError ? 'alert' : undefined}>
          {cupons.isError ? 'Não foi possível carregar o cupom.' : 'Carregando…'}
        </p>
      ) : !novo && !atual ? (
        <p className={styles.muted} role="alert">
          Este cupom não existe mais. Volte à lista e escolha outro.
        </p>
      ) : (
        <div className={own.cols}>
          {/* A chave inclui o modelo: trocar de modelo recomeça o rascunho em vez de misturar os dois. */}
          <EditorDeCupom key={`${id}:${modelo ?? ''}`} cupom={atual} modelo={modelo} />
        </div>
      )}
    </main>
  );
}

function EditorDeCupom({ cupom, modelo }: { cupom?: CupomDoAdmin; modelo?: ModeloDeCupom }) {
  // O cupom novo parte do modelo escolhido, se houver; "Descartar" volta ao modelo, não ao vazio.
  const base = useMemo(() => {
    if (cupom) return edicaoDoCupom(cupom);
    const hoje = hojeNaLoja();
    return { ...VAZIO, valido_de: hoje, ...modeloDeCupom(modelo ?? null)?.campos(hoje) };
  }, [cupom, modelo]);
  const [r, setR] = useState<Rascunho>(base);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [excluindo, setExcluindo] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const voltar = useVoltar();
  const uid = useId();
  const formId = `${uid}-form`;
  const set = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setR((x) => ({ ...x, [k]: v }));
  const sujo = JSON.stringify(r) !== JSON.stringify(base);
  const usado = !!cupom && cupom.usos_confirmados > 0;
  const comUso = !!cupom && cupom.usos_confirmados + cupom.usos_reservados > 0;

  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: CHAVE_DOS_CUPONS });
    // O destaque aparece na página do produto: o catálogo confere de novo.
    void qc.invalidateQueries({ queryKey: ['catalogo'] });
  };
  const salvar = useMutation({
    mutationFn: () => {
      const { valido_ate, ...resto } = r;
      const corpo: EdicaoDeCupom = { ...resto, ...(valido_ate ? { valido_ate } : {}) };
      return cupom ? atualizarCupom(cupom.id, corpo) : criarCupom(corpo);
    },
    onSuccess: (salvo) => {
      setErros({});
      recarregar();
      if (cupom) {
        notify.ok('Cupom salvo', { description: salvo.codigo });
        setR(edicaoDoCupom(salvo));
      } else {
        notify.created('Cupom criado', { description: salvo.codigo });
        navigate(`/admin/cupons/${salvo.id}`, { replace: true, state: voltar.state });
      }
    },
    onError: (err) => {
      setErros(errosDoServidor(err));
      notifyFromProblem(err, { title: 'Não deu para salvar o cupom.' });
    },
  });
  const desativar = useMutation({
    mutationFn: () => desativarCupom(cupom!.id),
    onSuccess: (salvo) => {
      recarregar();
      setR(edicaoDoCupom(salvo));
      notify.ok('Cupom desativado', { description: salvo.codigo });
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para desativar o cupom.' }),
  });
  const remover = useMutation({
    mutationFn: () => excluirCupom(cupom!.id),
    onSuccess: () => {
      recarregar();
      notify.ok('Cupom excluído', { description: cupom!.codigo });
      navigate(voltar.to);
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir o cupom.' }),
  });

  const erroDe = (nome: string) =>
    erros[nome] ? (
      <span id={`${uid}-${nome}-erro`} className={styles.err}>
        <Icon name="alert" size={14} />
        {erros[nome]}
      </span>
    ) : null;
  const campo = (nome: string, rotulo: string, controle: ReactNode, ajuda?: string) => (
    <div className={styles.field}>
      <label htmlFor={`${uid}-${nome}`} className={styles.label}>
        {rotulo}
      </label>
      {controle}
      {ajuda && <span className={styles.help}>{ajuda}</span>}
      {erroDe(nome)}
    </div>
  );
  const aria = (nome: string) => ({
    id: `${uid}-${nome}`,
    'aria-invalid': erros[nome] ? true : undefined,
    'aria-describedby': erros[nome] ? `${uid}-${nome}-erro` : undefined,
  });
  const reais = (nome: 'valor_centavos' | 'desconto_maximo_centavos' | 'valor_minimo_centavos', bloqueado = false) => (
    <span className={styles.affix}>
      <span>R$</span>
      <input
        type="number"
        min={0}
        step="0.01"
        disabled={bloqueado}
        placeholder={nome === 'valor_centavos' ? '0,00' : 'sem'}
        className={`${styles.input} ${styles.mono}`}
        value={r[nome] ? r[nome] / 100 : ''}
        onChange={(e) => set(nome, e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
        {...aria(nome)}
      />
    </span>
  );
  const inteiro = (nome: 'limite_usos_total' | 'limite_usos_cliente') => (
    <input
      type="number"
      min={0}
      step={1}
      className={`${styles.input} ${styles.mono}`}
      value={r[nome] || ''}
      placeholder="sem limite"
      onChange={(e) => set(nome, e.target.value === '' ? 0 : Math.max(0, Math.floor(Number(e.target.value))))}
      {...aria(nome)}
    />
  );
  const situacao = situacaoDoCupom(r);

  return (
    <>
      <form
        id={formId}
        className={own.editor}
        noValidate
        aria-label={cupom ? `Editando ${cupom.codigo}` : 'Novo cupom'}
        onSubmit={(e) => {
          e.preventDefault();
          salvar.mutate();
        }}
      >
        <div className={own.editorHead}>
          <span className={styles.eyebrow}>{cupom ? 'Editando' : 'Novo cupom'}</span>
          <span className={own.titulo}>
            <h1 className={styles.h2}>{r.codigo || 'Sem código'}</h1>
            <SeloDaSituacao situacao={situacao} />
          </span>
          {sujo && <span className={styles.help}>Alterações não salvas</span>}
        </div>

        {usado && (
          <p className={own.nota} role="note">
            <Icon name="lock" size={16} />
            Já usado em pedido pago: código, tipo e valor não mudam (RN-069). Para encerrar, desative ou mude o fim da validade.
          </p>
        )}

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Cupom</legend>
          <div className={styles.grid2}>
            {campo(
              'codigo',
              'Código',
              <input className={`${styles.input} ${styles.mono}`} value={r.codigo} maxLength={40} disabled={usado} onChange={(e) => set('codigo', e.target.value.toUpperCase())} {...aria('codigo')} />,
              'Letras, números e hífen. É o que o cliente digita.',
            )}
            {campo('descricao', 'Para que serve (uso interno)', <input className={styles.input} value={r.descricao} maxLength={200} onChange={(e) => set('descricao', e.target.value)} {...aria('descricao')} />)}
          </div>
        </fieldset>

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Desconto</legend>
          <OptionGroup
            legend="Tipo do desconto"
            hideLegend
            variant="card"
            layout="grid"
            value={r.tipo}
            onChange={(v) => set('tipo', v)}
            options={[
              { value: 'PERCENTUAL', label: 'Percentual', detail: 'Sobre os itens, com teto opcional', disabled: usado },
              { value: 'VALOR_FIXO', label: 'Valor fixo', detail: 'Reais a menos nos itens', disabled: usado },
              { value: 'FRETE_GRATIS', label: 'Frete grátis', detail: 'Zera a entrega mais barata', disabled: usado },
            ]}
          />
          {r.tipo !== 'FRETE_GRATIS' && (
            <div className={`${styles.grid3} ${own.espaco}`}>
              {r.tipo === 'PERCENTUAL' &&
                campo(
                  'percentual',
                  'Percentual do desconto',
                  <span className={styles.affix}>
                    <input
                      inputMode="decimal"
                      className={`${styles.input} ${styles.mono}`}
                      value={r.percentual}
                      disabled={usado}
                      placeholder="15"
                      onChange={(e) => set('percentual', e.target.value)}
                      {...aria('percentual')}
                    />
                    <span>%</span>
                  </span>,
                )}
              {r.tipo === 'PERCENTUAL' && campo('desconto_maximo_centavos', 'Teto do desconto', reais('desconto_maximo_centavos'), 'Opcional: "15% até R$ 30,00".')}
              {r.tipo === 'VALOR_FIXO' && campo('valor_centavos', 'Valor do desconto', reais('valor_centavos', usado), 'Nunca passa do valor dos itens.')}
            </div>
          )}
        </fieldset>

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Quem pode usar</legend>
          <OptionGroup
            legend="Como o cupom é aplicado"
            hideLegend
            variant="card"
            layout="grid"
            value={r.aplicacao}
            error={erros.aplicacao}
            onChange={(v) => setR((x) => (v === 'AUTOMATICA' ? { ...x, aplicacao: v, so_primeira_compra: true, destacar_no_produto: false } : { ...x, aplicacao: v }))}
            options={[
              { value: 'CODIGO', label: 'Por código', detail: 'Você divulga, o cliente digita' },
              { value: 'AUTOMATICA', label: 'Automático na primeira compra', detail: 'Aplicado sozinho, sem código' },
            ]}
          />
          <div className={`${styles.grid3} ${own.espaco}`}>
            {campo('valor_minimo_centavos', 'Valor mínimo do pedido', reais('valor_minimo_centavos'))}
            {campo('limite_usos_total', 'Limite total de usos', inteiro('limite_usos_total'), '"As 200 primeiras": 200.')}
            {campo('limite_usos_cliente', 'Usos por pessoa', inteiro('limite_usos_cliente'), 'Pela conta e pelo CPF.')}
          </div>
          <div className={own.switches}>
            <Switch checked={r.so_primeira_compra} disabled={r.aplicacao === 'AUTOMATICA'} onChange={(v) => set('so_primeira_compra', v)} label="Só na primeira compra" />
            <Switch checked={r.aceita_kit} onChange={(v) => set('aceita_kit', v)} label="Vale para kit" />
          </div>
        </fieldset>

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Vale para</legend>
          <OptionGroup
            legend="Para o que o cupom vale"
            hideLegend
            variant="card"
            layout="grid"
            value={r.escopo}
            onChange={(v) => set('escopo', v)}
            options={[
              { value: 'PEDIDO', label: 'O pedido todo', detail: 'Inclui a placa do "Monte sua placa"' },
              { value: 'PRODUTOS', label: 'Produtos escolhidos', detail: 'Só os itens marcados' },
              { value: 'CATEGORIAS', label: 'Categorias escolhidas', detail: 'Com as subcategorias' },
            ]}
          />
          {r.escopo === 'PRODUTOS' && <EscolhaDeProdutos selecionados={r.produto_ids} onChange={(v) => set('produto_ids', v)} erro={erros.produto_ids} />}
          {r.escopo === 'CATEGORIAS' && <EscolhaDeCategorias selecionadas={r.categorias} onChange={(v) => set('categorias', v)} erro={erros.categorias} />}
        </fieldset>

        <fieldset className={styles.panel} disabled={salvar.isPending}>
          <legend className={styles.h3}>Validade e divulgação</legend>
          <div className={styles.grid3}>
            {campo('valido_de', 'Começa em', <EntradaDeData {...aria('valido_de')} value={r.valido_de} onChange={(v) => set('valido_de', v)} obrigatorio inputClassName={styles.input} />)}
            {campo(
              'valido_ate',
              'Termina em',
              <EntradaDeData {...aria('valido_ate')} value={r.valido_ate} min={r.valido_de} onChange={(v) => set('valido_ate', v)} inputClassName={styles.input} />,
              'Opcional. Dias inteiros, no horário de Brasília.',
            )}
          </div>
          <div className={own.switches}>
            <Switch checked={r.ativo} onChange={(v) => set('ativo', v)} label="Ativo" />
            <Switch
              checked={r.destacar_no_produto}
              disabled={r.aplicacao === 'AUTOMATICA'}
              onChange={(v) => set('destacar_no_produto', v)}
              label="Anunciar na página dos produtos"
            />
          </div>
          {r.destacar_no_produto && (
            <div className={own.espaco}>
              {campo(
                'texto_destaque',
                'Frase do anúncio',
                <input className={styles.input} value={r.texto_destaque} maxLength={80} placeholder="10% off na sua primeira placa" onChange={(e) => set('texto_destaque', e.target.value)} {...aria('texto_destaque')} />,
                'Aparece com o código, nos produtos que o cupom alcança.',
              )}
            </div>
          )}
          {erroDe('destacar_no_produto')}
        </fieldset>

        {cupom && <UsosDoCupom cupom={cupom} />}

        {cupom && !comUso && (
          <section className={own.perigo} aria-labelledby={`${uid}-perigo`}>
            <div>
              <h3 id={`${uid}-perigo`} className={styles.h3}>
                Excluir cupom
              </h3>
              <p className={styles.help}>Só cupom que nunca foi usado. O usado se desativa, para o histórico continuar explicável.</p>
            </div>
            {/* O botão de perigo do sistema: vermelho, como todo excluir do admin. */}
            <button type="button" className={styles.dangerBtn} onClick={() => setExcluindo(true)}>
              Excluir
            </button>
          </section>
        )}
      </form>

      <aside className={own.resumo} aria-label="Resumo do cupom">
        <span className={styles.eyebrow}>Resumo</span>
        <p className={own.destaque}>
          <Icon name="tag" size={18} />
          {r.tipo === 'FRETE_GRATIS' ? 'Frete grátis' : `${descreverDesconto(r)} de desconto`}
        </p>
        <ul className={own.frases}>
          {frasesDoCupom(r)
            .slice(1)
            .map((f) => (
              <li key={f}>{f}</li>
            ))}
        </ul>
        {cupom && (
          <dl className={own.contagem}>
            <div>
              <dt>Confirmados</dt>
              <dd>{cupom.usos_confirmados}</dd>
            </div>
            <div>
              <dt>Reservados</dt>
              <dd>{cupom.usos_reservados}</dd>
            </div>
          </dl>
        )}
        <Button type="submit" form={formId} loading={salvar.isPending} className={own.salvar}>
          Salvar cupom
        </Button>
        {sujo && (
          <Button variant="ghost" onClick={() => setR(base)} disabled={salvar.isPending}>
            Descartar alterações
          </Button>
        )}
        {cupom?.ativo && (
          <Button variant="ghost" onClick={() => desativar.mutate()} loading={desativar.isPending}>
            Desativar cupom
          </Button>
        )}
      </aside>

      <Modal open={excluindo} onClose={() => setExcluindo(false)} title={`Excluir ${cupom?.codigo}?`}>
        <p>O cupom nunca foi usado e sai do cadastro. Pedidos não são afetados.</p>
        <div className={own.acoes}>
          <Button variant="ghost" onClick={() => setExcluindo(false)}>
            Cancelar
          </Button>
          <Button onClick={() => remover.mutate()} loading={remover.isPending}>
            Excluir cupom
          </Button>
        </div>
      </Modal>
    </>
  );
}

function EscolhaDeProdutos({ selecionados, onChange, erro }: { selecionados: string[]; onChange: (v: string[]) => void; erro?: string }) {
  const [busca, setBusca] = useState('');
  const produtos = useQuery({ queryKey: ['admin', 'produtos', 'lista', {}], queryFn: ({ signal }) => listarProdutosDoAdmin({}, signal) });
  const lista = (produtos.data?.itens ?? []).filter((p) => p.titulo.toLowerCase().includes(busca.trim().toLowerCase()));
  const alternar = (id: string) => onChange(selecionados.includes(id) ? selecionados.filter((x) => x !== id) : [...selecionados, id]);
  return (
    <div className={`${styles.field} ${own.espaco}`}>
      <label htmlFor="busca-produto-cupom" className={styles.label}>
        Produtos ({selecionados.length} escolhido{selecionados.length === 1 ? '' : 's'})
      </label>
      <input id="busca-produto-cupom" type="search" className={styles.input} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto" />
      <ul className={own.escolhas}>
        {lista.map((p) => (
          <li key={p.id}>
            <label className={styles.check}>
              <input type="checkbox" checked={selecionados.includes(p.id)} onChange={() => alternar(p.id)} />
              {p.titulo}
            </label>
          </li>
        ))}
      </ul>
      {erro && <span className={styles.err}>{erro}</span>}
    </div>
  );
}

function EscolhaDeCategorias({ selecionadas, onChange, erro }: { selecionadas: string[]; onChange: (v: string[]) => void; erro?: string }) {
  const categorias = useCategorias();
  const alternar = (caminho: string) => onChange(selecionadas.includes(caminho) ? selecionadas.filter((x) => x !== caminho) : [...selecionadas, caminho]);
  return (
    <div className={`${styles.field} ${own.espaco}`}>
      <span className={styles.label}>Categorias</span>
      <span className={styles.help}>A categoria inclui as subcategorias dela.</span>
      <ul className={own.escolhas}>
        {(categorias.data ?? []).map((c) => (
          <li key={c.slug}>
            <label className={styles.check}>
              <input type="checkbox" checked={selecionadas.includes(c.slug)} onChange={() => alternar(c.slug)} />
              <strong>{c.nome}</strong>
            </label>
            {c.subcategorias.length > 0 && (
              <ul className={own.sub}>
                {c.subcategorias.map((s) => {
                  const caminho = `${c.slug}/${s.slug}`;
                  return (
                    <li key={caminho}>
                      <label className={styles.check}>
                        <input type="checkbox" checked={selecionadas.includes(caminho)} disabled={selecionadas.includes(c.slug)} onChange={() => alternar(caminho)} />
                        {s.nome}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {erro && <span className={styles.err}>{erro}</span>}
    </div>
  );
}

const NOME_DO_USO = { RESERVADO: 'Reservado', CONFIRMADO: 'Confirmado', LIBERADO: 'Liberado' } as const;

function UsosDoCupom({ cupom }: { cupom: CupomDoAdmin }) {
  const usos = useQuery({ queryKey: [...CHAVE_DOS_CUPONS, cupom.id, 'usos'], queryFn: ({ signal }) => listarUsosDoCupom(cupom.id, signal) });
  return (
    <section className={styles.panel} aria-labelledby="usos-do-cupom">
      <h3 id="usos-do-cupom" className={styles.h3}>
        Usos
      </h3>
      <p className={styles.help}>Reservado: o pedido aguarda pagamento e segura a vaga. Confirmado: o pedido foi pago (RN-069).</p>
      {!usos.data?.itens.length ? (
        <p className={styles.muted}>Ninguém usou este cupom ainda.</p>
      ) : (
        <ul className={own.usos}>
          {usos.data.itens.map((u) => (
            <li key={u.pedido_id}>
              <code>{u.pedido_numero}</code>
              <span>{u.cliente}</span>
              <span className={styles.mono}>− {formatMoney(u.desconto_centavos)}</span>
              <span className={styles.help}>{formatDate(u.criado_em)}</span>
              <Badge tone={u.situacao === 'CONFIRMADO' ? 'verde' : 'neutral'}>{NOME_DO_USO[u.situacao]}</Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
