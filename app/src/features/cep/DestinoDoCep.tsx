import { useQuery } from '@tanstack/react-query';
import { consultaDeCep } from '@/api/queries';
import { Icon } from '@/components/ds';
import styles from './DestinoDoCep.module.css';

/**
 * "Entrega em Santa Mônica · Uberlândia/MG": mostra para onde vai o pedido, a partir do CEP
 * digitado, para a pessoa perceber um dígito trocado antes de seguir. É só ajuda (RN-025): CEP
 * não achado ou serviço fora do ar não mostram nada, e quem diz se há entrega é o frete.
 */
export function DestinoDoCep({ cep }: { cep: string }) {
  const valido = /^[0-9]{8}$/.test(cep);
  const consulta = useQuery({ ...consultaDeCep(cep), enabled: valido });
  if (!valido || !consulta.data) return null;
  const { bairro, cidade, uf } = consulta.data;
  // CEP de cidade inteira vem sem bairro: aparece só a cidade.
  const lugar = [bairro, `${cidade}/${uf}`].filter(Boolean).join(' · ');
  return (
    <p className={styles.destino}>
      <Icon name="truck" size={16} />
      <span>
        Entrega em <strong>{lugar}</strong>
      </span>
    </p>
  );
}
