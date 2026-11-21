import type { BannerDoAdmin } from '@/api/endpoints';
import { Badge, type BadgeTone } from '@/components/ds';

type Situacao = BannerDoAdmin['situacao'];

// O selo diz o que a home faz com o banner hoje; nunca só pela cor (o texto acompanha).
const SELO: Record<Situacao, { nome: string; tom: BadgeTone }> = {
  NO_AR: { nome: 'No ar', tom: 'verde' },
  AGENDADO: { nome: 'Agendado', tom: 'marinho' },
  ENCERRADO: { nome: 'Encerrado', tom: 'neutral' },
  INATIVO: { nome: 'Inativo', tom: 'neutral' },
  FORA_DA_VITRINE: { nome: 'Fora da vitrine', tom: 'warn' },
};

export function SeloDoBanner({ situacao }: { situacao: Situacao }) {
  return <Badge tone={SELO[situacao].tom}>{SELO[situacao].nome}</Badge>;
}
