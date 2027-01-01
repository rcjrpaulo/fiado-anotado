// Closing of the day and of the month, and the spreadsheet file.
import { brDate } from '../core/dates.js';
import { decimal } from '../core/money.js';
import { groupBy, inOrder } from './account.js';
import { sumOf } from './amount.js';

export const METHODS = { cash: 'Dinheiro', pix: 'Pix', card: 'Cartão', other: 'Outro' };

/** `period` is a day ("2027-01-05") or a month ("2027-01"). Reversed entries do not add up, but are counted. */
export function closing(entries, period) {
  const inPeriod = inOrder(entries.filter(entry => entry.date.startsWith(period)));
  const valid = inPeriod.filter(entry => !entry.reversed);
  const purchases = valid.filter(entry => entry.type === 'purchase');
  const payments = valid.filter(entry => entry.type === 'payment');
  const days = [...groupBy(valid, 'date')].map(([date, list]) => ({
    date,
    sold: sumOf(list.filter(entry => entry.type === 'purchase')),
    received: sumOf(list.filter(entry => entry.type === 'payment')),
  }));
  return {
    entries: inPeriod,
    sold: sumOf(purchases),
    purchases: purchases.length,
    received: sumOf(payments),
    payments: payments.length,
    reversed: inPeriod.length - valid.length,
    byMethod: Object.keys(METHODS)
      .map(method => ({ method, cents: sumOf(payments.filter(entry => entry.method === method)) }))
      .filter(({ cents }) => cents > 0),
    days,
  };
}

/** Text that starts like a formula would run in the spreadsheet: the quote in front turns it back into text. */
const cell = text => {
  const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return /[";\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Semicolons, comma in the amounts and the UTF-8 mark: it opens right in the Brazilian Excel. */
export function toCsv(entries, customers) {
  const names = new Map(customers.map(({ id, name }) => [id, name]));
  const rows = inOrder(entries).map(entry => [
    brDate(entry.date),
    cell(names.get(entry.customerId) ?? ''),
    entry.type === 'purchase' ? 'Compra' : 'Pagamento',
    cell(entry.description),
    entry.type === 'purchase' ? decimal(entry.cents / 100).replace('.', '') : '',
    entry.type === 'payment' ? decimal(entry.cents / 100).replace('.', '') : '',
    METHODS[entry.method] ?? '',
    entry.reversed ? `Estornado em ${brDate(entry.reversed.date)}` : 'Válido',
  ]);
  const header = ['Data', 'Cliente', 'Tipo', 'Descrição', 'Compra', 'Pagamento', 'Forma', 'Situação'];
  return '\ufeff' + [header, ...rows].map(row => row.join(';')).join('\r\n') + '\r\n';
}
