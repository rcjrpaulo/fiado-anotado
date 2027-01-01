// The account of one customer: statement with running balance and which purchases each payment settled.
import { endOfWeek } from './schedule.js';
import { sumOf } from './amount.js';

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
/** In the order things happened. Same day: the order they were written down (sort is stable). */
export const inOrder = entries => [...entries].sort(byDate);

/** Map of lists. Map.groupBy only exists in recent browsers, and this audience keeps old phones. */
export function groupBy(items, key) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item[key])) groups.set(item[key], []);
    groups.get(item[key]).push(item);
  }
  return groups;
}

/** What decides the age of a debt: its due date or, when none was agreed, the day of the purchase. */
const ageOf = charge => charge.due || charge.date;
const byAge = (a, b) => (ageOf(a) < ageOf(b) ? -1 : ageOf(a) > ageOf(b) ? 1 : byDate(a, b));

/** Takes `cents` out of the open charges, oldest first. Returns what was settled and what was left over. */
export function settle(charges, cents) {
  let left = cents;
  const settled = [];
  for (const charge of charges.filter(c => c.open > 0).sort(byAge)) {
    if (!left) break;
    const used = Math.min(left, charge.open);
    charge.open -= used;
    left -= used;
    settled.push({ charge, cents: used });
  }
  return { settled, left };
}

/** One charge per installment. */
const chargesOf = entry =>
  entry.parts.map((part, i) => ({
    entryId: entry.id,
    description: entry.description,
    date: entry.date,
    number: i + 1,
    of: entry.parts.length,
    due: part.due,
    cents: part.cents,
    open: part.cents,
  }));

/**
 * Walks the entries in order. Each payment settles the oldest charges that exist at that moment; what is left over
 * becomes credit, used by the next purchases. Reversed entries stay in the statement and change nothing.
 */
export function buildAccount(entries, today) {
  const charges = [];
  const settlements = new Map();
  let balance = 0;
  let credit = 0;
  const rows = inOrder(entries).map(entry => {
    if (entry.reversed) return { entry, balance };
    if (entry.type === 'payment') {
      const { settled, left } = settle(charges, entry.cents);
      settlements.set(
        entry.id,
        settled.map(({ charge, cents }) => ({ ...charge, cents }))
      );
      credit += left;
      balance -= entry.cents;
    } else {
      charges.push(...chargesOf(entry));
      credit = settle(charges, credit).left;
      balance += entry.cents;
    }
    return { entry, balance };
  });
  const open = charges.filter(charge => charge.open > 0).sort(byAge);
  const pick = test => open.filter(test);
  const overdue = pick(charge => charge.due && charge.due < today);
  const upcoming = pick(charge => charge.due >= today && charge.due);
  const nextDue = upcoming[0]?.due ?? '';
  return {
    rows,
    open,
    settlements,
    balance,
    overdue: sumOf(overdue, 'open'),
    overdueSince: overdue[0]?.due ?? '',
    dueThisWeek: sumOf(
      upcoming.filter(charge => charge.due <= endOfWeek(today)),
      'open'
    ),
    nextDue,
    nextAmount: sumOf(
      upcoming.filter(charge => charge.due === nextDue),
      'open'
    ),
  };
}

/** Rows after the last time the account was settled. An account that owes nothing now shows everything. */
export function sinceSettled({ rows, balance }) {
  if (balance <= 0) return rows;
  return rows.slice(rows.findLastIndex(row => row.balance <= 0) + 1);
}

export const isOverLimit = (customer, balance) => customer.limit > 0 && balance > customer.limit;
