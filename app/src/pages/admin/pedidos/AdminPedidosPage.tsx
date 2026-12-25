import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { PedidoNaListaDoAdmin, StatusDoPedido } from '@/api/endpoints';
import { Badge, Button, ButtonLink, ChipButton, ChipGroup, Icon, Swatches, type IconName } from '@/components/ds';
import { useListaDePedidos } from '@/features/admin/pedidos/consultas';
import { dataCurta } from '@/lib/datas';
import { nomeDoStatus } from '@/features/pedidos/nomes';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminPedidosPage.module.css';

/** Os status que aparecem como chip, na ordem do caminho do pedido (RN-077). */
const STATUS_DOS_CHIPS: StatusDoPedido[] = [
  'AGUARDANDO_PAGAMENTO',
  'PAGO',
  'NA_FILA',
  'IMPRIMINDO',
  'AGUARDANDO_POSTAGEM',
  'AGUARDANDO_RETIRADA',
  'ENVIADO',
  'ENTREGUE',
  'CANCELADO',
];
const ehStatus = (v: string | null): v is StatusDoPedido => !!v && (STATUS_DOS_CHIPS as string[]).includes(v);

/** Os filtros vivem na query string, como nas outras listas: o link pode ser compartilhado e o voltar funciona. */
function useFiltro() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status');
  const filtro = {
    status: ehStatus(status) ? status : undefined,
    busca: params.get('busca') ?? '',
    atrasado: params.get('atrasado') === 'true',
    pagina: Math.max(1, Number(params.get('pagina')) || 1),
  };
  const mudar = (mudanca: Partial<Record<'status' | 'busca' | 'atrasado' | 'pagina', string | undefined>>) =>
    setParams(
      (atual) => {
        const proximo = new URLSearchParams(atual);
        // Mudar o filtro volta para a primeira página.
        if (!('pagina' in mudanca)) proximo.delete('pagina');
        for (const [k, v] of Object.entries(mudanca)) {
          if (v) proximo.set(k, v);
          else proximo.delete(k);
        }
        return proximo;
      },
      { replace: 'busca' in mudanca },
    );
  return [filtro, mudar] as const;
}

export function AdminPedidosPage() {
  const [filtro, mudar] = useFiltro();
  // A busca vai ao servidor depois de uma pausa na digitação, e não a cada tecla.
  const [busca, setBusca] = useState(filtro.busca);
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (busca.trim() !== filtro.busca) mudar({ busca: busca.trim() || undefined });
    }, 300);
    return () => window.clearTimeout(id);
  }, [busca, filtro.busca, mudar]);

  const lista = useListaDePedidos({ status: filtro.status, busca: filtro.busca, atrasado: filtro.atrasado, pagina: filtro.pagina });
  const dados = lista.data;
  const contagens = dados?.contagens;
  const por = (s: StatusDoPedido) => contagens?.por_status[s] ?? 0;

  const indicadores: { rotulo: string; valor: number; icone: IconName; tom: string; dica: string }[] = [
    { rotulo: 'A produzir', valor: por('PAGO') + por('NA_FILA'), icone: 'box', tom: own.kInk!, dica: 'pagos e na fila' },
    { rotulo: 'Imprimindo', valor: por('IMPRIMINDO'), icone: 'clock', tom: own.kWarn!, dica: 'na impressora agora' },
    { rotulo: 'Atrasados', valor: contagens?.atrasados ?? 0, icone: 'alert', tom: own.kDanger!, dica: 'previsão de envio vencida' },
    { rotulo: 'Enviados', valor: por('ENVIADO'), icone: 'truck', tom: own.kVerde!, dica: 'a caminho do cliente' },
  ];

  return (
    <main className={styles.page}>
      <AdminHeader eyebrow="vendas" title="Pedidos" lead="Os pedidos da loja, do mais novo ao mais antigo. O status anda pelo pagamento, pela impressão, pelas ações daqui e pelo envio.">
        {/* Atalho para a fila de impressão (RN-090): o próximo lote é o do pagamento mais antigo. */}
        <ButtonLink to="/admin/producao" variant="secondary">
          <Icon name="printer" size={18} /> Próximo lote
        </ButtonLink>
      </AdminHeader>

      <ul className={own.kpis} aria-label="Indicadores">
        {indicadores.map((k) => (
          <li key={k.rotulo} className={own.kpi}>
            <span className={own.kpiHead}>
              <span className={k.tom}>
                <Icon name={k.icone} size={18} />
              </span>
              <span className="eyebrow">{k.rotulo}</span>
            </span>
            <span className={`${own.kpiValue} ${k.tom}`}>{dados ? k.valor : '–'}</span>
            <span className={own.kpiHint}>{k.dica}</span>
          </li>
        ))}
      </ul>

      <section className={styles.panel} aria-label="Filtros">
        <div className={`${styles.field} ${own.busca}`}>
          <BuscaDePedido valor={busca} onChange={setBusca} />
        </div>
        <ChipGroup label="Filtrar por status">
          <ChipButton active={!filtro.status && !filtro.atrasado} onClick={() => mudar({ status: undefined, atrasado: undefined })}>
            Todos <span className={own.count}>{contagens?.total ?? 0}</span>
          </ChipButton>
          <ChipButton active={filtro.atrasado} onClick={() => mudar({ atrasado: filtro.atrasado ? undefined : 'true', status: undefined })}>
            Atrasados <span className={own.count}>{contagens?.atrasados ?? 0}</span>
          </ChipButton>
          {STATUS_DOS_CHIPS.filter((s) => por(s) > 0 || filtro.status === s).map((s) => (
            <ChipButton key={s} active={filtro.status === s} onClick={() => mudar({ status: s, atrasado: undefined })}>
              {nomeDoStatus[s]} <span className={own.count}>{por(s)}</span>
            </ChipButton>
          ))}
        </ChipGroup>
      </section>

      {!dados ? (
        <p className={styles.muted} role={lista.isError ? 'alert' : undefined}>
          {lista.isError ? 'Não foi possível carregar os pedidos.' : 'Carregando…'}
        </p>
      ) : dados.itens.length === 0 ? (
        <section className={styles.empty} aria-labelledby="sem-pedidos">
          <h2 id="sem-pedidos" className={styles.emptyTitle}>
            {contagens?.total ? '404: nenhum pedido com esses filtros' : 'pedidos.length === 0'}
          </h2>
          <p className={styles.muted}>{contagens?.total ? 'Tire um filtro ou procure por outro número, nome ou e-mail.' : 'Nenhum pedido ainda. Eles aparecem aqui assim que alguém finaliza uma compra.'}</p>
          {!!contagens?.total && (
            <Button
              variant="secondary"
              onClick={() => {
                setBusca('');
                mudar({ status: undefined, atrasado: undefined, busca: undefined });
              }}
            >
              Limpar filtros
            </Button>
          )}
        </section>
      ) : (
        <Tabela itens={dados.itens} total={dados.total} pagina={dados.pagina} porPagina={dados.por_pagina} mudarPagina={(p) => mudar({ pagina: String(p) })} />
      )}
    </main>
  );
}

function BuscaDePedido({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={styles.label}>
        Buscar pedido
      </label>
      <input id={id} type="search" className={styles.input} placeholder="Número, nome, e-mail ou texto da placa" value={valor} onChange={(e) => onChange(e.target.value)} />
    </>
  );
}

function Tabela({ itens, total, pagina, porPagina, mudarPagina }: { itens: PedidoNaListaDoAdmin[]; total: number; pagina: number; porPagina: number; mudarPagina: (p: number) => void }) {
  const { map } = usePaletteMap();
  const location = useLocation();
  // O detalhe recebe os filtros atuais para o "voltar" devolver a mesma lista.
  const estado = { voltar: location.search };
  const paginas = Math.max(1, Math.ceil(total / porPagina));

  return (
    <>
      <p className={styles.help} role="status">
        Mostrando {itens.length} de {total} · mais recentes primeiro.
      </p>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className="visually-hidden">Pedidos da loja</caption>
          <thead>
            <tr>
              <th scope="col">Pedido</th>
              <th scope="col">Cliente</th>
              <th scope="col">Itens</th>
              <th scope="col">Status</th>
              <th scope="col">Envio previsto</th>
              <th scope="col" className={own.direita}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {itens.map((p) => {
              const cores = p.placa ? { base: p.placa.cor_base, text: p.placa.cor_texto, accent: p.placa.cor_destaque } : coresDoSlug(map, p.paleta);
              return (
                <tr key={p.id}>
                  <td>
                    <Link to={`/admin/pedidos/${p.id}`} state={estado} className={`${styles.rowTitle} ${own.numero}`}>
                      {p.numero_exibido}
                    </Link>
                    <br />
                    <span className={styles.help}>{dataCurta(p.criado_em)}</span>
                  </td>
                  <td>
                    {p.cliente_nome}
                    {p.presente && (
                      <>
                        <br />
                        <span className={styles.help}>presente</span>
                      </>
                    )}
                  </td>
                  <td>
                    <span className={own.item}>
                      {cores && <Swatches palette={cores} size={12} />}
                      {p.primeiro_item}
                      {p.outros_itens > 0 && <span className={styles.help}> + {p.outros_itens}</span>}
                    </span>
                    <span className={styles.help}>{[p.acabamento, p.texto && `"${p.texto.replaceAll('\n', ' / ')}"`].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td>
                    <span className={own.selos}>
                      <StatusDoPedidoBadge status={p.status} />
                      {p.atrasado && (
                        <Badge tone="danger" icon="alert">
                          Atrasado
                        </Badge>
                      )}
                    </span>
                  </td>
                  <td className={styles.mono}>{p.previsao_de_envio ? dataCurta(p.previsao_de_envio) : '—'}</td>
                  <td className={`${styles.mono} ${own.direita}`}>
                    {formatMoney(p.total_centavos)}
                    <br />
                    <span className={styles.help}>{p.forma_pagamento === 'PIX' ? 'Pix' : 'cartão'}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {paginas > 1 && (
        <nav className={own.paginacao} aria-label="Páginas da lista">
          <Button variant="secondary" size="sm" disabled={pagina <= 1} onClick={() => mudarPagina(pagina - 1)}>
            Anterior
          </Button>
          <span className={styles.help}>
            Página {pagina} de {paginas}
          </span>
          <Button variant="secondary" size="sm" disabled={pagina >= paginas} onClick={() => mudarPagina(pagina + 1)}>
            Próxima
          </Button>
        </nav>
      )}
    </>
  );
}
