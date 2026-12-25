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
  // A recusa que importa é a do código guardado no carrinho: é ele que vai no pedido. O
  // superado (outro desconto venceu) não bloqueia a compra e só aparece no campo.
  const recusado = calculo?.cupom_recusado && calculo.cupom_recusado.codigo === cupom ? calculo.cupom_recusado : undefined;
  const noCampo = rascunho.trim().toUpperCase() === cupom;

  function aplicar(e: FormEvent) {
    e.preventDefault();
    setCupom(rascunho);
  }

  function editar(valor: string) {
    setRascunho(valor.toUpperCase());
    // Campo vazio é cupom nenhum. Se o código ficasse guardado sem aparecer, iria no pedido e o
    // servidor recusaria a compra por um cupom que a pessoa já não vê (RN-066).
    if (!valor.trim() && cupom) setCupom('');
  }

  function remover() {
    setCupom('');
    setRascunho('');
  }

  return (
    <div className={styles.cupom}>
      {aplicado && !aplicado.automatico ? (
        <p className={styles.aplicado} role="status">
          <span>
            Cupom <code>{aplicado.codigo}</code> aplicado
            {aplicado.frete_gratis ? ': frete grátis na entrega mais barata' : ` · − ${formatMoney(aplicado.desconto_centavos)}`}
          </span>
          <button type="button" className={styles.remover} onClick={remover}>
            Remover<span className="visually-hidden"> o cupom {aplicado.codigo}</span>
          </button>
        </p>
      ) : (
        <form onSubmit={aplicar} className={styles.form} noValidate>
          <TextField
            label="Cupom de desconto"
            value={rascunho}
            onChange={(e) => editar(e.target.value)}
            placeholder="CUPOM10"
            mono
            maxLength={40}
            error={recusado && noCampo ? recusado.mensagem : undefined}
            className={styles.campo}
          />
          <Button type="submit" variant="secondary" disabled={!rascunho.trim()} className={styles.botao}>
            Aplicar
          </Button>
        </form>
      )}
      {recusado && recusado.erro !== 'ERR_CUPOM_SUPERADO' && (
        // O código recusado continua no carrinho até sair: a pessoa vê qual é e tem como tirar,
        // mesmo depois de mexer no texto do campo.
        <p className={styles.recusado}>
          {!noCampo && (
            <span>
              O cupom <code>{recusado.codigo}</code> não vale: {recusado.mensagem}.
            </span>
          )}
          <button type="button" className={styles.remover} onClick={remover}>
            Remover<span className="visually-hidden"> o cupom {recusado.codigo}</span>
          </button>
        </p>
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
