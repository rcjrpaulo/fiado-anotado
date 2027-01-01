// Small pieces more than one screen of the product uses.
import { h } from '../kit/dom.js';
import { linkButton, toast } from '../kit/widgets.js';
import { localIso } from '../../core/dates.js';
import { isOverLimit } from '../../domain/account.js';
import { reais } from '../../domain/amount.js';

export const NOT_SAVED = 'O aparelho não deixou salvar. Nada foi anotado. Libere espaço e tente de novo.';

/** Changes the state and tells the person when the device refuses to save. Returns whether it was saved. */
export function save({ store }, change) {
  const saved = store.update(change);
  if (!saved) toast(NOT_SAVED);
  return saved;
}

export const today = () => localIso();
export const screen = (title, ...children) => h('div', { class: 'screen' }, h('h1', null, title), children);
export const findCustomer = ({ store }, id) => store.get().customers.find(customer => customer.id === id);

/** Address that points to something that no longer exists (erased customer, old link). */
export const missingScreen = (text = 'Este cliente não está mais aqui.') =>
  screen('Não encontrado', h('p', null, text), linkButton('Ver clientes', '#/clientes', { kind: 'primary' }));

/** Word about the account, never only a color. */
export function status(customer, account) {
  if (account.overdue) return h('span', { class: 'tag late' }, 'Vencido');
  if (isOverLimit(customer, account.balance)) return h('span', { class: 'tag over' }, 'Passou do limite');
  if (account.balance < 0) return h('span', { class: 'tag ok' }, 'Com crédito');
  return account.balance === 0 ? h('span', { class: 'tag ok' }, 'Em dia') : null;
}

/** Line of a list of customers: name, situation and balance. */
export const customerRow = ({ customer, account }, href) =>
  h(
    'li',
    null,
    h(
      'a',
      { class: 'row', href },
      h('span', { class: 'row-name' }, customer.name, ' ', status(customer, account)),
      h('span', { class: 'row-amount' }, reais(Math.abs(account.balance)))
    )
  );
