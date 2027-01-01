// Invented customers that show the app working. They are marked and leave with one tap.
import { addDays } from '../core/dates.js';
import { addEntry } from './records.js';
import { buildParts } from './schedule.js';

// Area code 00 does not exist: no real person has these phones.
const CUSTOMERS = [
  { id: 'ex-rosa', name: 'Rosa do 12 (exemplo)', phone: '(00) 90000-0001', limit: 20000, payDay: 10 },
  { id: 'ex-tiao', name: 'Tião da Oficina (exemplo)', phone: '(00) 90000-0002', limit: 10000, payDay: 5 },
  { id: 'ex-marlene', name: 'Marlene (exemplo)', phone: '(00) 90000-0003', limit: 0, payDay: 0 },
];

/** Adds the example around `today`, without touching what already exists. */
export function addExample(state, today) {
  const ago = days => addDays(today, -days);
  CUSTOMERS.forEach(customer => state.customers.push({ ...customer, note: '', createdOn: today, example: true }));
  const purchase = (id, customerId, days, cents, description, parts) =>
    addEntry(state, { id, customerId, type: 'purchase', date: ago(days), cents, description, parts });
  const payment = (id, customerId, days, cents, method) =>
    addEntry(state, { id, customerId, type: 'payment', date: ago(days), cents, description: '', method });
  purchase('ex-1', 'ex-rosa', 20, 4590, 'Arroz, óleo e café', buildParts(4590, 1, addDays(today, 3)));
  purchase('ex-2', 'ex-rosa', 6, 1850, 'Pão e leite', buildParts(1850, 1, addDays(today, 3)));
  payment('ex-3', 'ex-rosa', 2, 3000, 'pix');
  purchase('ex-4', 'ex-tiao', 40, 8700, 'Mantimentos do mês', buildParts(8700, 1, ago(12)));
  purchase('ex-5', 'ex-tiao', 8, 3200, 'Refrigerante e gelo', buildParts(3200, 1, addDays(today, 18)));
  purchase('ex-6', 'ex-marlene', 3, 10000, 'Kit de panelas', buildParts(10000, 3, addDays(today, 27)));
}
