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
import { today } from './shared.js';
import { templatesScreen } from './templates.js';

/** The copies made in "Ajustes" also count for the reminder of the first screen. */
const markBackup = store => {
  store.update(state => (state.lastBackup = today()));
  return null; // there is nothing outside the state to put in the copy
};

export function createProduct(lock) {
  const settings = productSettings(lock);
  let store;
  return {
    parse: parseState,
    limits: LIMITS,
    limitsText: LIMITS_TEXT,
    settings(context) {
      store = context.store;
      return settings(context);
    },
    nav: [
      ['', 'Início'],
      ['clientes', 'Clientes'],
      ['anotar', 'Anotar'],
      ['fechamento', 'Caixa'],
    ],
    sections: {
      cliente: 'clientes',
      editar: 'clientes',
      cobrar: 'clientes',
      corrigir: 'clientes',
      receber: 'anotar',
      mensagens: 'ajustes',
    },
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
    files: { exportAll: async () => markBackup(store), importAll: async () => {}, clear: async () => lock.clear() },
  };
}
