import { Badge, type BadgeTone } from '@/components/ds';
import { NOME_DA_SITUACAO, type SituacaoDoCupom } from './resumo';

// O selo diz se o cupom vale hoje; nunca só pela cor (o texto acompanha).
const TOM_DA_SITUACAO: Record<SituacaoDoCupom, BadgeTone> = { VIGENTE: 'verde', AGENDADO: 'marinho', EXPIRADO: 'warn', INATIVO: 'neutral' };

export function SeloDaSituacao({ situacao }: { situacao: SituacaoDoCupom }) {
  return <Badge tone={TOM_DA_SITUACAO[situacao]}>{NOME_DA_SITUACAO[situacao]}</Badge>;
}
