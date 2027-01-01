import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CENTS, parseSum, reais, splitCents, typed } from '../src/domain/amount.js';
import { MAX_PARTS, buildParts, endOfWeek, nextPayDay, suggestedFirstDue } from '../src/domain/schedule.js';
import { buildAccount, isOverLimit, settle, sinceSettled } from '../src/domain/account.js';
import { allAccounts, dashboard, needsBackup, searchCustomers } from '../src/domain/dashboard.js';
import { addEntry, correctEntry, removeCustomer, removeExample, reverseEntry } from '../src/domain/records.js';
import { addExample } from '../src/domain/example.js';
import { closing, toCsv } from '../src/domain/closing.js';
import { parseState } from '../src/domain/state.js';

const TODAY = '2027-01-20';
const purchase = (id, date, cents, due = '', extra = {}) => ({
  id,
  customerId: 'c',
  type: 'purchase',
  date,
  cents,
  description: id,
  corrects: '',
  reversed: null,
  parts: [{ due, cents }],
  ...extra,
});
const payment = (id, date, cents, extra = {}) => ({
  id,
  customerId: 'c',
  type: 'payment',
  date,
  cents,
  description: '',
  corrects: '',
  reversed: null,
  method: 'cash',
  ...extra,
});

test('the sum of what was typed is exact in cents', () => {
  assert.equal(parseSum('5,50 + 3,00'), 850);
  assert.equal(parseSum('0,10+0,20'), 30); // in floating point, 0.1 + 0.2 is not 0.3
  assert.equal(parseSum('1.234,56'), 123456);
  assert.equal(parseSum('R$ 10'), 1000);
  assert.equal(parseSum('5,50 + '), 550);
  assert.equal(parseSum('1,15'), 115); // 1.15 * 100 = 114.99999999999999
});

test('what is not an amount is refused, never guessed', () => {
  for (const text of ['', '+', 'abc', '0', '-5', '5,505', '5 + x', '5 + + 3', '1,2,3', null, undefined, '1000000'])
    assert.equal(parseSum(text), null, String(text));
  assert.equal(parseSum('999.999,99'), MAX_CENTS);
  assert.equal(parseSum('999.999,99 + 0,01'), null);
});

test('amounts are shown in the Brazilian way', () => {
  assert.equal(reais(123456), 'R$ 1.234,56');
  assert.equal(typed(850), '8,50');
});

test('installments add up exactly, with the extra cents in the first ones', () => {
  assert.deepEqual(splitCents(10000, 3), [3334, 3333, 3333]); // 100,00 = 33,34 + 33,33 + 33,33
  assert.deepEqual(splitCents(1001, 4), [251, 250, 250, 250]);
  for (let count = 1; count <= MAX_PARTS; count++)
    assert.equal(
      splitCents(98765, count).reduce((a, b) => a + b),
      98765
    );
});

test('the due date is the next agreed day, always after the purchase', () => {
  assert.equal(nextPayDay('2027-01-05', 10), '2027-01-10');
  assert.equal(nextPayDay('2027-01-10', 10), '2027-02-10'); // on the day itself: next month
  assert.equal(nextPayDay('2027-12-15', 10), '2028-01-10');
  assert.equal(nextPayDay('2027-02-10', 31), '2027-02-28');
  assert.equal(nextPayDay('2027-01-31', 31), '2027-02-28');
  assert.equal(nextPayDay('2027-02-28', 30), '2027-03-30');
  assert.equal(nextPayDay('2027-01-05', 0), '');
  assert.equal(suggestedFirstDue('2027-01-05', 0), '2027-02-05');
  assert.equal(suggestedFirstDue('2027-01-05', 20), '2027-01-20');
});

test('installments are one month apart and come back to the 31st after February', () => {
  assert.deepEqual(buildParts(10000, 3, '2027-01-31'), [
    { due: '2027-01-31', cents: 3334 },
    { due: '2027-02-28', cents: 3333 },
    { due: '2027-03-31', cents: 3333 },
  ]);
  assert.deepEqual(buildParts(500, 1, ''), [{ due: '', cents: 500 }]);
});

test('a payment settles first what is due first, even if it was bought later', () => {
  // A: 50,00 due Mar 10. B: 30,00 due Feb 10. Payment of 40,00 = all of B (30,00) + 10,00 of A. 40,00 of A stay open.
  const account = buildAccount(
    [
      purchase('A', '2027-01-01', 5000, '2027-03-10'),
      purchase('B', '2027-01-05', 3000, '2027-02-10'),
      payment('P', '2027-01-08', 4000),
    ],
    TODAY
  );
  assert.deepEqual(
    account.settlements.get('P').map(({ entryId, cents }) => [entryId, cents]),
    [
      ['B', 3000],
      ['A', 1000],
    ]
  );
  assert.deepEqual(
    account.open.map(({ entryId, open }) => [entryId, open]),
    [['A', 4000]]
  );
  assert.equal(account.balance, 4000);
});

test('without an agreed date, the age is the day of the purchase; same age, the one bought first', () => {
  const charge = (id, date, due) => ({ id, date, due, open: 100 });
  const charges = [
    charge('due Jan 10', '2027-01-01', '2027-01-10'),
    charge('no date, Jan 8', '2027-01-08', ''),
    charge('due Jan 10, bought later', '2027-01-09', '2027-01-10'),
    charge('no date, Jan 2', '2027-01-02', ''),
  ];
  assert.deepEqual(
    settle(charges, 400).settled.map(({ charge: { id } }) => id),
    ['no date, Jan 2', 'no date, Jan 8', 'due Jan 10', 'due Jan 10, bought later']
  );
  assert.deepEqual(settle(charges, 50), { settled: [], left: 50 }); // nothing left to settle
});

test('the running balance follows the dates, not the order of typing', () => {
  const { rows } = buildAccount(
    [
      purchase('b', '2027-01-10', 2000),
      payment('p', '2027-01-12', 1500),
      purchase('a', '2027-01-02', 1000), // written down last, happened first
    ],
    TODAY
  );
  // 10,00; 10 + 20 = 30,00; 30 - 15 = 15,00
  assert.deepEqual(
    rows.map(({ entry, balance }) => [entry.id, balance]),
    [
      ['a', 1000],
      ['b', 3000],
      ['p', 1500],
    ]
  );
});

test('what was paid in excess becomes credit and settles the next purchase', () => {
  // Owed 10,00 and paid 25,00: credit of 15,00. Buys 20,00: 5,00 stay open.
  const entries = [purchase('a', '2027-01-02', 1000), payment('p', '2027-01-03', 2500)];
  assert.equal(buildAccount(entries, TODAY).balance, -1500);
  const account = buildAccount([...entries, purchase('b', '2027-01-04', 2000, '2027-01-10')], TODAY);
  assert.equal(account.balance, 500);
  assert.equal(account.open[0].open, 500);
  assert.equal(account.overdue, 500);
});

test('due today is not late; the week is today and six more days', () => {
  assert.equal(endOfWeek(TODAY), '2027-01-26');
  const account = buildAccount(
    [
      purchase('yesterday', '2027-01-01', 100, '2027-01-19'),
      purchase('today', '2027-01-01', 200, '2027-01-20'),
      purchase('sixth day', '2027-01-01', 400, '2027-01-26'),
      purchase('seventh day', '2027-01-01', 800, '2027-01-27'),
      purchase('no date', '2027-01-01', 1600),
    ],
    TODAY
  );
  assert.equal(account.overdue, 100);
  assert.equal(account.overdueSince, '2027-01-19');
  assert.equal(account.dueThisWeek, 600); // 2,00 + 4,00
  assert.equal(account.nextDue, '2027-01-20');
  assert.equal(account.nextAmount, 200);
  assert.equal(account.balance, 3100);
});

test('the overdue amount is what is left of each installment, not the whole purchase', () => {
  // 90,00 in 3 (Dec 10, Jan 10, Feb 10), 40,00 paid: 1st settled, 20,00 left of the 2nd, 30,00 still to come.
  const parts = buildParts(9000, 3, '2026-12-10');
  const account = buildAccount(
    [purchase('a', '2026-11-10', 9000, '', { parts }), payment('p', '2026-12-10', 4000)],
    TODAY
  );
  assert.equal(account.overdue, 2000);
  assert.equal(account.nextAmount, 3000);
  assert.deepEqual(
    account.open.map(({ number, of }) => `${number}/${of}`),
    ['2/3', '3/3']
  );
});

test('a reversed entry stays in the statement and changes nothing', () => {
  const reversed = { date: '2027-01-06', reason: '' };
  const account = buildAccount(
    [
      purchase('a', '2027-01-02', 1000),
      purchase('wrong', '2027-01-03', 90000, '', { reversed }),
      payment('wrong too', '2027-01-04', 700, { reversed }),
    ],
    TODAY
  );
  assert.equal(account.rows.length, 3);
  assert.equal(account.balance, 1000);
  assert.equal(account.open.length, 1);
  assert.equal(account.settlements.size, 0);
});

test('the short statement starts after the last time the account was settled', () => {
  const entries = [
    purchase('a', '2027-01-02', 1000),
    payment('p', '2027-01-03', 1000),
    purchase('b', '2027-01-04', 500),
    purchase('c', '2027-01-05', 500),
  ];
  const ids = list => sinceSettled(buildAccount(list, TODAY)).map(({ entry }) => entry.id);
  assert.deepEqual(ids(entries), ['b', 'c']);
  assert.deepEqual(ids(entries.slice(0, 1)), ['a']);
  assert.deepEqual(ids(entries.slice(0, 2)), ['a', 'p']); // settled now: shows everything
});

test('the limit is passed above it, not on it, and zero means no limit', () => {
  assert.equal(isOverLimit({ limit: 1000 }, 1000), false);
  assert.equal(isOverLimit({ limit: 1000 }, 1001), true);
  assert.equal(isOverLimit({ limit: 0 }, 999999), false);
});

const customer = (id, name, extra = {}) => ({
  id,
  name,
  phone: '',
  limit: 0,
  payDay: 0,
  note: '',
  createdOn: '2027-01-01',
  ...extra,
});

test('totals of the first screen', () => {
  const of = (customerId, entry) => ({ ...entry, customerId });
  const state = {
    customers: [
      customer('1', 'Zé', { limit: 1000 }),
      customer('2', 'Ágata'),
      customer('3', 'Bia'),
      customer('4', 'Caio'),
    ],
    entries: [
      of('1', purchase('a', '2026-12-01', 3000, '2027-01-10')),
      of('2', purchase('b', '2026-12-01', 5000, '2027-01-05')),
      of('2', purchase('c', '2026-12-01', 700, '2027-01-22')),
      of('3', payment('d', '2027-01-02', 400)),
      of('1', payment('e', '2026-12-31', 1000)), // last month: does not count as received in January
      of('1', payment('f', '2027-01-15', 9900, { reversed: { date: TODAY, reason: '' } })),
    ],
  };
  const totals = dashboard(state, TODAY);
  // Zé: 30 - 10 = 20,00. Ágata: 57,00. Bia has 4,00 of credit, which does not reduce what the others owe.
  assert.equal(totals.receivable, 7700);
  assert.equal(totals.owing, 2);
  assert.equal(totals.credit, 400);
  assert.equal(totals.overdue, 7000); // 20,00 + 50,00
  assert.deepEqual(
    totals.late.map(item => item.customer.name),
    ['Ágata', 'Zé'] // the oldest debt first
  );
  assert.equal(totals.dueThisWeek, 700);
  assert.equal(totals.receivedThisMonth, 400);
  assert.deepEqual(
    totals.overLimit.map(item => item.customer.name),
    ['Zé']
  );
  assert.deepEqual(
    allAccounts(state, TODAY).map(item => item.customer.name),
    ['Ágata', 'Bia', 'Caio', 'Zé']
  );
});

test('search ignores accents and finds phone numbers', () => {
  const accounts = [
    { customer: customer('1', 'João Conceição', { phone: '(00) 90000-1234' }) },
    { customer: customer('2', 'Maria', { phone: '(00) 90000-5678' }) },
  ];
  const names = text => searchCustomers(accounts, text).map(item => item.customer.name);
  assert.deepEqual(names('conceicao'), ['João Conceição']);
  assert.deepEqual(names('JOÃO'), ['João Conceição']);
  assert.deepEqual(names('0000-5678'), ['Maria']);
  assert.deepEqual(names('00'), []); // two digits would match almost everyone
  assert.equal(names(' ').length, 2);
});

test('the backup is remembered after 15 days, only when there is something real to lose', () => {
  const entries = [purchase('a', '2027-01-02', 1000)];
  const real = [customer('1', 'Zé', { createdOn: '2027-01-05' })];
  assert.equal(needsBackup({ customers: real, entries, lastBackup: '' }, '2027-01-19'), false);
  assert.equal(needsBackup({ customers: real, entries, lastBackup: '' }, TODAY), true);
  assert.equal(needsBackup({ customers: real, entries, lastBackup: '2027-01-06' }, TODAY), false);
  assert.equal(needsBackup({ customers: real, entries: [], lastBackup: '' }, TODAY), false);
  assert.equal(needsBackup({ customers: [{ ...real[0], example: true }], entries, lastBackup: '' }, TODAY), false);
  assert.equal(needsBackup({ customers: [{ ...real[0], createdOn: '' }], entries, lastBackup: '' }, TODAY), true);
});

test('correcting keeps the wrong entry, reversed, and links the right one', () => {
  const state = { customers: [customer('c', 'Zé')], entries: [purchase('old', '2027-01-02', 9000)] };
  const right = { id: 'new', date: '2027-01-02', cents: 900, description: 'pão', parts: [{ due: '', cents: 900 }] };
  assert.equal(correctEntry(state, 'old', right, { date: TODAY, reason: 'zero a mais' }), true);
  assert.equal(state.entries.length, 2);
  assert.equal(state.entries[0].cents, 9000);
  assert.deepEqual(state.entries[0].reversed, { date: TODAY, reason: 'zero a mais' });
  assert.equal(state.entries[1].corrects, 'old');
  assert.equal(state.entries[1].customerId, 'c');
  assert.equal(buildAccount(state.entries, TODAY).balance, 900);
  // Twice, or something that does not exist: nothing happens.
  assert.equal(correctEntry(state, 'old', right, { date: TODAY, reason: '' }), false);
  assert.equal(reverseEntry(state, 'x', { date: TODAY, reason: '' }), false);
  assert.equal(state.entries.length, 2);
});

test('erasing a customer takes the history along and leaves the others', () => {
  const state = {
    customers: [customer('c', 'Zé'), customer('d', 'Bia')],
    entries: [purchase('a', '2027-01-02', 1), { ...purchase('b', '2027-01-02', 2), customerId: 'd' }],
  };
  removeCustomer(state, 'c');
  assert.deepEqual([state.customers.length, state.entries.length, state.entries[0].id], [1, 1, 'b']);
});

test('the example fits the stored format and leaves without touching the real records', () => {
  const state = parseState({ customers: [customer('c', 'Zé')], entries: [purchase('a', '2027-01-02', 1)] });
  const before = structuredClone(state);
  addExample(state, TODAY);
  assert.deepEqual(parseState(state), state);
  const totals = dashboard(state, TODAY);
  // Rosa 45,90 + 18,50 - 30,00 = 34,40. Tião 87,00 (late) + 32,00 = 119,00. Marlene 100,00. Zé 0,01.
  assert.equal(totals.receivable, 3440 + 11900 + 10000 + 1);
  assert.equal(totals.overdue, 8700);
  assert.equal(totals.overLimit.length, 1);
  removeExample(state);
  assert.deepEqual(state, before);
});

test('closing of the day and of the month', () => {
  const entries = [
    purchase('a', '2027-01-19', 1000),
    purchase('b', '2027-01-20', 2550),
    payment('c', '2027-01-20', 700, { method: 'pix' }),
    payment('d', '2027-01-20', 300),
    payment('e', '2027-01-20', 50, { method: 'pix' }),
    purchase('f', '2027-01-20', 99900, '', { reversed: { date: TODAY, reason: '' } }),
    purchase('g', '2027-02-01', 1),
  ];
  const day = closing(entries, '2027-01-20');
  assert.deepEqual([day.sold, day.purchases, day.received, day.payments, day.reversed], [2550, 1, 1050, 3, 1]);
  assert.deepEqual(day.byMethod, [
    { method: 'cash', cents: 300 },
    { method: 'pix', cents: 750 },
  ]);
  const month = closing(entries, '2027-01');
  assert.equal(month.sold, 3550);
  assert.deepEqual(month.days, [
    { date: '2027-01-19', sold: 1000, received: 0 },
    { date: '2027-01-20', sold: 2550, received: 1050 },
  ]);
  assert.equal(closing(entries, '2026-01').entries.length, 0);
});

test('the spreadsheet opens right in Excel and never runs a formula typed as a name', () => {
  const state = { customers: [customer('c', '=HYPERLINK("http://x")'), customer('d', 'Bia; a "boa"')], entries: [] };
  addEntry(state, purchase('a', '2027-01-20', 123456, '', { description: '-2+3' }));
  addEntry(state, { ...payment('b', '2027-01-21', 50), customerId: 'd' });
  addEntry(state, { ...payment('z', '2027-01-22', 50), customerId: 'gone' });
  reverseEntry(state, 'b', { date: '2027-01-22', reason: '' });
  assert.equal(
    toCsv(state.entries, state.customers),
    '\ufeffData;Cliente;Tipo;Descrição;Compra;Pagamento;Forma;Situação\r\n' +
      `20/01/2027;"'=HYPERLINK(""http://x"")";Compra;'-2+3;1234,56;;;Válido\r\n` +
      '21/01/2027;"Bia; a ""boa""";Pagamento;;;0,50;Dinheiro;Estornado em 22/01/2027\r\n' +
      '22/01/2027;;Pagamento;;;0,50;Dinheiro;Válido\r\n'
  );
});
