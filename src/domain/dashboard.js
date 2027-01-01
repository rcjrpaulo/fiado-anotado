// Totals of the first screen, and the list of customers with their balances.
import { diffDays } from '../core/dates.js';
import { searchable } from '../core/text.js';
import { buildAccount, groupBy, isOverLimit } from './account.js';
import { sumOf } from './amount.js';

/** [{ customer, account }] in alphabetical order. */
export function allAccounts({ customers, entries }, today) {
  const groups = groupBy(entries, 'customerId');
  return customers
    .map(customer => ({ customer, account: buildAccount(groups.get(customer.id) ?? [], today) }))
    .sort((a, b) => a.customer.name.localeCompare(b.customer.name, 'pt-BR'));
}

/** A customer with credit does not reduce what the others owe: credit is a separate number. */
export function dashboard(state, today) {
  const accounts = allAccounts(state, today);
  const owing = accounts.filter(({ account }) => account.balance > 0);
  const late = owing.filter(({ account }) => account.overdue > 0);
  const thisWeek = owing.filter(({ account }) => account.dueThisWeek > 0);
  const total = (list, key) => sumOf(list.map(({ account }) => ({ cents: account[key] })));
  return {
    receivable: total(owing, 'balance'),
    owing: owing.length,
    overdue: total(late, 'overdue'),
    late: late.sort((a, b) => (a.account.overdueSince < b.account.overdueSince ? -1 : 1)),
    dueThisWeek: total(thisWeek, 'dueThisWeek'),
    thisWeek,
    credit: -total(
      accounts.filter(({ account }) => account.balance < 0),
      'balance'
    ),
    receivedThisMonth: sumOf(
      state.entries.filter(
        entry => entry.type === 'payment' && !entry.reversed && entry.date.startsWith(today.slice(0, 7))
      )
    ),
    overLimit: accounts.filter(({ customer, account }) => isOverLimit(customer, account.balance)),
  };
}

/** By name, without accents, or by phone number. */
export function searchCustomers(accounts, text) {
  const wanted = searchable(text).trim();
  const digits = wanted.replace(/\D/g, '');
  if (!wanted) return accounts;
  return accounts.filter(
    ({ customer }) =>
      searchable(customer.name).includes(wanted) ||
      (digits.length > 2 && customer.phone.replace(/\D/g, '').includes(digits))
  );
}

export const BACKUP_EVERY_DAYS = 15;
/** True when there are real records and the last copy is old, or was never made. */
export function needsBackup({ customers, entries, lastBackup }, today) {
  const real = customers.filter(customer => !customer.example);
  if (!real.length || !entries.length) return false;
  const since =
    lastBackup ||
    real
      .map(customer => customer.createdOn)
      .filter(Boolean)
      .sort()[0];
  return !since || diffDays(since, today) >= BACKUP_EVERY_DAYS;
}
