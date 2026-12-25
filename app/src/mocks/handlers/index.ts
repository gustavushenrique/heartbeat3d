// Junta os mocks dos módulos que ainda não migraram para a API. Quando um módulo migra, o
// arquivo dele é apagado e a linha sai daqui: mock apagado não volta.
import { comunidadeHandlers } from './comunidade';
import { financeiroHandlers } from './financeiro';
import { orcamentosHandlers } from './orcamentos';
import { suporteHandlers } from './suporte';

export const handlers = [
  ...suporteHandlers,
  ...financeiroHandlers,
  ...comunidadeHandlers,
  ...orcamentosHandlers,
];
