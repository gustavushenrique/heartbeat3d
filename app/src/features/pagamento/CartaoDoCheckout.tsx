import { useState } from 'react';
import { FormularioDoCartao, type PropsDoFormularioDoCartao } from './FormularioDoCartao';
import { iniciarMercadoPago } from './mercadoPago';
import styles from './pagamento.module.css';

/**
 * O formulário do cartão dentro da seção "Pagamento" do checkout (RN-084): o cliente digita o
 * cartão nos campos do Mercado Pago, e o "Finalizar compra" do checkout lê o token e cobra. Sem
 * botão próprio no formulário, a compra tem um botão só.
 *
 * O valor é o total com frete que a tela mostra, só para listar as parcelas; quem cobra é o
 * servidor, pelo total do pedido (RN-070). Quando o cupom ou o frete mudam o total, as parcelas são
 * consultadas de novo sem apagar o que foi digitado.
 */
export function CartaoDoCheckout({ totalCentavos, maxParcelas, tentativa, erro, pix }: { totalCentavos: number; maxParcelas: number; tentativa: number; erro: string | null; pix?: PropsDoFormularioDoCartao['pix'] }) {
  const [disponivel] = useState(iniciarMercadoPago);
  if (!disponivel) {
    return (
      <p className={styles.erro} role="alert">
        O pagamento com cartão está indisponível agora. Escolha o Pix ou tente de novo em alguns minutos.
      </p>
    );
  }
  return (
    <div className={styles.cartaoNoCheckout}>
      {erro && (
        <p className={styles.erro} role="alert">
          {erro}
        </p>
      )}
      {/* Cada tentativa recusada recria o formulário, limpo. */}
      <FormularioDoCartao key={tentativa} totalCentavos={totalCentavos} maxParcelas={maxParcelas} pix={pix} />
    </div>
  );
}
