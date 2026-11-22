import { useCallback, useEffect, useState } from 'react';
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
  if (!disponivel) {
    return (
      <p className={styles.erro} role="alert">
        O pagamento com cartão está indisponível agora. Escolha o Pix ou tente de novo em alguns minutos.
      </p>
    );
  }
  return (
    // O formulário do Mercado Pago traz um <form> próprio, que fica dentro do formulário do checkout.
    // Ao ler o cartão, ele envia esse formulário interno: sem a trava, o navegador recarregava a
    // página e o envio subia até o checkout. O Mercado Pago recebe o evento antes, no próprio
    // formulário, e continua entregando o cartão.
    <div
      className={styles.cartaoNoCheckout}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {erro && (
        <p className={styles.erro} role="alert">
          {erro}
        </p>
      )}
      {/* Cada tentativa recusada recria o formulário, limpo e com o total daquele momento. */}
      <FormularioDoCartao key={tentativa} totalCentavos={totalCentavos} maxParcelas={maxParcelas} email={email} />
      <p className={styles.nota}>Os dados do cartão vão direto para o Mercado Pago: a loja não os recebe.</p>
    </div>
  );
}

/**
 * O formulário do Mercado Pago em si. O componente deles recria o formulário inteiro sempre que
 * recebe configuração ou função novas, e apaga o que foi digitado: por isso tudo o que vai para
 * ele é fixado quando ele nasce. O valor muda depois só pela atualização do próprio formulário.
 */
function FormularioDoCartao({ totalCentavos, maxParcelas, email }: { totalCentavos: number; maxParcelas: number; email: string }) {
  const { update } = useCardPaymentBrick();
  const [pronto, setPronto] = useState(false);
  // O e-mail já digitado no checkout vai para o formulário, que deixa de pedi-lo de novo. O valor
  // precisa ser positivo; antes do frete, vale o que a tela já sabe.
  const [inicializacao] = useState(() => ({
    amount: Math.max(totalCentavos, 100) / 100,
    ...(email.includes('@') ? { payer: { email } } : {}),
  }));
  const [personalizacao] = useState(() => ({
    paymentMethods: { maxInstallments: maxParcelas, types: { included: ['credit_card' as const] } },
    visual: visualDoCartao(),
  }));
  const aoFicarPronto = useCallback(() => setPronto(true), []);
  // O envio é do "Finalizar compra", que lê o cartão pelo controlador do formulário.
  const aoEnviar = useCallback(async () => undefined, []);

  // O total muda com o frete e o cupom: as parcelas acompanham sem recriar o formulário.
  useEffect(() => {
    if (pronto && totalCentavos > 0) update({ amount: totalCentavos / 100 });
  }, [pronto, totalCentavos, update]);

  return (
    <>
      {/* Os campos são iframes do Mercado Pago e levam um instante para aparecer na primeira vez. */}
      {!pronto && (
        <p className={styles.nota} aria-busy="true">
          Carregando o formulário do cartão…
        </p>
      )}
      <CardPayment initialization={inicializacao} customization={personalizacao} locale="pt-BR" onReady={aoFicarPronto} onSubmit={aoEnviar} />
    </>
  );
}
