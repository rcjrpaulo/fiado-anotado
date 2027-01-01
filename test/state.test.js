import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_CENTS } from '../src/domain/amount.js';
import { TEMPLATES } from '../src/domain/messages.js';
import { parseState } from '../src/domain/state.js';

const EMPTY = {
  shop: { name: '', document: '', address: '', phone: '', pixKey: '', pixName: '', pixCity: '' },
  templates: {
    reminder: TEMPLATES.reminder.text,
    overdue: TEMPLATES.overdue.text,
    thanks: TEMPLATES.thanks.text,
  },
  customers: [],
  entries: [],
  lastBackup: '',
};

/** Format of version 1. Never change it: it is what is stored on the phones. */
const STORED = {
  shop: {
    name: 'Mercadinho',
    document: '00.000.000/0000-00',
    address: 'Rua A, 1',
    phone: '(00) 3000-0000',
    pixKey: 'loja@exemplo.com',
    pixName: 'Loja',
    pixCity: 'Recife',
  },
  templates: { reminder: 'a {nome}', overdue: 'b\nc', thanks: 'd' },
  customers: [
    { id: 'c1', name: 'Zé', phone: '(00) 90000-0000', limit: 5000, payDay: 10, note: 'oi', createdOn: '2027-01-01' },
    { id: 'c2', name: 'Ex', phone: '', limit: 0, payDay: 0, note: '', createdOn: '2027-01-01', example: true },
  ],
  entries: [
    {
      id: 'e1',
      customerId: 'c1',
      type: 'purchase',
      date: '2027-01-02',
      cents: 300,
      description: 'pão',
      corrects: '',
      reversed: { date: '2027-01-03', reason: 'engano' },
      parts: [
        { due: '2027-02-10', cents: 150 },
        { due: '2027-03-10', cents: 150 },
      ],
    },
    {
      id: 'e2',
      customerId: 'c1',
      type: 'payment',
      date: '2027-01-04',
      cents: 100,
      description: '',
      corrects: 'e1',
      reversed: null,
      method: 'pix',
    },
  ],
  lastBackup: '2027-01-05',
};

test('the stored format opens exactly as it was saved', () => {
  assert.deepEqual(parseState(structuredClone(STORED)), STORED);
});

test('garbage becomes an empty notebook', () => {
  for (const raw of [null, undefined, 5, 'x', [], true, { customers: 1, entries: 'a', shop: [], templates: null }])
    assert.deepEqual(parseState(raw), EMPTY);
});

test('a bad record does not take the good ones along', () => {
  const [, good] = STORED.entries;
  const bad = [
    null,
    7,
    {},
    { ...good, cents: -1 },
    { ...good, cents: 0 },
    { ...good, cents: 1.5 },
    { ...good, cents: '100' },
    { ...good, cents: MAX_CENTS + 1 },
    { ...good, cents: Infinity },
    { ...good, date: '2027-02-30' },
    { ...good, date: '0001-01-01' },
    { ...good, customerId: {} },
    { ...good, type: 'gift' },
  ];
  const state = parseState({ customers: [null, 3, STORED.customers[0]], entries: [...bad, good, ...bad] });
  assert.deepEqual(state.entries, [good]);
  assert.deepEqual(state.customers, [STORED.customers[0]]);
});

test('wrong fields of a customer go back to neutral and the customer stays', () => {
  const [customer] = parseState({
    customers: [
      { id: 9, name: ['x'], phone: 1, limit: -5, payDay: 40, note: null, createdOn: 'x', example: 'yes', zz: 1 },
    ],
  }).customers;
  assert.deepEqual(customer, {
    id: '9',
    name: 'Cliente sem nome',
    phone: '1',
    limit: 0,
    payDay: 0,
    note: '',
    createdOn: '',
  });
});

test('installments that do not add up give way to the amount of the purchase', () => {
  const entry = STORED.entries[0];
  const parts = value =>
    parseState({ customers: STORED.customers, entries: [{ ...entry, parts: value }] }).entries[0].parts;
  assert.deepEqual(parts([{ due: '2027-02-10', cents: 299 }]), [{ due: '2027-02-10', cents: 300 }]);
  assert.deepEqual(parts([{ due: 'x', cents: 300 }]), [{ due: '', cents: 300 }]);
  assert.deepEqual(parts('x'), [{ due: '', cents: 300 }]);
  assert.deepEqual(
    parts([
      { due: '', cents: 300 },
      { due: '', cents: 0 },
    ]),
    [{ due: '', cents: 300 }]
  );
  assert.equal(parts(Array.from({ length: 300 }, () => ({ due: '', cents: 1 }))).length, 1); // above the maximum
});

test('a debt without its customer comes back under a customer to be renamed', () => {
  const state = parseState({ entries: STORED.entries });
  assert.deepEqual(
    state.customers.map(({ id, name }) => [id, name]),
    [['c1', 'Cliente recuperado']]
  );
  assert.equal(state.entries.length, 2);
});

test('repeated or missing identifiers are replaced, and parsing again changes nothing', () => {
  const [entry] = STORED.entries;
  const state = parseState({
    customers: [STORED.customers[0], STORED.customers[0], { name: 'Sem id' }, { name: 'Outro' }],
    entries: [entry, entry, { ...entry, id: '' }],
  });
  assert.deepEqual(
    state.customers.map(({ id }) => id),
    ['c1', 'c1-2', 'sem-id-2', 'sem-id-3']
  );
  assert.deepEqual(
    state.entries.map(({ id }) => id),
    ['e1', 'e1-2', 'sem-id-2']
  );
  assert.deepEqual(parseState(structuredClone(state)), state);
});

test('a damaged reversal still is a reversal: the amount does not come back to the balance', () => {
  const entry = { ...STORED.entries[1], reversed: true, method: 'toString' };
  const [parsed] = parseState({ customers: STORED.customers, entries: [entry] }).entries;
  assert.deepEqual(parsed.reversed, { date: '2027-01-04', reason: '' });
  assert.equal(parsed.method, 'other');
});
