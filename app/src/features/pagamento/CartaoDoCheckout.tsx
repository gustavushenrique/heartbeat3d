import { useEffect, useMemo, useState } from 'react';
import { CardPayment, useCardPaymentBrick } from '@mercadopago/sdk-react';
import { iniciarMercadoPago, visualDoCartao } from './mercadoPago';
import styles from './pagamento.module.css';

/**
 * O formulário do cartão dentro da seção "Pagamento" do checkout (RN-084): o cliente digita o
 * cartão no iframe do Mercado Pago, e o "Finalizar compra" do checkout lê o token e cobra. Sem o
 * botão próprio do formulário, a compra tem um botão só.
 *
 * O valor é o total com frete que a tela mostra, só para o formulário listar as parcelas; quem
 * cobra é o servidor, pelo total do pedido (RN-070). Quando o cupom ou o frete mudam o total, o
 * formulário é atualizado no lugar, sem perder o que já foi digitado.
 */
export function CartaoDoCheckout({ totalCentavos, maxParcelas, tentativa, erro, email }: { totalCentavos: number; maxParcelas: number; tentativa: number; erro: string | null; email: string }) {
  const [disponivel] = useState(iniciarMercadoPago);
  const { update } = useCardPaymentBrick();
  const [pronto, setPronto] = useState(false);
  // O visual e a configuração ficam fixos enquanto o formulário vive: recriá-los a cada render faria
  // o Brick montar de novo e apagar o cartão digitado.
  const visual = useMemo(() => visualDoCartao(), []);
  const [valorInicial] = useState(totalCentavos);
  // O e-mail já digitado no checkout vai para o formulário, que deixa de pedi-lo de novo. Fica o do
  // momento em que o formulário abriu: trocá-lo depois recriaria o formulário e apagaria o cartão.
  const [emailInicial] = useState(email);

  useEffect(() => {
    if (pronto && totalCentavos > 0) update({ amount: totalCentavos / 100 });
  }, [pronto, totalCentavos, update]);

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
      {/* Os campos são iframes do Mercado Pago e levam um instante para aparecer na primeira vez. */}
      {!pronto && (
        <p className={styles.nota} aria-busy="true">
          Carregando o formulário do cartão…
        </p>
      )}
      <CardPayment
        key={tentativa}
        // O valor precisa ser positivo; antes do frete, vale o que a tela já sabe.
        initialization={{ amount: Math.max(valorInicial, 100) / 100, ...(emailInicial.includes('@') ? { payer: { email: emailInicial } } : {}) }}
        customization={{ paymentMethods: { maxInstallments: maxParcelas, types: { included: ['credit_card'] } }, visual }}
        locale="pt-BR"
        onReady={() => setPronto(true)}
        // O envio é do "Finalizar compra", que lê o cartão pelo controlador do formulário.
        onSubmit={async () => undefined}
      />
      <p className={styles.nota}>Os dados do cartão vão direto para o Mercado Pago: a loja não os recebe.</p>
    </div>
  );
}
