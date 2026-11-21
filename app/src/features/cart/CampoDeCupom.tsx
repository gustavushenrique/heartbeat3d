import { useState, type FormEvent } from 'react';
import type { CarrinhoCalculado } from '@/api/endpoints';
import { Button, TextField } from '@/components/ds';
import { formatMoney } from '@/lib/format';
import { useCart } from './store';
import styles from './CampoDeCupom.module.css';

/**
 * O cupom de desconto (RN-060 a RN-066). A pessoa digita o código; quem decide se vale, quanto
 * desconta e qual vence é o servidor, que responde no cálculo do carrinho. A tela só mostra.
 */
export function CampoDeCupom({ calculo }: { calculo: CarrinhoCalculado | undefined }) {
  const cupom = useCart((s) => s.cupom);
  const setCupom = useCart((s) => s.setCupom);
  const [rascunho, setRascunho] = useState(cupom);
  const aplicado = calculo?.cupom_aplicado;
  const recusado = calculo?.cupom_recusado;
  // O motivo só vale para o código que está no carrinho: digitar outro limpa o aviso.
  const motivo = recusado && recusado.codigo === cupom && rascunho.trim().toUpperCase() === cupom ? recusado.mensagem : undefined;

  function aplicar(e: FormEvent) {
    e.preventDefault();
    setCupom(rascunho);
  }

  return (
    <div className={styles.cupom}>
      {aplicado && !aplicado.automatico ? (
        <p className={styles.aplicado} role="status">
          <span>
            Cupom <code>{aplicado.codigo}</code> aplicado
            {aplicado.frete_gratis ? ': frete grátis na entrega mais barata' : ` · − ${formatMoney(aplicado.desconto_centavos)}`}
          </span>
          <button
            type="button"
            className={styles.remover}
            onClick={() => {
              setCupom('');
              setRascunho('');
            }}
          >
            Remover<span className="visually-hidden"> o cupom {aplicado.codigo}</span>
          </button>
        </p>
      ) : (
        <form onSubmit={aplicar} className={styles.form} noValidate>
          <TextField
            label="Cupom de desconto"
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value.toUpperCase())}
            placeholder="CUPOM10"
            mono
            maxLength={40}
            error={motivo}
            className={styles.campo}
          />
          <Button type="submit" variant="secondary" disabled={!rascunho.trim()} className={styles.botao}>
            Aplicar
          </Button>
        </form>
      )}
      {aplicado?.automatico && (
        <p className={styles.automatico} role="status">
          Desconto de primeira compra aplicado (<code>{aplicado.codigo}</code>){aplicado.frete_gratis ? ': frete grátis' : ` · − ${formatMoney(aplicado.desconto_centavos)}`}.
        </p>
      )}
      {calculo?.primeira_compra_no_checkout && !aplicado && <p className={styles.dica}>Primeira compra? O desconto aparece no checkout, ao informar o CPF.</p>}
    </div>
  );
}
