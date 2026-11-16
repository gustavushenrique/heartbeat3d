// Junta os mocks dos módulos que ainda não migraram para a API. Quando um módulo migra, o
// arquivo dele é apagado e a linha sai daqui: mock apagado não volta.
import { acessoHandlers } from './acesso';
import { catalogoHandlers } from './catalogo';
import { clientesHandlers } from './clientes';
import { comunidadeHandlers } from './comunidade';
import { financeiroHandlers } from './financeiro';
import { freteHandlers } from './frete';
import { orcamentosHandlers } from './orcamentos';
import { pedidosHandlers } from './pedidos';
import { personalizacaoHandlers } from './personalizacao';
import { producaoHandlers } from './producao';
import { suporteHandlers } from './suporte';

export const handlers = [
  ...acessoHandlers,
  ...clientesHandlers,
  ...catalogoHandlers,
  ...personalizacaoHandlers,
  ...freteHandlers,
  ...pedidosHandlers,
  ...producaoHandlers,
  ...suporteHandlers,
  ...financeiroHandlers,
  ...comunidadeHandlers,
  ...orcamentosHandlers,
];
