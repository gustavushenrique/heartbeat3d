import { useId, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { PedidoDoAdmin, ResumoDosPagamentos, StatusDoPedido } from '@/api/endpoints';
import { Badge, Button, CampoDeData, Icon, Modal, ProductVisual } from '@/components/ds';
import { notify, notifyFromProblem } from '@/components/Toast';
import { useEmbalagens, useEtiquetaDoPedido, useGerarEtiqueta, useLinkDaEtiqueta } from '@/features/admin/envio/consultas';
import { useImpressaoDoItem } from '@/features/admin/producao/consultas';
import { useEstornar, useMudarStatus, useNovaPrevisao, usePagamentosDoPedido, usePedidoDoAdmin } from '@/features/admin/pedidos/consultas';
import { Alert } from '@/features/admin/produtos/pecas';
import { dataCurta, diaPorExtenso, hojeEmBrasilia } from '@/lib/datas';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { formatMoney } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { AdminHeader } from '@/layouts/AdminHeader';
import styles from '@/features/admin/produtos/admin.module.css';
import own from './AdminPedidoPage.module.css';

/**
 * O texto do botão de cada ação do admin (RN-077). O cancelamento abre a confirmação. A impressão não
 * tem botão: começa quando a primeira peça é marcada como impressa (RN-179).
 */
const ACAO: Partial<Record<StatusDoPedido, string>> = {
  AGUARDANDO_POSTAGEM: 'Gerar etiqueta…',
  AGUARDANDO_RETIRADA: 'Pronto para retirada',
  ENTREGUE: 'Marcar como entregue',
  CANCELADO: 'Cancelar pedido…',
};
/** Os status em que o pedido de entrega tem ou terá etiqueta (RN-162). */
const COM_ETIQUETA: StatusDoPedido[] = ['IMPRIMINDO', 'AGUARDANDO_POSTAGEM', 'ENVIADO', 'ENTREGUE'];
const NOME_DO_EVENTO: Record<string, string> = { GERADA: 'Etiqueta gerada', POSTADA: 'Postado', ENTREGUE: 'Entregue' };
const NAO_ENVIADO: StatusDoPedido[] = ['PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM'];
const formatarCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
const formatarTelefone = (t: string) => t.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');

export function AdminPedidoPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const voltar = `/admin/pedidos${(location.state as { voltar?: string } | null)?.voltar ?? ''}`;
  const pedido = usePedidoDoAdmin(id);

  if (pedido.isError || pedido.isPending) {
    const naoExiste = pedido.error instanceof ApiError && pedido.error.status === 404;
    return (
      <main className={styles.page}>
        <Link to={voltar} className={own.voltar}>
          ← Pedidos
        </Link>
        <p className={styles.muted} role={pedido.isError ? 'alert' : undefined}>
          {pedido.isPending ? 'Carregando…' : naoExiste ? 'Pedido não encontrado.' : 'Não foi possível carregar o pedido.'}
        </p>
      </main>
    );
  }
  return <Detalhe pedido={pedido.data} voltar={voltar} />;
}

function Detalhe({ pedido: p, voltar }: { pedido: PedidoDoAdmin; voltar: string }) {
  const { map } = usePaletteMap();
  const pagamentos = usePagamentosDoPedido(p.id);
  const mudar = useMudarStatus(p.id);
  const [cancelando, setCancelando] = useState(false);
  const [prevendo, setPrevendo] = useState(false);
  const [estornando, setEstornando] = useState(false);
  const [etiquetando, setEtiquetando] = useState(false);
  const previsao = p.nova_previsao_envio_em ?? p.envio_previsto_em;
  const entregaEm = p.entrega;

  function executar(status: StatusDoPedido) {
    if (status === 'CANCELADO') return setCancelando(true);
    if (status === 'AGUARDANDO_POSTAGEM') return setEtiquetando(true);
    // RN-164: pronto para retirada manda o e-mail para o cliente combinar o local.
    const descricao = status === 'AGUARDANDO_RETIRADA' ? 'O cliente recebeu o e-mail para combinar a retirada pelo WhatsApp.' : undefined;
    mudar.mutate(
      { status, observacao: '' },
      {
        onSuccess: (r) => notify.ok('Status atualizado', { description: descricao ?? `${r.numero_exibido} · ${ACAO[status]?.toLowerCase()}` }),
        onError: (e) => notifyFromProblem(e),
      },
    );
  }

  return (
    <main className={styles.page}>
      <Link to={voltar} className={own.voltar}>
        ← Pedidos
      </Link>
      <AdminHeader eyebrow={`pedido de ${dataCurta(p.criado_em)}`} title={`Pedido ${p.numero_exibido}`}>
        {NAO_ENVIADO.includes(p.status) && (
          <Button variant="secondary" onClick={() => setPrevendo(true)}>
            <Icon name="calendar" size={18} /> Nova previsão
          </Button>
        )}
        {p.acoes.map((s) => (
          <Button key={s} variant={s === 'CANCELADO' ? 'ghost' : 'primary'} onClick={() => executar(s)} loading={mudar.isPending && mudar.variables?.status === s}>
            {s === 'CANCELADO' ? <span className={own.perigo}>{ACAO[s]}</span> : ACAO[s]}
          </Button>
        ))}
      </AdminHeader>

      <div className={own.selos}>
        <StatusDoPedidoBadge status={p.status} />
        {p.atrasado && (
          <Badge tone="danger" icon="alert">
            Atrasado
          </Badge>
        )}
        {p.presente && <Badge tone="marinho">Presente</Badge>}
        {p.cpf_em_outra_conta && (
          <Badge tone="warn" icon="alert">
            CPF já cadastrado em outra conta
          </Badge>
        )}
      </div>

      {p.contestacoes.length > 0 && (
        <Alert tone="danger" role="alert">
          <strong>Pagamento contestado no gateway.</strong>{' '}
          {p.contestacoes.map((c) => `${c.contestacao_id}, aberta em ${dataCurta(c.aberta_em)}`).join(' · ')}. Responda pelo painel do Mercado Pago antes de enviar.
        </Alert>
      )}

      <div className={own.colunas}>
        <section className={styles.panel} aria-labelledby="itens">
          <div className={own.cabecalhoDosItens}>
            <h2 id="itens" className={styles.h2}>
              Itens
            </h2>
            {p.impressao_aberta && (
              <span className={styles.help} role="status">
                {p.pecas_por_imprimir > 0 ? `faltam ${p.pecas_por_imprimir} peça${p.pecas_por_imprimir === 1 ? '' : 's'}` : 'tudo impresso'}
              </span>
            )}
          </div>
          {p.status === 'IMPRIMINDO' && p.pecas_por_imprimir > 0 && (
            <p className={styles.help}>{p.frete.servico === 'RETIRADA' ? 'A retirada fica pronta' : 'A etiqueta pode ser gerada'} quando todas as peças estiverem marcadas como impressas.</p>
          )}
          <ul className={own.itens}>
            {p.itens.map((i) => {
              const cores = i.placa
                ? { name: '', base: i.placa.cor_base, text: i.placa.cor_texto, accent: i.placa.cor_destaque, highlight: i.placa.cor_destaque }
                : coresDoSlug(map, i.paleta);
              const linhas = i.placa ? (i.placa.linhas.length ? i.placa.linhas : i.linhas_previa) : i.texto_personalizado ? [...i.linhas_previa.slice(0, -1), i.texto_personalizado] : i.linhas_previa;
              return (
                <li key={i.id} className={own.item}>
                  <span className={own.miniatura}>
                    <ProductVisual bare size="sm" palette={cores} lines={linhas} texture={i.placa?.acabamento} />
                  </span>
                  <span className={own.itemTexto}>
                    <strong>
                      {i.quantidade}× {i.titulo}
                    </strong>
                    <span className={styles.help}>{[i.descricao, i.paleta && map.get(i.paleta)?.nome, i.acabamento].filter(Boolean).join(' · ')}</span>
                    {i.texto_personalizado && <code className={own.texto}>{i.texto_personalizado.replaceAll('\n', ' / ')}</code>}
                    {i.pecas.length > 0 && <span className={styles.help}>{i.pecas.map((x) => `${x.quantidade}× ${x.titulo}`).join(' · ')}</span>}
                    <ImpressaoDoItem pedido={p} itemId={i.id} titulo={i.titulo} />
                  </span>
                  <span className={styles.mono}>{formatMoney(i.total_centavos - i.desconto_centavos)}</span>
                </li>
              );
            })}
          </ul>
          {p.presente?.mensagem && <p className={own.mensagem}>Cartão: “{p.presente.mensagem}”</p>}
        </section>

        <div className={own.lateral}>
          <section className={styles.panel} aria-labelledby="cliente">
            <h2 id="cliente" className={styles.h2}>
              Cliente
            </h2>
            <dl className={own.dados}>
              <dt>Nome</dt>
              <dd>{p.cliente.nome}</dd>
              <dt>E-mail</dt>
              <dd>{p.cliente.email}</dd>
              <dt>CPF</dt>
              <dd className={styles.mono}>{formatarCpf(p.cliente_cpf)}</dd>
              <dt>WhatsApp</dt>
              <dd>
                <a href={`https://wa.me/55${p.cliente_telefone}`} target="_blank" rel="noreferrer">
                  {formatarTelefone(p.cliente_telefone)}
                </a>
              </dd>
            </dl>
          </section>

          <section className={styles.panel} aria-labelledby="entrega">
            <h2 id="entrega" className={styles.h2}>
              Entrega
            </h2>
            <dl className={own.dados}>
              <dt>Frete</dt>
              <dd>
                {p.frete.transportadora ? `${p.frete.nome} · ${p.frete.transportadora}` : p.frete.nome} · {p.frete_centavos === 0 ? 'grátis' : formatMoney(p.frete_centavos)}
              </dd>
              {entregaEm && (
                <>
                  <dt>Endereço</dt>
                  <dd>
                    {entregaEm.destinatario} · {entregaEm.logradouro}, {entregaEm.numero}
                    {entregaEm.complemento ? ` · ${entregaEm.complemento}` : ''} · {entregaEm.bairro} · {entregaEm.cidade}/{entregaEm.uf} · {entregaEm.cep}
                  </dd>
                </>
              )}
              <dt>Envio previsto</dt>
              <dd>
                {previsao ? diaPorExtenso(previsao) : 'depois do pagamento'}
                {p.nova_previsao_envio_em && p.envio_previsto_em && <span className={styles.help}> (era {diaPorExtenso(p.envio_previsto_em)})</span>}
              </dd>
            </dl>
            {p.frete.servico !== 'RETIRADA' && COM_ETIQUETA.includes(p.status) && <EtiquetaDoPedido pedido={p} />}
          </section>

          <Pagamento pedido={p} resumo={pagamentos.data} carregando={pagamentos.isPending} onEstornar={() => setEstornando(true)} />
        </div>
      </div>

      <section className={styles.panel} aria-labelledby="historico">
        <h2 id="historico" className={styles.h2}>
          Histórico
        </h2>
        <ol className={own.historico}>
          {[...p.historico].reverse().map((h, n) => (
            <li key={`${h.criado_em}-${n}`}>
              <span className={styles.mono}>{dataCurta(h.criado_em)}</span>
              <span>
                {h.status_anterior !== h.status_novo && <StatusDoPedidoBadge status={h.status_novo as StatusDoPedido} />} {h.observacao}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {cancelando && <DialogoDeCancelamento pedido={p} onClose={() => setCancelando(false)} />}
      {prevendo && <DialogoDePrevisao pedido={p} onClose={() => setPrevendo(false)} />}
      {estornando && pagamentos.data && <DialogoDeEstorno pedido={p} resumo={pagamentos.data} onClose={() => setEstornando(false)} />}
      {etiquetando && <DialogoDeEtiqueta pedido={p} onClose={() => setEtiquetando(false)} />}
    </main>
  );
}

/**
 * O andamento de um item (RN-179): enquanto a impressão está aberta, uma caixa marca e desmarca; depois,
 * só a data em que saiu da impressora. Quem decide se pode mudar é o servidor.
 */
function ImpressaoDoItem({ pedido: p, itemId, titulo }: { pedido: PedidoDoAdmin; itemId: string; titulo: string }) {
  const impressao = useImpressaoDoItem();
  const impressoEm = p.impressao.find((x) => x.item_id === itemId)?.impresso_em ?? null;
  if (!p.impressao_aberta) {
    return impressoEm ? <span className={styles.help}>Impressa em {dataCurta(impressoEm)}</span> : null;
  }
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        checked={!!impressoEm}
        disabled={impressao.isPending}
        onChange={(e) =>
          impressao.mutate(
            { pedidoId: p.id, itemId, impresso: e.target.checked },
            { onError: (err) => notifyFromProblem(err, { title: 'Não deu para mudar o andamento da impressão.' }) },
          )
        }
      />{' '}
      Impressa<span className="visually-hidden"> · {titulo}</span>
    </label>
  );
}

/**
 * A etiqueta no painel de entrega (RN-162, RN-163): a situação da compra no Melhor Envio, o rastreio,
 * o custo e o PDF, e os eventos que o worker grava.
 */
function EtiquetaDoPedido({ pedido: p }: { pedido: PedidoDoAdmin }) {
  const dados = useEtiquetaDoPedido(p.id, true);
  const e = dados.data?.etiqueta;
  const link = useLinkDaEtiqueta(p.id, e?.situacao === 'GERADA');
  if (!e) return null;
  return (
    <div className={own.etiqueta}>
      <h3 className={styles.h3}>Etiqueta</h3>
      {e.situacao === 'NO_CARRINHO' && <Alert tone="warn">No carrinho do Melhor Envio, sem pagamento. Inclua saldo no painel do Melhor Envio e gere de novo.</Alert>}
      {e.situacao === 'PAGA' && <Alert tone="info">Paga. O Melhor Envio está gerando a etiqueta, e ela aparece aqui sozinha em alguns minutos.</Alert>}
      <dl className={own.dados}>
        {e.codigo_rastreio && (
          <>
            <dt>Rastreio</dt>
            <dd className={styles.mono}>
              {e.link_rastreio ? (
                <a href={e.link_rastreio} target="_blank" rel="noreferrer">
                  {e.codigo_rastreio}
                </a>
              ) : (
                e.codigo_rastreio
              )}
            </dd>
          </>
        )}
        <dt>Caixa</dt>
        <dd>
          {e.embalagem_nome} · {e.largura_mm} × {e.altura_mm} × {e.profundidade_mm} mm · {e.peso_total_g} g
        </dd>
        {e.custo_centavos != null && (
          <>
            <dt>Custo</dt>
            <dd className={styles.mono}>{formatMoney(e.custo_centavos)}</dd>
          </>
        )}
      </dl>
      {link.data && (
        <a className={own.botaoLink} href={link.data.url} target="_blank" rel="noreferrer">
          <Icon name="printer" size={18} /> Imprimir etiqueta
        </a>
      )}
      {!!p.rastreio?.eventos.length && (
        <ol className={own.historico}>
          {[...p.rastreio.eventos].reverse().map((ev) => (
            <li key={ev.evento}>
              <span className={styles.mono}>{dataCurta(ev.ocorrido_em)}</span>
              <span>{NOME_DO_EVENTO[ev.evento] ?? ev.evento}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Gerar a etiqueta (RN-177): o admin escolhe a caixa e informa o peso do conteúdo, já com plástico
 * bolha e brindes. A soma dos pesos cadastrados dos itens aparece só como referência, e o peso da
 * caixa vazia entra na conta.
 */
function DialogoDeEtiqueta({ pedido: p, onClose }: { pedido: PedidoDoAdmin; onClose: () => void }) {
  const uid = useId();
  const embalagens = useEmbalagens();
  const dados = useEtiquetaDoPedido(p.id, true);
  const gerar = useGerarEtiqueta(p.id);
  const anterior = dados.data?.etiqueta;
  const [caixaId, setCaixaId] = useState('');
  const [peso, setPeso] = useState(0);
  const lista = embalagens.data ?? [];
  const caixa = lista.find((c) => c.id === caixaId);
  const codigo = gerar.error instanceof ApiError ? gerar.error.code : undefined;
  const campos = gerar.error instanceof ApiError ? gerar.error.fieldErrors : {};

  let aviso: ReactNode = null;
  if (codigo === 'ERR_SALDO_INSUFICIENTE') aviso = <Alert tone="danger" role="alert">Sem saldo no Melhor Envio. Inclua saldo no painel do Melhor Envio e gere de novo: a compra continua de onde parou.</Alert>;
  else if (codigo === 'ERR_REMETENTE_INCOMPLETO')
    aviso = (
      <Alert tone="danger" role="alert">
        Falta o remetente. Preencha em <Link to="/admin/configuracao">Configurações da loja</Link> e volte aqui.
      </Alert>
    );
  else if (anterior?.situacao === 'NO_CARRINHO') aviso = <Alert tone="warn">A última tentativa ficou no carrinho do Melhor Envio, sem pagamento. Trocar a caixa ou o peso refaz o envio.</Alert>;

  return (
    <Modal open onClose={onClose} title={`Etiqueta do pedido ${p.numero_exibido}`} description={`${p.frete.nome}${p.frete.transportadora ? ` · ${p.frete.transportadora}` : ''}, comprada com o saldo do Melhor Envio.`}>
      <form
        className={own.formularioDoDialogo}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          gerar.mutate(
            { embalagem_id: caixaId, peso_conteudo_g: peso },
            {
              onSuccess: (r) => {
                notify.ok('Etiqueta gerada', { description: `${r.numero_exibido} aguarda a postagem.` });
                onClose();
              },
              onError: (err) => {
                if (err instanceof ApiError && err.code === 'ERR_ETIQUETA_EM_GERACAO') {
                  notify.accepted('Etiqueta paga', { description: 'O Melhor Envio está gerando. Ela aparece no pedido em alguns minutos.' });
                  onClose();
                } else if (!(err instanceof ApiError && (err.code === 'ERR_SALDO_INSUFICIENTE' || err.code === 'ERR_REMETENTE_INCOMPLETO' || err.code === 'ERR_VALIDACAO'))) {
                  notifyFromProblem(err, { title: 'Não deu para gerar a etiqueta.' });
                }
              },
            },
          );
        }}
      >
        {aviso}
        {embalagens.data && lista.length === 0 ? (
          <Alert tone="warn">
            Nenhuma embalagem cadastrada. Cadastre as caixas em <Link to="/admin/configuracao">Configurações da loja</Link>.
          </Alert>
        ) : (
          <div className={styles.field}>
            <label htmlFor={`${uid}-caixa`} className={styles.label}>
              Caixa
            </label>
            <select
              id={`${uid}-caixa`}
              className={styles.input}
              value={caixaId}
              onChange={(ev) => setCaixaId(ev.target.value)}
              aria-invalid={campos.embalagem_id ? true : undefined}
              aria-describedby={campos.embalagem_id ? `${uid}-caixa-erro` : undefined}
            >
              <option value="">Escolha a caixa</option>
              {lista.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} · {c.largura_mm} × {c.altura_mm} × {c.profundidade_mm} mm
                </option>
              ))}
            </select>
            {campos.embalagem_id && (
              <span id={`${uid}-caixa-erro`} className={styles.err}>
                {campos.embalagem_id[0]}
              </span>
            )}
          </div>
        )}
        <div className={styles.field}>
          <label htmlFor={`${uid}-peso`} className={styles.label}>
            Peso do conteúdo
          </label>
          <span className={styles.affix}>
            <input
              id={`${uid}-peso`}
              type="number"
              min={1}
              step={1}
              className={`${styles.input} ${styles.mono}`}
              value={peso || ''}
              onChange={(ev) => setPeso(ev.target.value === '' ? 0 : Math.max(0, Math.floor(Number(ev.target.value))))}
              aria-invalid={campos.peso_conteudo_g ? true : undefined}
              aria-describedby={`${uid}-peso-dica`}
            />
            <span>g</span>
          </span>
          <span id={`${uid}-peso-dica`} className={campos.peso_conteudo_g ? styles.err : styles.help}>
            {campos.peso_conteudo_g?.[0] ?? `Pese as peças com o plástico bolha e os brindes. Pelo cadastro, os itens somam ${dados.data ? `${dados.data.peso_dos_itens_g} g` : '…'}.`}
          </span>
        </div>
        <dl className={own.dados}>
          <dt>Conteúdo</dt>
          <dd className={styles.mono}>{peso ? `${peso} g` : '—'}</dd>
          <dt>Caixa vazia</dt>
          <dd className={styles.mono}>{caixa ? `${caixa.peso_g} g` : '—'}</dd>
          <dt>Na etiqueta</dt>
          <dd className={styles.mono}>
            <strong>{peso && caixa ? `${peso + caixa.peso_g} g` : '—'}</strong>
          </dd>
        </dl>
        <div className={own.acoesDoDialogo}>
          <Button variant="ghost" onClick={onClose}>
            Voltar
          </Button>
          <Button type="submit" loading={gerar.isPending} disabled={!caixaId || !peso}>
            Gerar etiqueta
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Pagamento({ pedido: p, resumo, carregando, onEstornar }: { pedido: PedidoDoAdmin; resumo?: ResumoDosPagamentos; carregando: boolean; onEstornar: () => void }) {
  const aprovado = resumo?.pagamentos.find((x) => x.situacao === 'APROVADO' || x.situacao === 'ESTORNADO_PARCIAL' || x.situacao === 'ESTORNADO');
  return (
    <section className={styles.panel} aria-labelledby="pagamento">
      <h2 id="pagamento" className={styles.h2}>
        Pagamento
      </h2>
      <dl className={own.dados}>
        <dt>Total</dt>
        <dd className={styles.mono}>{formatMoney(p.total_centavos)}</dd>
        {p.desconto_centavos > 0 && (
          <>
            <dt>Cupom {p.cupom_codigo}</dt>
            <dd className={styles.mono}>− {formatMoney(p.desconto_centavos)}</dd>
          </>
        )}
        {p.desconto_pagamento_centavos > 0 && (
          <>
            <dt>Desconto do Pix</dt>
            <dd className={styles.mono}>− {formatMoney(p.desconto_pagamento_centavos)}</dd>
          </>
        )}
        <dt>Forma</dt>
        <dd>
          {p.forma_pagamento === 'PIX' ? 'Pix' : 'Cartão'}
          {aprovado?.parcelas ? ` em ${aprovado.parcelas}x` : ''} · {carregando ? '…' : (aprovado?.situacao.toLowerCase().replace('_', ' ') ?? 'sem pagamento aprovado')}
        </dd>
        {aprovado?.taxa_centavos != null && (
          <>
            <dt>Taxa do gateway</dt>
            <dd className={styles.mono}>
              {formatMoney(aprovado.taxa_centavos)} · líquido {formatMoney(aprovado.liquido_centavos ?? 0)}
            </dd>
          </>
        )}
      </dl>
      {!!resumo?.estornos.length && (
        <>
          <h3 className={styles.h3}>Estornos</h3>
          <ul className={own.estornos}>
            {resumo.estornos.map((e) => (
              <li key={e.id}>
                <span className={styles.mono}>{formatMoney(e.valor_centavos)}</span>
                <span>
                  {e.motivo} <span className={styles.help}>· {e.situacao === 'FALHOU' ? 'recusado pelo gateway' : e.situacao === 'MANUAL' ? 'manual' : e.origem.toLowerCase()}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!!resumo && resumo.valor_estornavel_centavos > 0 && (
        <Button variant="secondary" onClick={onEstornar}>
          Estornar…
        </Button>
      )}
    </section>
  );
}

function DialogoDeCancelamento({ pedido: p, onClose }: { pedido: PedidoDoAdmin; onClose: () => void }) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const mudar = useMudarStatus(p.id);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Cancelar o pedido ${p.numero_exibido}?`}
      description={`${formatMoney(p.total_centavos)} voltam para o cliente pelo mesmo meio do pagamento, frete inclusive, e o cupom volta a valer. O cliente recebe um e-mail com o motivo.`}
    >
      <label htmlFor={id} className={styles.label}>
        Motivo (vai no e-mail)
      </label>
      <textarea id={id} className={`${styles.input} ${own.areaDeTexto}`} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={mudar.isPending}
          onClick={() =>
            mudar.mutate(
              { status: 'CANCELADO', observacao: motivo.trim() },
              {
                onSuccess: () => {
                  notify.ok('Pedido cancelado', { description: 'O estorno foi pedido ao gateway, e o cliente foi avisado.' });
                  onClose();
                },
                onError: (e) => notifyFromProblem(e, { title: 'Não deu para cancelar o pedido.' }),
              },
            )
          }
        >
          Cancelar pedido
        </Button>
      </div>
    </Modal>
  );
}

function DialogoDePrevisao({ pedido: p, onClose }: { pedido: PedidoDoAdmin; onClose: () => void }) {
  const id = useId();
  const hoje = hojeEmBrasilia();
  const [data, setData] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const prever = useNovaPrevisao(p.id);
  const erro = prever.error instanceof ApiError ? prever.error.fieldErrors.data?.[0] : undefined;
  return (
    <Modal open onClose={onClose} title="Nova previsão de envio" description="O cliente recebe um e-mail com a nova data e a vê na página do pedido, no lugar do aviso de atraso.">
      <CampoDeData label="Nova data de envio" value={data} onChange={setData} min={hoje} obrigatorio error={erro} />
      <label htmlFor={id} className={styles.label}>
        Motivo (opcional, vai no e-mail)
      </label>
      <textarea id={id} className={`${styles.input} ${own.areaDeTexto}`} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={prever.isPending}
          onClick={() =>
            prever.mutate(
              { data, motivo: motivo.trim() },
              {
                onSuccess: () => {
                  notify.ok('Nova previsão registrada', { description: `Envio previsto para ${diaPorExtenso(data)}. O cliente foi avisado.` });
                  onClose();
                },
              },
            )
          }
        >
          Salvar previsão
        </Button>
      </div>
    </Modal>
  );
}

/**
 * O estorno pelo admin (RN-083): total ou parcial, nunca acima do que resta. A sugestão por item é
 * o que o cliente pagou por ele, já sem o cupom e o Pix. "Já devolvi por fora" registra o estorno
 * manual, com o comprovante.
 */
function DialogoDeEstorno({ pedido: p, resumo, onClose }: { pedido: PedidoDoAdmin; resumo: ResumoDosPagamentos; onClose: () => void }) {
  const uid = useId();
  const [chave] = useState(() => crypto.randomUUID());
  const [valor, setValor] = useState(resumo.valor_estornavel_centavos);
  const [incluiFrete, setIncluiFrete] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [manual, setManual] = useState(false);
  const [comprovante, setComprovante] = useState('');
  const estornar = useEstornar(p.id);
  const campos = estornar.error instanceof ApiError ? estornar.error.fieldErrors : {};

  return (
    <Modal open onClose={onClose} title={`Estornar o pedido ${p.numero_exibido}`} description={`Ainda cabe devolver ${formatMoney(resumo.valor_estornavel_centavos)}. O status do pedido não muda.`} size="lg">
      <div className={own.sugestoes}>
        <span className={styles.label}>Sugestões</span>
        <Button variant="secondary" size="sm" onClick={() => setValor(resumo.valor_estornavel_centavos)}>
          Tudo · {formatMoney(resumo.valor_estornavel_centavos)}
        </Button>
        {resumo.sugestao_por_item.map((s) => (
          <Button key={s.item_id} variant="secondary" size="sm" onClick={() => setValor(Math.min(s.valor_pago_centavos, resumo.valor_estornavel_centavos))}>
            {s.titulo} · {formatMoney(s.valor_pago_centavos)}
          </Button>
        ))}
      </div>
      <label htmlFor={`${uid}-valor`} className={styles.label}>
        Valor a devolver
      </label>
      <span className={styles.affix}>
        <span>R$</span>
        <input
          id={`${uid}-valor`}
          type="number"
          min={0.01}
          step="0.01"
          className={`${styles.input} ${styles.mono}`}
          value={valor ? valor / 100 : ''}
          onChange={(e) => setValor(e.target.value === '' ? 0 : Math.round(Number(e.target.value) * 100))}
          aria-invalid={campos.valor_centavos ? true : undefined}
          aria-describedby={campos.valor_centavos ? `${uid}-valor-erro` : undefined}
        />
      </span>
      {campos.valor_centavos && (
        <span id={`${uid}-valor-erro`} className={styles.err}>
          {campos.valor_centavos[0]}
        </span>
      )}
      <label className={styles.check}>
        <input type="checkbox" checked={incluiFrete} onChange={(e) => setIncluiFrete(e.target.checked)} /> Inclui o frete ({formatMoney(p.frete_centavos)})
      </label>
      <label htmlFor={`${uid}-motivo`} className={styles.label}>
        Motivo
      </label>
      <textarea
        id={`${uid}-motivo`}
        className={`${styles.input} ${own.areaDeTexto}`}
        maxLength={500}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        aria-invalid={campos.motivo ? true : undefined}
      />
      {campos.motivo && <span className={styles.err}>{campos.motivo[0]}</span>}
      <label className={styles.check}>
        <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Já devolvi por fora (estorno manual)
      </label>
      {manual && (
        <>
          <label htmlFor={`${uid}-comprovante`} className={styles.label}>
            Como foi devolvido
          </label>
          <textarea id={`${uid}-comprovante`} className={`${styles.input} ${own.areaDeTexto}`} maxLength={500} value={comprovante} onChange={(e) => setComprovante(e.target.value)} placeholder="Ex.: Pix pelo banco em 22/11, comprovante 1234" />
          {campos.comprovante && <span className={styles.err}>{campos.comprovante[0]}</span>}
        </>
      )}
      <div className={own.acoesDoDialogo}>
        <Button variant="ghost" onClick={onClose}>
          Voltar
        </Button>
        <Button
          loading={estornar.isPending}
          disabled={!valor}
          onClick={() =>
            estornar.mutate(
              { chave, valor_centavos: valor, inclui_frete: incluiFrete, motivo: motivo.trim(), ...(manual ? { comprovante: comprovante.trim() } : {}) },
              {
                onSuccess: (e) => {
                  if (e.situacao === 'FALHOU') {
                    notify({ code: 'ERR', title: 'O gateway recusou o estorno', description: 'Devolva por fora e registre como estorno manual.' });
                  } else {
                    notify.ok('Estorno registrado', { description: `${formatMoney(e.valor_centavos)} · o cliente foi avisado.` });
                  }
                  onClose();
                },
              },
            )
          }
        >
          {manual ? 'Registrar estorno manual' : `Estornar ${formatMoney(valor)}`}
        </Button>
      </div>
    </Modal>
  );
}
