// What this product hands over to the frame (src/ui/kit/app.js).
import { LIMITS, LIMITS_TEXT, parseState } from '../../domain/state.js';
import { chargeScreen } from './charge.js';
import { closingScreen } from './closing.js';
import { customerFormScreen } from './customer-form.js';
import { customerScreen } from './customer.js';
import { customersScreen } from './customers.js';
import { dashboardScreen } from './dashboard.js';
import { correctionScreen, paymentScreen, purchaseScreen } from './entry-form.js';
import { productSettings } from './settings.js';
import { templatesScreen } from './templates.js';

export const createProduct = lock => ({
  parse: parseState,
  limits: LIMITS,
  limitsText: LIMITS_TEXT,
  settings: productSettings(lock),
  nav: [
    ['', 'Início'],
    ['clientes', 'Clientes'],
    ['anotar', 'Anotar'],
    ['fechamento', 'Caixa'],
  ],
  screens: {
    '': dashboardScreen,
    clientes: customersScreen,
    cliente: customerScreen,
    editar: customerFormScreen,
    anotar: purchaseScreen,
    receber: paymentScreen,
    corrigir: correctionScreen,
    cobrar: chargeScreen,
    fechamento: closingScreen,
    mensagens: templatesScreen,
  },
  // The PIN lives outside the state: it never enters the backup and leaves when everything is erased.
  files: { exportAll: async () => null, importAll: async () => {}, clear: async () => lock.clear() },
});
