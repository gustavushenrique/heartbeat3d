import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { useCores, useMontador, useOrder, useProdutos } from '@/api/queries';
import type { OrderDetail, OrderStatus } from '@/api/types';
import { ButtonLink, Icon, ProductVisual, StatusBadge } from '@/components/ds';
import { formatDate, formatMoney } from '@/lib/format';
import { materialShort, paymentLabel } from '@/lib/labels';
import { coresDoSlug, usePaletteMap } from '@/lib/palettes';
import { buildColors, buildVariant, opcoesDaPlaca, resolveBuild, vistaDoFormato } from '@/features/builder/builder';
import { NotFoundPage } from './NotFoundPage';
import { useSession } from '@/features/account/session';
import styles from './OrderPage.module.css';

const STEP_DETAIL: Partial<Record<OrderStatus, string>> = {
  pago: 'Pagamento aprovado',
  fila: 'Aguardando impressão',
  imprimindo: 'Em 3D, camada por camada',
  enviado: 'Com código de rastreio',
  entregue: 'Na sua porta',
};

export function OrderPage() {
  const { id = '' } = useParams();
  const order = useOrder(id);

  if (order.isError) {
    if (order.error instanceof ApiError && order.error.status === 404) return <NotFoundPage />;
    return (
      <main className={`container ${styles.page}`}>
        <p role="alert">Não foi possível carregar o pedido.</p>
      </main>
    );
  }
  if (order.isPending) {
    return (
      <main className={`container ${styles.page}`} aria-busy="true">
        <section className={styles.hero}>
          <span className={styles.check} />
          <span className="visually-hidden">Carregando pedido…</span>
        </section>
      </main>
    );
  }
  return <OrderView order={order.data} />;
}

function OrderView({ order }: { order: OrderDetail }) {
  const { map } = usePaletteMap();
  const montador = useMontador();
  const cores = useCores();
  const builder = { data: montador.data && cores.data ? opcoesDaPlaca(montador.data, cores.data) : undefined };
  const token = useSession((s) => s.token);
  const catalog = useProdutos();
  const productById = new Map((catalog.data ?? []).map((p) => [p.id, p]));
  const awaiting = order.status === 'aguardando_pagamento';
  const currentIdx = order.timeline.findIndex((s) => s.current);

  return (
    <main className={`container ${styles.page}`}>
      <section className={styles.hero}>
        <span className={styles.check}>
          <Icon name="check" size={32} strokeWidth={2.5} />
        </span>
        <code className={styles.code}>HTTP/1.1 201 Created</code>
        <h1 className={styles.title}>Pedido confirmado!</h1>
        <p className={styles.lead}>
          Pedido <strong className={styles.number}>#{order.number}</strong>. Enviamos os detalhes para <strong className={styles.strong}>{order.customer.email}</strong> e
          avisamos por WhatsApp a cada etapa.
        </p>
        <StatusBadge status={order.status} />
        {!token && (
          <div className={styles.accountNote}>
            <Icon name="user" size={18} />
            <p>
              Este pedido já está na conta de <strong>{order.customer.email}</strong>. Para acompanhar pedidos e pedir ajuda, crie uma senha com um código que mandamos por
              e-mail.
            </p>
            <ButtonLink to={`/conta/esqueci?email=${encodeURIComponent(order.customer.email)}`} variant="secondary" size="sm">
              Criar senha
            </ButtonLink>
          </div>
        )}
      </section>

      {order.pix && awaiting && <PixBox pix={order.pix} total={order.totalCents} />}

      <section aria-labelledby="andamento" className={styles.panel}>
        <h2 id="andamento" className={styles.h2}>
          O que acontece agora
        </h2>
        {/* TODO(decisão): como aguardando pagamento, atrasado e cancelado aparecem na linha do tempo. */}
        <ol className={styles.timeline}>
          {order.timeline.map((s, i) => {
            const reached = currentIdx >= 0 && i <= currentIdx;
            return (
              <li key={s.status} aria-current={s.current ? 'step' : undefined} className={styles.step}>
                <span className={reached ? styles.barOn : styles.bar} />
                <span className={[styles.stepName, reached && styles.stepReached, s.current && styles.stepCurrent].filter(Boolean).join(' ')}>
                  {reached && <Icon name="check" size={14} strokeWidth={2.5} />}
                  {s.label}
                  {reached && !s.current && <span className="visually-hidden"> (concluído)</span>}
                  {s.current && <span className="visually-hidden"> (etapa atual)</span>}
                </span>
                <span className={styles.stepDetail}>{STEP_DETAIL[s.status]}</span>
              </li>
            );
          })}
        </ol>
      </section>

      <div className={styles.columns}>
        <section aria-labelledby="itens" className={`${styles.panel} ${styles.items}`}>
          <h2 id="itens" className={styles.h3}>
            Itens
          </h2>
          <ul className={styles.itemList}>
            {order.items.map((it, i) => {
              const b = it.build && builder.data ? resolveBuild(builder.data, it.build) : null;
              const plate = it.build
                ? {
                    palette: builder.data ? buildColors(builder.data, it.build) : undefined,
                    shape: b?.shape ? vistaDoFormato(b.shape) : undefined,
                    texture: it.build.textureId,
                  }
                : (() => {
                    const prod = productById.get(it.productId);
                    return { palette: coresDoSlug(map, it.paletteId), kind: prod?.tipo, art: prod?.ilustracao ?? undefined, texture: prod?.acabamento?.slug };
                  })();
              const variant =
                it.build && builder.data ? buildVariant(builder.data, it.build) : `${(it.paletteId && map.get(it.paletteId)?.nome) ?? ''} · ${materialShort[it.materialId]}`;
              return (
                <li key={i} className={styles.item}>
                  <span className={styles.itemThumb}>
                    <ProductVisual bare size="sm" {...plate} lines={it.previewLines} />
                  </span>
                  <div className={styles.itemText}>
                    <span className={styles.itemName}>
                      {it.title}
                      {it.quantity > 1 && ` · ${it.quantity}x`}
                    </span>
                    <span className={styles.itemVar}>
                      {variant} · {formatMoney(it.unitPriceCents)}
                    </span>
                    {it.customText && <span className={styles.itemCustom}>texto: &quot;{it.customText}&quot;</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.side}>
          <dl className={styles.panel}>
            <div className={styles.line}>
              <dt>Pagamento</dt>
              <dd>
                {paymentLabel[order.paymentMethod]} · {awaiting ? 'aguardando' : 'aprovado'}
              </dd>
            </div>
            <div className={styles.line}>
              <dt>Entrega</dt>
              <dd>{order.shippingLabel}</dd>
            </div>
            <div className={styles.line}>
              <dt>Previsão de envio</dt>
              <dd>{order.estimatedShipDate ? formatDate(order.estimatedShipDate) : '[data]'}</dd>
            </div>
            <div className={styles.line}>
              <dt>Subtotal</dt>
              <dd>{formatMoney(order.subtotalCents)}</dd>
            </div>
            <div className={styles.line}>
              <dt>Frete</dt>
              <dd>{order.shippingCents === 0 ? 'grátis' : formatMoney(order.shippingCents)}</dd>
            </div>
            {order.gift && (
              <div className={styles.line}>
                <dt>Presente</dt>
                <dd>
                  {order.gift.wrap ? `com embrulho · ${formatMoney(order.giftWrapCents ?? 0)}` : 'sem embrulho'}
                  {order.gift.message && <span className={styles.giftMsg}>“{order.gift.message}”</span>}
                </dd>
              </div>
            )}
            {order.discountCents > 0 && (
              <div className={styles.line}>
                <dt>Desconto</dt>
                <dd>− {formatMoney(order.discountCents)}</dd>
              </div>
            )}
            <div className={styles.total}>
              <dt>Total</dt>
              <dd>{formatMoney(order.totalCents)}</dd>
            </div>
          </dl>
          {/* TODO(decisão): prazo para corrigir o texto antes de entrar na fila ([N] horas). */}
          <div className={styles.warn}>
            <strong>Errou o texto?</strong> Fale com a gente em até [N] horas, antes de o pedido entrar na fila de impressão.
          </div>
        </section>
      </div>

      <div className={styles.actions}>
        {/* TODO(decisão): tela de acompanhamento do pedido. */}
        <ButtonLink to={`/pedido/${order.id}#andamento`}>Acompanhar pedido</ButtonLink>
        <ButtonLink to="/" variant="secondary">
          Voltar para a loja
        </ButtonLink>
      </div>
    </main>
  );
}

function PixBox({ pix, total }: { pix: NonNullable<OrderDetail['pix']>; total: number }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(pix.copyPaste);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* sem permissão de clipboard: o código continua visível para copiar à mão */
    }
  }
  return (
    <section aria-labelledby="pix" className={`${styles.panel} ${styles.pix}`}>
      <div className={styles.qr} aria-hidden="true">
        <span>QR</span>
      </div>
      <div className={styles.pixText}>
        <h2 id="pix" className={styles.h3}>
          Pague {formatMoney(total)} com Pix
        </h2>
        <p className={styles.muted}>A produção começa assim que o pagamento cair. O código vale até {formatDate(pix.expiresAt)}.</p>
        <div className={styles.copyRow}>
          <code className={styles.copyCode}>{pix.copyPaste}</code>
          <button type="button" className={styles.copyBtn} onClick={copy}>
            <Icon name={copied ? 'check' : 'copy'} size={16} />
            {copied ? 'Copiado' : 'Copiar código'}
          </button>
        </div>
        <span className="visually-hidden" aria-live="polite">
          {copied ? 'Código Pix copiado' : ''}
        </span>
      </div>
    </section>
  );
}
