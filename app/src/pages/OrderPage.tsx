import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { corrigirTexto, type ItemDoPedido, type Pedido, type StatusDoPedido } from '@/api/endpoints';
import { queryKeys, usePedido } from '@/api/queries';
import { Badge, Button, ButtonLink, Icon, ProductVisual, TextField } from '@/components/ds';
import { notify } from '@/components/Toast';
import { useSession } from '@/features/account/session';
import { CancelarPedido } from '@/features/pagamento/CancelarPedido';
import { PagamentoDoPedido } from '@/features/pagamento/PagamentoDoPedido';
import { nomeDoStatus } from '@/features/pedidos/nomes';
import { StatusDoPedidoBadge } from '@/features/pedidos/status';
import { dataCurta, diaPorExtenso } from '@/lib/datas';
import { formatMoney, plural } from '@/lib/format';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { NotFoundPage } from './NotFoundPage';
import styles from './OrderPage.module.css';

// A linha do tempo que o cliente vê: a entrega e a retirada mudam o quarto passo (RN-077, RN-161).
const PASSOS_DA_ENTREGA: StatusDoPedido[] = ['PAGO', 'NA_FILA', 'IMPRIMINDO', 'ENVIADO', 'ENTREGUE'];
const PASSOS_DA_RETIRADA: StatusDoPedido[] = ['PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_RETIRADA', 'ENTREGUE'];

const DETALHE_DO_PASSO: Partial<Record<StatusDoPedido, string>> = {
  PAGO: 'Pagamento aprovado',
  NA_FILA: 'Aguardando impressão',
  IMPRIMINDO: 'Em 3D, camada por camada',
  ENVIADO: 'Com código de rastreio',
  AGUARDANDO_RETIRADA: 'Combinamos o local pelo WhatsApp',
  ENTREGUE: 'Na sua mão',
};

/** Em que passo o pedido está. A espera da postagem ainda conta como impressão terminada. */
function passoAtual(status: StatusDoPedido, passos: StatusDoPedido[]): number {
  if (status === 'AGUARDANDO_POSTAGEM') return passos.indexOf('IMPRIMINDO');
  return passos.indexOf(status);
}

const NOME_DO_PAGAMENTO: Record<Pedido['forma_pagamento'], string> = { PIX: 'Pix', CARTAO: 'Cartão de crédito' };

/** A situação do pagamento na linha do resumo (RN-081, RN-082, RN-087). */
function situacaoDoPagamento(p: Pedido): string {
  if (p.status === 'AGUARDANDO_PAGAMENTO') return 'aguardando';
  if (p.status === 'CANCELADO') return p.pago_em ? 'devolvido' : 'não pago';
  return 'aprovado';
}

export function OrderPage() {
  const { id = '' } = useParams();
  // O link do e-mail traz o token: quem comprou sem conta vê o pedido sem entrar (RN-078).
  const token = useSearchParams()[0].get('token') ?? undefined;
  const pedido = usePedido(id, token);

  if (pedido.isError) {
    if (pedido.error instanceof ApiError && pedido.error.status === 404) return <NotFoundPage />;
    return (
      <main className={`container ${styles.page}`}>
        <p role="alert">Não foi possível carregar o pedido.</p>
      </main>
    );
  }
  if (pedido.isPending) {
    return (
      <main className={`container ${styles.page}`} aria-busy="true">
        <section className={styles.hero}>
          <span className={styles.check} />
          <span className="visually-hidden">Carregando pedido…</span>
        </section>
      </main>
    );
  }
  return <PedidoView pedido={pedido.data} token={token} />;
}

function PedidoView({ pedido, token }: { pedido: Pedido; token?: string }) {
  const sessao = useSession((s) => s.token);
  const retirada = pedido.frete.servico === 'RETIRADA';
  const passos = retirada ? PASSOS_DA_RETIRADA : PASSOS_DA_ENTREGA;
  const atual = passoAtual(pedido.status, passos);
  const aguardando = pedido.status === 'AGUARDANDO_PAGAMENTO';
  const cancelado = pedido.status === 'CANCELADO';
  const entrega = pedido.entrega;

  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <span className={styles.check}>
          <Icon name={cancelado ? 'x' : 'check'} size={24} strokeWidth={2.5} />
        </span>
        <code className={styles.code}>{cancelado ? 'HTTP/1.1 410 Gone' : 'HTTP/1.1 201 Created'}</code>
        <h1 className={styles.title}>{cancelado ? 'Pedido cancelado' : 'Pedido confirmado!'}</h1>
        <p className={styles.lead}>
          Pedido <strong className={styles.number}>{pedido.numero_exibido}</strong>. Enviamos os detalhes para{' '}
          <strong className={styles.strong}>{pedido.cliente.email}</strong> e avisamos por WhatsApp a cada etapa.
        </p>
        <StatusDoPedidoBadge status={pedido.status} />
        {/* A volta para a loja fica na confirmação: é ao ver que deu certo que o cliente decide seguir comprando. */}
        <Link to="/" className={styles.continuar}>
          Continuar comprando →
        </Link>
        {!sessao && (
          <div className={styles.accountNote}>
            <Icon name="user" size={18} />
            <p>
              Este pedido já está na conta de <strong>{pedido.cliente.email}</strong>. Para acompanhar pedidos e pedir ajuda, crie uma senha com um código que mandamos por
              e-mail.
            </p>
            <ButtonLink to={`/conta/esqueci?email=${encodeURIComponent(pedido.cliente.email)}`} variant="secondary" size="sm">
              Criar senha
            </ButtonLink>
          </div>
        )}
      </section>

      <PagamentoDoPedido pedido={pedido} token={token} />

      <section aria-labelledby="andamento" className={styles.panel}>
        <h2 id="andamento" className={styles.h2}>
          O que acontece agora
        </h2>
        {aguardando && <p className={styles.muted}>A produção começa assim que o pagamento for confirmado.</p>}
        {cancelado ? (
          <p className={styles.muted}>Este pedido foi cancelado e não vai ser produzido. Se ele foi pago, o valor volta pelo mesmo meio do pagamento.</p>
        ) : (
          <ol className={styles.timeline}>
            {passos.map((passo, i) => {
              const alcancado = atual >= 0 && i <= atual;
              const corrente = i === atual;
              return (
                <li key={passo} aria-current={corrente ? 'step' : undefined} className={styles.step}>
                  <span className={alcancado ? styles.barOn : styles.bar} />
                  <span className={[styles.stepName, alcancado && styles.stepReached, corrente && styles.stepCurrent].filter(Boolean).join(' ')}>
                    {alcancado && <Icon name="check" size={14} strokeWidth={2.5} />}
                    {nomeDoStatus[passo]}
                    {alcancado && !corrente && <span className="visually-hidden"> (concluído)</span>}
                    {corrente && <span className="visually-hidden"> (etapa atual)</span>}
                  </span>
                  <span className={styles.stepDetail}>{DETALHE_DO_PASSO[passo]}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="itens" className={`${styles.panel} ${styles.items}`}>
          <h2 id="itens" className={styles.h3}>
            Itens
          </h2>
          <ul className={styles.itemList}>
            {pedido.itens.map((item) => (
              <ItemDoPedidoView key={item.id} pedido={pedido} item={item} token={token} />
            ))}
          </ul>
        </section>

        <section className={styles.side}>
          <div className={styles.panel}>
            <dl className={styles.resumo}>
              <div className={styles.line}>
                <dt>Pagamento</dt>
                <dd>
                  {NOME_DO_PAGAMENTO[pedido.forma_pagamento]} · {situacaoDoPagamento(pedido)}
                </dd>
              </div>
              <div className={styles.line}>
                <dt>Entrega</dt>
                <dd>
                  {pedido.frete.transportadora ? `${pedido.frete.nome} · ${pedido.frete.transportadora}` : pedido.frete.nome}
                  {pedido.frete.prazo_dias !== null && ` · ${plural(pedido.frete.prazo_dias, 'dia útil', 'dias úteis')} após a produção`}
                </dd>
              </div>
              {pedido.rastreio && <RastreioDoPedido rastreio={pedido.rastreio} />}
              {entrega && (
                <div className={styles.line}>
                  <dt>Endereço</dt>
                  <dd>
                    {entrega.logradouro}, {entrega.numero}
                    {entrega.complemento ? ` · ${entrega.complemento}` : ''} · {entrega.bairro} · {entrega.cidade}/{entrega.uf}
                  </dd>
                </div>
              )}
              <div className={styles.line}>
                <dt>Produção</dt>
                <dd>
                  {plural(pedido.dias_producao, 'dia útil', 'dias úteis')} depois do pagamento
                  <PrevisaoDeEnvio pedido={pedido} />
                </dd>
              </div>
              <div className={styles.line}>
                <dt>Subtotal</dt>
                <dd>{formatMoney(pedido.subtotal_centavos)}</dd>
              </div>
              <div className={styles.line}>
                <dt>Frete</dt>
                <dd>{pedido.frete_centavos === 0 ? 'grátis' : formatMoney(pedido.frete_centavos)}</dd>
              </div>
              {pedido.presente && (
                <div className={styles.line}>
                  <dt>Presente</dt>
                  <dd>
                    {pedido.presente.embrulho ? `com embrulho · ${formatMoney(pedido.embrulho_centavos)}` : 'sem embrulho'}
                    {pedido.presente.mensagem && <span className={styles.giftMsg}>“{pedido.presente.mensagem}”</span>}
                  </dd>
                </div>
              )}
              {pedido.desconto_centavos > 0 && (
                <div className={styles.line}>
                  <dt>Desconto</dt>
                  <dd>− {formatMoney(pedido.desconto_centavos)}</dd>
                </div>
              )}
              {pedido.desconto_pagamento_centavos > 0 && (
                <div className={styles.line}>
                  <dt>Desconto do Pix</dt>
                  <dd>− {formatMoney(pedido.desconto_pagamento_centavos)}</dd>
                </div>
              )}
              <div className={styles.total}>
                <dt>Total</dt>
                <dd>{formatMoney(pedido.total_centavos)}</dd>
              </div>
            </dl>
            {/* O cancelamento fica junto do valor que ele devolve, sem destaque (RN-087). */}
            <CancelarPedido pedido={pedido} token={token} />
          </div>
          {pedido.texto_corrigivel && pedido.itens.some((i) => i.regra_do_texto) && (
            <div className={styles.warn}>
              <strong>Quer mudar o texto?</strong> Corrija ou personalize no item, aqui na página, até a impressão começar.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

/** Um item do pedido, com a correção do texto enquanto a impressão não começou (RN-075). */
function ItemDoPedidoView({ pedido, item, token }: { pedido: Pedido; item: ItemDoPedido; token?: string }) {
  const { map } = usePaletteMap();
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const placa = item.placa;
  const fraseDaPlaca = placa && !placa.frase;
  const [rascunho, setRascunho] = useState(item.texto_personalizado ?? '');

  const correcao = useMutation({
    mutationFn: (texto: string) => corrigirTexto(pedido.id, item.id, texto, token),
    onSuccess: (atualizado) => {
      qc.setQueryData(queryKeys.order(pedido.id), atualizado);
      setEditando(false);
      notify.ok('Texto corrigido');
    },
  });

  const cores = placa ? { name: '', base: placa.cor_base, text: placa.cor_texto, accent: placa.cor_destaque, highlight: placa.cor_destaque } : coresDoSlug(map, item.paleta);
  const linhas = placa ? (placa.linhas.length ? placa.linhas : item.linhas_previa) : item.texto_personalizado ? [...item.linhas_previa.slice(0, -1), item.texto_personalizado] : item.linhas_previa;
  const erro = correcao.error instanceof ApiError ? (correcao.error.fieldErrors.texto?.[0] ?? correcao.error.message) : undefined;
  const corrigivel = pedido.texto_corrigivel && item.regra_do_texto !== null;

  function salvar(e: FormEvent) {
    e.preventDefault();
    correcao.mutate(rascunho);
  }

  return (
    <li className={styles.item}>
      <span className={styles.itemThumb}>
        <ProductVisual bare size="sm" palette={cores} lines={linhas} texture={placa?.acabamento} />
      </span>
      <div className={styles.itemText}>
        <span className={styles.itemName}>
          {item.titulo}
          {item.quantidade > 1 && ` · ${item.quantidade}x`}
        </span>
        <span className={styles.itemVar}>
          {[item.descricao, item.paleta && map.get(item.paleta)?.nome].filter(Boolean).join(' · ')} · {formatMoney(item.preco_unitario_centavos)}
        </span>
        {item.pecas.length > 0 && <span className={styles.itemVar}>{item.pecas.map((p) => `${p.quantidade}× ${p.titulo}`).join(' · ')}</span>}
        {editando ? (
          <form onSubmit={salvar}>
            {fraseDaPlaca ? (
              // A frase própria tem uma linha da placa por linha do campo.
              <label className={styles.editField}>
                <span className={styles.editLabel}>Frase (uma linha por linha da placa)</span>
                <textarea
                  className={styles.textarea}
                  rows={item.regra_do_texto?.max_linhas || 2}
                  value={rascunho}
                  onChange={(e) => setRascunho(e.target.value)}
                  aria-invalid={erro ? true : undefined}
                  aria-describedby={erro ? `erro-${item.id}` : undefined}
                  autoFocus
                />
                {erro && (
                  <span id={`erro-${item.id}`} className={styles.editError}>
                    {erro}
                  </span>
                )}
              </label>
            ) : (
              <TextField
                label="Texto da placa"
                value={rascunho}
                onChange={(e) => setRascunho(e.target.value)}
                mono
                autoFocus
                error={erro}
                meta={item.regra_do_texto ? `${rascunho.trim().length}/${item.regra_do_texto.max_caracteres}` : undefined}
              />
            )}
            <Button type="submit" variant="secondary" size="sm" loading={correcao.isPending}>
              Salvar texto
            </Button>{' '}
            <Button variant="ghost" size="sm" onClick={() => setEditando(false)}>
              Cancelar
            </Button>
          </form>
        ) : (
          // Sem texto digitado na compra, o item que aceita texto ainda pode ganhar um até a impressão (RN-075).
          (item.texto_personalizado || corrigivel) && (
            <>
              <span className={styles.itemCustom}>
                {item.texto_personalizado ? <>texto: &quot;{item.texto_personalizado.replaceAll('\n', ' / ')}&quot;</> : 'texto: padrão da placa'}
              </span>
              {/* Ação secundária do item: um link pequeno abaixo do texto, e não um botão que disputa com o pedido. */}
              {corrigivel && (
                <button type="button" className={styles.editarTexto} onClick={() => setEditando(true)}>
                  <Icon name="pencil" size={14} />
                  {item.texto_personalizado ? 'Corrigir' : 'Personalizar'} texto<span className="visually-hidden"> de {item.titulo}</span>
                </button>
              )}
            </>
          )
        )}
      </div>
    </li>
  );
}

/** Enquanto o pedido não sai, o cliente vê até quando ele deve ser enviado (RN-077). */
const AINDA_NAO_ENVIADO: StatusDoPedido[] = ['PAGO', 'NA_FILA', 'IMPRIMINDO', 'AGUARDANDO_POSTAGEM'];

/**
 * A previsão de envio do pedido pago. Atrasado, o cliente vê a marcação e, se a loja já informou, a
 * nova data (RN-077, PN-056): ele não fica sem saber por que o pedido não andou.
 */
function PrevisaoDeEnvio({ pedido }: { pedido: Pedido }) {
  if (!AINDA_NAO_ENVIADO.includes(pedido.status) || !pedido.envio_previsto_em) return null;
  const nova = pedido.nova_previsao_envio_em;
  return (
    <span className={styles.previsao}>
      {pedido.atrasado && (
        <Badge tone="danger" icon="alert">
          Atrasado
        </Badge>
      )}
      {nova ? `Nova previsão de envio: ${diaPorExtenso(nova)}` : `Envio previsto até ${diaPorExtenso(pedido.envio_previsto_em)}`}
    </span>
  );
}

const NOME_DO_EVENTO: Record<string, string> = { GERADA: 'Etiqueta gerada', POSTADA: 'Postado', ENTREGUE: 'Entregue' };

/**
 * O rastreio depois da etiqueta (RN-163): o código, com o link para a página que mostra o caminho
 * completo do pacote, e os eventos que a loja já conhece.
 */
function RastreioDoPedido({ rastreio }: { rastreio: NonNullable<Pedido['rastreio']> }) {
  return (
    <div className={styles.line}>
      <dt>Rastreio</dt>
      <dd>
        <a href={rastreio.link} target="_blank" rel="noreferrer">
          {rastreio.codigo}
        </a>
        {rastreio.eventos.length > 0 && (
          <ul className={styles.eventosDoRastreio}>
            {rastreio.eventos.map((e) => (
              <li key={e.evento}>
                {NOME_DO_EVENTO[e.evento] ?? e.evento} · {dataCurta(e.ocorrido_em)}
              </li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}
