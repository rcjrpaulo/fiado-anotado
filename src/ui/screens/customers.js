// List of customers with search, and the picker that starts a purchase or a payment.
import { h, replace } from '../kit/dom.js';
import { emptyState, field, linkButton } from '../kit/widgets.js';
import { limitNotice } from '../kit/app.js';
import { allAccounts, searchCustomers } from '../../domain/dashboard.js';
import { LIMITS_TEXT } from '../../domain/state.js';
import { customerRow, screen, today } from './shared.js';

const newCustomer = (context, label = 'Novo cliente') =>
  context.plan.canAdd('customers', context.store.get().customers.length)
    ? linkButton(label, '#/editar', { kind: 'primary' })
    : limitNotice(context, LIMITS_TEXT);

/** Search field and the list that follows it while the person types. */
function searchableList(accounts, route) {
  const list = h('ul', { class: 'list customers' });
  const nothing = h('p', { role: 'status' });
  const show = text => {
    const found = searchCustomers(accounts, text);
    replace(
      list,
      found.map(item => customerRow(item, `#/${route}/${encodeURIComponent(item.customer.id)}`))
    );
    nothing.textContent = found.length ? '' : 'Ninguém com esse nome ou telefone.';
  };
  const search = field({ label: 'Procurar por nome ou telefone', name: 'search', type: 'search' });
  search.querySelector('input').addEventListener('input', event => show(event.target.value));
  show('');
  return [accounts.length > 5 && search, list, nothing];
}

export function customersScreen(context) {
  const accounts = allAccounts(context.store.get(), today());
  if (!accounts.length)
    return screen(
      'Clientes',
      emptyState(
        'Ninguém na caderneta ainda',
        'Cadastre quem compra fiado com você. Basta o nome; telefone, limite e dia de pagar são opcionais.',
        newCustomer(context, 'Cadastrar o primeiro cliente')
      )
    );
  return screen(
    'Clientes',
    h('div', { class: 'actions top' }, newCustomer(context)),
    searchableList(accounts, 'cliente')
  );
}

/** Who bought or paid? The ones with the latest movement come first. */
export function pickerScreen(context, { title, route }) {
  const state = context.store.get();
  const accounts = allAccounts(state, today());
  if (!accounts.length) return customersScreen(context);
  const last = new Map();
  state.entries.forEach((entry, i) => last.set(entry.customerId, i));
  const order = item => last.get(item.customer.id) ?? -1;
  accounts.sort((a, b) => order(b) - order(a));
  return screen(title, searchableList(accounts, route), h('div', { class: 'actions' }, newCustomer(context)));
}
