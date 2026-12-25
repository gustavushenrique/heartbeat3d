import { Link } from 'react-router-dom';
import type { ItemDoLote, Lote } from '@/api/endpoints';
import { Button } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useImpressaoDoItem, useLotesDeImpressao } from '@/features/admin/producao/consultas';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { dataCurta } from '@/lib/datas';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminProducaoPage.module.css';

/**
 * A fila de impressão (RN-090): os itens ainda não impressos, agrupados pelo servidor em lotes de
 * mesmas cores, acabamento e material, para imprimir junto sem trocar rolo nem placa. O primeiro
 * lote é o do pagamento mais antigo. Marcar um item como impresso (RN-179) o tira da fila.
 */
export function AdminProducaoPage() {
  const lotes = useLotesDeImpressao();
  const lista = lotes.data ?? [];
  const pecas = lista.reduce((s, l) => s + l.pecas, 0);

  return (
    <main className={styles.page}>
      <AdminHeader
        eyebrow="vendas"
        title="Fila de impressão"
        lead="Os itens pagos que ainda não saíram da impressora, juntos por cores, acabamento e material. Comece pelo primeiro lote: é o do pagamento mais antigo."
      />
      {!lotes.data ? (
        <p className={styles.muted} role={lotes.isError ? 'alert' : undefined}>
          {lotes.isError ? 'Não foi possível carregar a fila de impressão.' : 'Carregando…'}
        </p>
      ) : lista.length === 0 ? (
        <section className={styles.empty} aria-labelledby="fila-vazia">
          <h2 id="fila-vazia" className={styles.emptyTitle}>
            queue.length === 0
          </h2>
          <p className={styles.muted}>Nada para imprimir agora. Os itens entram aqui assim que o pagamento é aprovado.</p>
        </section>
      ) : (
        <>
          <p className={styles.help} role="status">
            {lista.length} lote{lista.length === 1 ? '' : 's'} · {pecas} peça{pecas === 1 ? '' : 's'} por imprimir.
          </p>
          <ol className={own.lotes}>
            {lista.map((l, n) => (
              <CartaoDoLote key={`${l.cores.rotulo}-${l.acabamento}-${l.material}`} lote={l} numero={n + 1} />
            ))}
          </ol>
        </>
      )}
    </main>
  );
}

function CartaoDoLote({ lote: l, numero }: { lote: Lote; numero: number }) {
  const id = `lote-${numero}`;
  return (
    <li>
      <section className={`${styles.panel} ${own.lote}`} aria-labelledby={id}>
        <header className={own.cabecalho}>
          <h2 id={id} className={styles.h2}>
            {numero === 1 ? 'Próximo lote' : `Lote ${numero}`} · {l.cores.rotulo}
          </h2>
          <span className={styles.help}>
            {[l.acabamento, l.material].filter(Boolean).join(' · ')} · {l.pecas} peça{l.pecas === 1 ? '' : 's'}
          </span>
        </header>
        <ul className={own.itens}>
          {l.itens.map((i) => (
            <ItemDoLoteLinha key={i.item_id} item={i} />
          ))}
        </ul>
      </section>
    </li>
  );
}

function ItemDoLoteLinha({ item: i }: { item: ItemDoLote }) {
  const impressao = useImpressaoDoItem();
  // O texto que vai na placa: o digitado pelo cliente ou, na placa montada, as linhas dela.
  const texto = i.placa ? (i.placa.linhas.length ? i.placa.linhas.join(' / ') : i.placa.frase) : i.texto_personalizado?.replaceAll('\n', ' / ');
  return (
    <li className={own.item}>
      <span className={own.itemTexto}>
        <strong>
          {i.quantidade}× {i.titulo}
        </strong>
        <span className={styles.help}>
          <Link to={`/admin/pedidos/${i.pedido_id}`}>{i.numero_exibido}</Link>
          {i.opcao_nome && ` · ${i.opcao_nome}`}
          {i.pago_em && ` · pago em ${dataCurta(i.pago_em)}`}
        </span>
        {texto && <code className={own.texto}>{texto}</code>}
      </span>
      <StatusDoPedidoBadge status={i.status_pedido} />
      <Button
        variant="secondary"
        size="sm"
        loading={impressao.isPending}
        aria-label={`Marcar ${i.titulo} do pedido ${i.numero_exibido} como impressa`}
        onClick={() =>
          impressao.mutate(
            { pedidoId: i.pedido_id, itemId: i.item_id, impresso: true },
            {
              onSuccess: (p) => notify.ok('Peça impressa', { description: p.pecas_por_imprimir > 0 ? `${p.numero_exibido} · faltam ${p.pecas_por_imprimir}` : `${p.numero_exibido} · tudo impresso` }),
              onError: (err) => notifyFromProblem(err, { title: 'Não deu para marcar a peça.' }),
            },
          )
        }
      >
        Impressa
      </Button>
    </li>
  );
}
