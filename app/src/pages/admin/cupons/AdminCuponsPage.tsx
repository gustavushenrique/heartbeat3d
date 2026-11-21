import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { desativarCupom, excluirCupom, type CupomDoAdmin } from '@/api/endpoints';
import { Button, ChipButton, ChipGroup, Icon, MenuDeAcoes, Modal, type ItemDoMenu } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useCupons } from '@/features/admin/cupons/consultas';
import { SeloDaSituacao } from '@/features/admin/cupons/pecas';
import {
  CHAVE_DOS_CUPONS,
  contarPorSituacao,
  descreverDesconto,
  descreverEscopo,
  descreverValidade,
  filtrarCupons,
  hojeNaLoja,
  MODELOS_DE_CUPOM,
  SITUACOES,
  situacaoDoCupom,
  situacaoDoFiltro,
  type FiltroDaLista,
} from '@/features/admin/cupons/resumo';
import { plural } from '@/lib/format';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminCuponsPage.module.css';

const CHAVES = ['busca', 'situacao', 'aplicacao', 'tipo', 'escopo'] as const;
type Chave = (typeof CHAVES)[number];
type Mudanca = Partial<Record<Chave, string | undefined>>;

const NOME_DO_FILTRO = { VIGENTE: 'Vigentes', AGENDADO: 'Agendados', EXPIRADO: 'Expirados', INATIVO: 'Inativos' } as const;
const APLICACOES = [
  { valor: '', rotulo: 'Todas' },
  { valor: 'CODIGO', rotulo: 'Por código' },
  { valor: 'AUTOMATICA', rotulo: 'Automático' },
];
const TIPOS = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'PERCENTUAL', rotulo: 'Percentual' },
  { valor: 'VALOR_FIXO', rotulo: 'Valor fixo' },
  { valor: 'FRETE_GRATIS', rotulo: 'Frete grátis' },
];
const ESCOPOS = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'PEDIDO', rotulo: 'Pedido todo' },
  { valor: 'PRODUTOS', rotulo: 'Produtos escolhidos' },
  { valor: 'CATEGORIAS', rotulo: 'Categorias escolhidas' },
];

/** Os filtros vivem na query string, como em Produtos: o link pode ser compartilhado e o voltar funciona. */
function useFiltro(): [Record<Chave, string | undefined>, (m: Mudanca) => void] {
  const [params, setParams] = useSearchParams();
  const filtro = Object.fromEntries(CHAVES.map((k) => [k, params.get(k) || undefined])) as Record<Chave, string | undefined>;
  const mudar = (mudanca: Mudanca) =>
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

export function AdminCuponsPage() {
  const [filtro, mudar] = useFiltro();
  const [criando, setCriando] = useState(false);
  const cupons = useCupons();
  const hoje = hojeNaLoja();
  const situacao = situacaoDoFiltro(filtro.situacao ?? null);
  // Os chips contam dentro dos outros filtros, para o número bater com o que a tabela vai mostrar.
  const semSituacao = filtrarCupons(cupons.data ?? [], filtro as FiltroDaLista);
  const contagem = contarPorSituacao(semSituacao, hoje);
  const itens = situacao ? semSituacao.filter((c) => situacaoDoCupom(c, hoje) === situacao) : semSituacao;
  const total = cupons.data?.length ?? 0;

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="cadastro"
        title="Cupons"
        lead="Por código, para divulgar, ou automático na primeira compra. Vale sempre o maior desconto, sem acumular; o servidor confere tudo no carrinho e no pedido."
      >
        <Button onClick={() => setCriando(true)}>
          <Icon name="plus" size={18} /> Novo cupom
        </Button>
      </AdminHeader>

      {!cupons.data ? (
        <p className={styles.muted} role={cupons.isError ? 'alert' : undefined}>
          {cupons.isError ? 'Não foi possível carregar os cupons.' : 'Carregando…'}
        </p>
      ) : total === 0 ? (
        <section className={styles.empty} aria-labelledby="vazio">
          <h2 id="vazio" className={styles.emptyTitle}>
            cupons.length === 0
          </h2>
          <p className={styles.muted}>Nenhum cupom cadastrado ainda. Comece de um modelo ou em branco: nada vai para a loja antes de você salvar.</p>
          <Button onClick={() => setCriando(true)}>Criar o primeiro cupom</Button>
        </section>
      ) : (
        <>
          <Filtros filtro={filtro} mudar={mudar} contagem={contagem} totalSemSituacao={semSituacao.length} />
          <Tabela itens={itens} total={total} hoje={hoje} limpar={() => mudar(Object.fromEntries(CHAVES.map((k) => [k, undefined])))} />
        </>
      )}

      {criando && <NovoCupomModal onClose={() => setCriando(false)} />}
    </main>
  );
}

function Filtros({
  filtro,
  mudar,
  contagem,
  totalSemSituacao,
}: {
  filtro: Record<Chave, string | undefined>;
  mudar: (m: Mudanca) => void;
  contagem: ReturnType<typeof contarPorSituacao>;
  totalSemSituacao: number;
}) {
  const id = useId();
  const situacao = situacaoDoFiltro(filtro.situacao ?? null);
  return (
    <section className={styles.panel} aria-label="Filtros">
      <div className={own.filtros}>
        <div className={`${styles.field} ${own.busca}`}>
          <label htmlFor={`${id}-busca`} className={styles.label}>
            Buscar cupom
          </label>
          <input
            id={`${id}-busca`}
            type="search"
            className={styles.input}
            placeholder="Código ou descrição"
            value={filtro.busca ?? ''}
            onChange={(e) => mudar({ busca: e.target.value || undefined })}
          />
        </div>
        <Selecao rotulo="Aplicação" valor={filtro.aplicacao} onChange={(v) => mudar({ aplicacao: v })} opcoes={APLICACOES} />
        <Selecao rotulo="Tipo" valor={filtro.tipo} onChange={(v) => mudar({ tipo: v })} opcoes={TIPOS} />
        <Selecao rotulo="Vale para" valor={filtro.escopo} onChange={(v) => mudar({ escopo: v })} opcoes={ESCOPOS} />
      </div>
      <ChipGroup label="Situação">
        <ChipButton active={!situacao} onClick={() => mudar({ situacao: undefined })}>
          Todos <span className={own.count}>{totalSemSituacao}</span>
        </ChipButton>
        {SITUACOES.map((s) => (
          <ChipButton key={s} active={situacao === s} onClick={() => mudar({ situacao: s.toLowerCase() })}>
            {NOME_DO_FILTRO[s]} <span className={own.count}>{contagem[s]}</span>
          </ChipButton>
        ))}
      </ChipGroup>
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

/** "3 de 50 · 1 reservado": confirmados contra o limite, e quantos seguram vaga aguardando pagamento. */
function descreverUsos(c: CupomDoAdmin) {
  const base = c.limite_usos_total ? `${c.usos_confirmados} de ${c.limite_usos_total}` : plural(c.usos_confirmados, 'uso', 'usos');
  return c.usos_reservados ? `${base} · ${plural(c.usos_reservados, 'reservado', 'reservados')}` : base;
}

function Tabela({ itens, total, hoje, limpar }: { itens: CupomDoAdmin[]; total: number; hoje: string; limpar: () => void }) {
  const [excluindo, setExcluindo] = useState<CupomDoAdmin | null>(null);
  const location = useLocation();
  // O editor recebe os filtros atuais para o "voltar" devolver a mesma lista.
  const estado = { voltar: location.search };

  if (!itens.length) {
    return (
      <section className={styles.empty} aria-labelledby="sem-resultado">
        <p className={styles.help}>0 de {plural(total, 'cupom', 'cupons')}</p>
        <h2 id="sem-resultado" className={styles.emptyTitle}>
          404: nenhum cupom com esses filtros
        </h2>
        <p className={styles.muted}>Nenhum cupom combina com todos os filtros ativos. Tire um filtro ou procure por outra palavra.</p>
        <Button variant="secondary" onClick={limpar}>
          Limpar filtros
        </Button>
      </section>
    );
  }

  return (
    <>
      <p className={styles.help} role="status">
        Mostrando {itens.length} de {total} · mais recentes primeiro. Usos contam os pedidos pagos; reservado é o pedido que ainda aguarda pagamento.
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Cupons do cadastro</caption>
          <thead>
            <tr>
              <th scope="col">Cupom</th>
              <th scope="col">Desconto</th>
              <th scope="col">Situação</th>
              <th scope="col">Usos</th>
              <th scope="col">Validade</th>
              <th scope="col">
                <span className="visually-hidden">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {itens.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className={styles.eyebrow}>{c.descricao}</span>
                  <br />
                  <Link to={`/admin/cupons/${c.id}`} state={estado} className={`${styles.rowTitle} ${own.codigo}`}>
                    {c.codigo}
                  </Link>
                </td>
                <td>
                  <span className={own.desconto}>
                    <Icon name="tag" size={14} />
                    {descreverDesconto(c)}
                  </span>
                  <br />
                  <span className={styles.help}>
                    {c.aplicacao === 'AUTOMATICA' ? 'Automático · ' : ''}
                    {descreverEscopo(c)}
                  </span>
                </td>
                <td>
                  <SeloDaSituacao situacao={situacaoDoCupom(c, hoje)} />
                </td>
                <td className={styles.mono}>{descreverUsos(c)}</td>
                <td className={styles.help}>{descreverValidade(c)}</td>
                <td>
                  <AcoesDaLinha cupom={c} estado={estado} onExcluir={() => setExcluindo(c)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {excluindo && <DialogoDeExclusao cupom={excluindo} onClose={() => setExcluindo(null)} />}
    </>
  );
}

function useRecarregar() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: CHAVE_DOS_CUPONS });
    // O destaque aparece na página do produto: o catálogo confere de novo.
    void qc.invalidateQueries({ queryKey: ['catalogo'] });
  };
}

/** Na linha, "Editar" e o menu "⋯", como em Produtos. Excluir só aparece para cupom nunca usado (RN-069). */
function AcoesDaLinha({ cupom, estado, onExcluir }: { cupom: CupomDoAdmin; estado: { voltar: string }; onExcluir: () => void }) {
  const recarregar = useRecarregar();
  const desativar = useMutation({
    mutationFn: () => desativarCupom(cupom.id),
    onSuccess: (salvo) => {
      recarregar();
      notify.ok('Cupom desativado', { description: salvo.codigo });
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para desativar o cupom.' }),
  });
  const podeExcluir = cupom.usos_confirmados + cupom.usos_reservados === 0;
  const itens: ItemDoMenu[] = [
    ...(cupom.ativo ? [{ rotulo: 'Desativar', onSelect: () => desativar.mutate() }] : []),
    ...(podeExcluir ? [{ rotulo: 'Excluir…', onSelect: onExcluir, perigo: true, separadorAntes: cupom.ativo }] : []),
  ];

  return (
    <span className={own.acoes}>
      <Link to={`/admin/cupons/${cupom.id}`} state={estado} className={own.editar}>
        Editar<span className="visually-hidden"> {cupom.codigo}</span>
      </Link>
      {/* Sem nada a desativar nem a excluir, o menu ficaria vazio: só o Editar aparece. */}
      {itens.length > 0 && <MenuDeAcoes rotulo={`Mais ações para ${cupom.codigo}`} titulo={`Ações de ${cupom.codigo}`} itens={itens} />}
    </span>
  );
}

function DialogoDeExclusao({ cupom, onClose }: { cupom: CupomDoAdmin; onClose: () => void }) {
  const recarregar = useRecarregar();
  const remover = useMutation({
    mutationFn: () => excluirCupom(cupom.id),
    onSuccess: () => {
      recarregar();
      notify.ok('Cupom excluído', { description: cupom.codigo });
      onClose();
    },
    onError: (err) => notifyFromProblem(err, { title: 'Não deu para excluir o cupom.' }),
  });
  return (
    <Modal open onClose={onClose} title={`Excluir ${cupom.codigo}?`} description="O cupom nunca foi usado e sai do cadastro. Pedidos não são afetados.">
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={() => remover.mutate()} loading={remover.isPending}>
          Excluir cupom
        </Button>
      </div>
    </Modal>
  );
}

/** "Novo cupom" pergunta por onde começar: em branco ou de um modelo. Nada é salvo aqui. */
function NovoCupomModal({ onClose }: { onClose: () => void }) {
  const location = useLocation();
  const estado = { voltar: location.search };
  return (
    <Modal open onClose={onClose} title="Novo cupom" description="Comece em branco ou de um modelo. O editor abre preenchido e nada é salvo antes de você clicar em Salvar.">
      <ul className={own.modelos}>
        <li>
          <Link to="/admin/cupons/novo" state={estado} className={own.modelo} data-autofocus>
            <span className={own.modeloNome}>
              <Icon name="plus" size={16} />
              Em branco
            </span>
            <span className={styles.help}>Todos os campos do zero</span>
          </Link>
        </li>
        {MODELOS_DE_CUPOM.map((m) => (
          <li key={m.id}>
            <Link to={`/admin/cupons/novo?modelo=${m.id}`} state={estado} className={own.modelo}>
              <span className={own.modeloNome}>
                <Icon name="tag" size={16} />
                {m.nome}
              </span>
              <span className={styles.help}>{m.detalhe}</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className={styles.dialogActions}>
        <Button variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </Modal>
  );
}
