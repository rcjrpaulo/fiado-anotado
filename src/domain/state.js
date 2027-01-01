// The only entry for stored data. It receives anything and returns a valid state, keeping every record it can.
import { cleanNumber, cleanText } from '../core/text.js';
import { isIsoDate } from '../core/dates.js';
import { MAX_CENTS, sumOf } from './amount.js';
import { MAX_PARTS } from './schedule.js';
import { METHODS } from './closing.js';
import { MAX_TEMPLATE, TEMPLATES } from './messages.js';

export const LIMITS = { customers: 15 };
export const LIMITS_TEXT =
  'A versão gratuita guarda até 15 clientes, com compras e pagamentos à vontade. A completa não tem limite de clientes.';

const list = value => (Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : []);
const day = value => (isIsoDate(value) && value >= '1990-01-01' && value <= '2150-12-31' ? value : '');
const integer = (value, max) => (Number.isInteger(value) ? cleanNumber(value, { max }) : 0);

const parseShop = raw => ({
  name: cleanText(raw?.name, 60),
  document: cleanText(raw?.document, 20),
  address: cleanText(raw?.address, 120),
  phone: cleanText(raw?.phone, 20),
  pixKey: cleanText(raw?.pixKey, 77),
  pixName: cleanText(raw?.pixName, 25),
  pixCity: cleanText(raw?.pixCity, 15),
});

const parseTemplates = raw =>
  Object.fromEntries(
    Object.entries(TEMPLATES).map(([kind, { text }]) => [
      kind,
      cleanText(raw?.[kind], MAX_TEMPLATE, { multiline: true }) || text,
    ])
  );

const parseCustomer = raw => ({
  id: cleanText(raw.id, 40),
  name: cleanText(raw.name, 80) || 'Cliente sem nome',
  phone: cleanText(raw.phone, 20),
  limit: integer(raw.limit, MAX_CENTS),
  payDay: integer(raw.payDay, 31),
  note: cleanText(raw.note, 300, { multiline: true }),
  createdOn: day(raw.createdOn),
  ...(raw.example === true && { example: true }),
});

/** Installments that do not add up to the purchase are worthless: the amount of the purchase rules. */
function parseParts(raw, cents) {
  const parts = list(raw).map(part => ({ due: day(part.due), cents: integer(part.cents, MAX_CENTS) }));
  const valid = parts.length <= MAX_PARTS && parts.every(part => part.cents > 0) && sumOf(parts) === cents;
  return valid ? parts : [{ due: parts[0]?.due ?? '', cents }];
}

/** Without an amount, a date or an owner there is no record to keep: returns null. */
function parseEntry(raw) {
  const cents = integer(raw.cents, MAX_CENTS);
  const date = day(raw.date);
  const customerId = cleanText(raw.customerId, 40);
  if (!cents || !date || !customerId || !['purchase', 'payment'].includes(raw.type)) return null;
  return {
    id: cleanText(raw.id, 40),
    customerId,
    type: raw.type,
    date,
    cents,
    description: cleanText(raw.description, 120),
    corrects: cleanText(raw.corrects, 40),
    reversed: raw.reversed
      ? { date: day(raw.reversed.date) || date, reason: cleanText(raw.reversed.reason, 120) }
      : null,
    ...(raw.type === 'purchase'
      ? { parts: parseParts(raw.parts, cents) }
      : { method: Object.hasOwn(METHODS, raw.method) ? raw.method : 'other' }),
  };
}

/** Gives a new identifier to who has none or repeats one, instead of dropping the record. */
function uniqueIds(items) {
  const seen = new Set();
  for (const item of items) {
    const base = item.id || 'sem-id';
    for (let n = 2; !item.id || seen.has(item.id); n++) item.id = `${base}-${n}`;
    seen.add(item.id);
  }
  return items;
}

/** A debt whose customer vanished still is money to receive: it comes back under a customer to be renamed. */
function recoverOwners(customers, entries) {
  const known = new Set(customers.map(customer => customer.id));
  for (const { customerId } of entries) {
    if (known.has(customerId)) continue;
    known.add(customerId);
    customers.push(parseCustomer({ id: customerId, name: 'Cliente recuperado' }));
  }
}

export function parseState(raw) {
  const customers = uniqueIds(list(raw?.customers).map(parseCustomer));
  const entries = uniqueIds(list(raw?.entries).map(parseEntry).filter(Boolean));
  recoverOwners(customers, entries);
  return {
    shop: parseShop(raw?.shop),
    templates: parseTemplates(raw?.templates),
    customers,
    entries,
    lastBackup: day(raw?.lastBackup),
  };
}
