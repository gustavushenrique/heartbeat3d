import { useId, type ReactNode } from 'react';
import { Button, ButtonLink } from '../Button/Button';
import { type PlateColors, type PlateShapeView } from '../PlatePreview/PlatePreview';
import { ProductVisual } from '../ProductVisual/ProductVisual';
import type { TipoDeProduto } from '@/api/endpoints';
import styles from './CartSummary.module.css';

export interface SummaryItem {
  key: string;
  title: string;
  variant: string;
  price: string;
  qty?: number;
  palette?: PlateColors;
  shape?: PlateShapeView;
  texture?: string;
  kind?: TipoDeProduto;
  art?: string;
  lines: string[];
  custom?: string;
}

/** CTA: link (ir para o checkout) ou botão (enviar o formulário do checkout). */
export type SummaryCta =
  | { label: string; to: string }
  | { label: string; onClick?: () => void; type?: 'button' | 'submit'; form?: string; loading?: boolean; disabled?: boolean };

export interface CartSummaryProps {
  title?: string;
  items?: SummaryItem[];
  /** Linhas antes do total. Padrão: subtotal, frete, produção. */
  subtotal: string;
  subtotalLabel?: string;
  shipping: string;
  production: string;
  /** Linhas extras antes do total (ex.: embrulho de presente). */
  extraLines?: { label: string; value: string }[];
  total: string;
  cta?: SummaryCta;
  /** Conteúdo entre os itens e as linhas (ex.: campo de CEP). */
  children?: ReactNode;
  footer?: ReactNode;
}

/** Resumo do carrinho/checkout. O prazo de produção aparece separado do frete (fabricação sob demanda). */
export function CartSummary({
  title = 'Resumo do pedido',
  items = [],
  subtotal,
  subtotalLabel = 'Subtotal',
  shipping,
  production,
  extraLines = [],
  total,
  cta,
  children,
  footer,
}: CartSummaryProps) {
  const titleId = useId();
  return (
    <section className={styles.summary} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>

      {items.length > 0 && (
        <ul className={styles.items}>
          {items.map((it) => (
            <li key={it.key} className={styles.item}>
              <span className={styles.thumb}>
                <ProductVisual bare size="xs" kind={it.kind} art={it.art} palette={it.palette} shape={it.shape} texture={it.texture} lines={it.lines} />
              </span>
              <div className={styles.itemText}>
                <span className={styles.itemName}>{it.title}</span>
                <span className={styles.itemVar}>
                  {it.variant}
                  {it.qty && it.qty > 1 ? ` · ${it.qty}x` : ''}
                </span>
                {it.custom && <span className={styles.itemCustom}>texto: &quot;{it.custom}&quot;</span>}
              </div>
              <span className={styles.price}>{it.price}</span>
            </li>
          ))}
        </ul>
      )}

      {children}

      <dl className={styles.lines}>
        <div className={styles.line}>
          <dt>{subtotalLabel}</dt>
          <dd>{subtotal}</dd>
        </div>
        <div className={styles.line}>
          <dt>Frete</dt>
          <dd>{shipping}</dd>
        </div>
        <div className={styles.line}>
          <dt>Produção</dt>
          <dd>{production}</dd>
        </div>
        {extraLines.map((l) => (
          <div key={l.label} className={styles.line}>
            <dt>{l.label}</dt>
            <dd>{l.value}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.total}>
        <span>Total</span>
        <span>{total}</span>
      </div>

      {cta &&
        ('to' in cta ? (
          <ButtonLink to={cta.to} block>
            {cta.label}
          </ButtonLink>
        ) : (
          <Button block type={cta.type ?? 'button'} form={cta.form} onClick={cta.onClick} loading={cta.loading} disabled={cta.disabled}>
            {cta.label}
          </Button>
        ))}
      {footer}
    </section>
  );
}
