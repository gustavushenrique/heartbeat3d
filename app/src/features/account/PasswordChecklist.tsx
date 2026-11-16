import { Icon } from '@/components/ds';
import { requisitosDaSenha, senhaLongaDemais } from './senha';
import styles from './PasswordChecklist.module.css';

/**
 * Lista de requisitos da senha (RN-002), marcada conforme a pessoa digita. Cada item diz o
 * estado com ícone **e** texto, para não depender de cor.
 */
export function PasswordChecklist({ senha, id }: { senha: string; id?: string }) {
  return (
    <ul id={id} className={styles.lista} aria-label="Requisitos da senha">
      {requisitosDaSenha(senha).map((r) => (
        <li key={r.id} className={r.atendido ? `${styles.item} ${styles.ok}` : styles.item}>
          <Icon name={r.atendido ? 'check' : 'minus'} size={14} />
          <span>
            {r.rotulo}
            <span className="visually-hidden">{r.atendido ? ' (atendido)' : ' (falta)'}</span>
          </span>
        </li>
      ))}
      {senhaLongaDemais(senha) && (
        <li className={`${styles.item} ${styles.erro}`}>
          <Icon name="alert" size={14} />
          <span>no máximo 128 caracteres</span>
        </li>
      )}
    </ul>
  );
}
