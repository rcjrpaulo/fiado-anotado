// When each purchase, or each installment of it, is due.
import { addDays, addMonths, daysInMonth } from '../core/dates.js';
import { splitCents } from './amount.js';

export const MAX_PARTS = 36;

/** The agreed day in the month of `iso`, pulled back when the month is shorter (day 31 in February = the last one). */
function dayInMonth(iso, day) {
  const last = daysInMonth(+iso.slice(0, 4), +iso.slice(5, 7));
  return `${iso.slice(0, 7)}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** First agreed day after the purchase. Bought on the day itself: due next month. Without an agreed day, ''. */
export function nextPayDay(date, payDay) {
  if (!payDay) return '';
  const sameMonth = dayInMonth(date, payDay);
  return sameMonth > date ? sameMonth : dayInMonth(addMonths(`${date.slice(0, 7)}-01`, 1), payDay);
}

/** First due date suggested for a purchase in installments: the agreed day, or one month later. */
export const suggestedFirstDue = (date, payDay) => nextPayDay(date, payDay) || addMonths(date, 1);

/** Installments one month apart, counted from the first one, so that Jan 31, Feb 28 goes back to Mar 31. */
export const buildParts = (cents, count, firstDue) =>
  splitCents(cents, count).map((part, i) => ({ due: firstDue && addMonths(firstDue, i), cents: part }));

/** "This week" is today and the six days after it. */
export const endOfWeek = today => addDays(today, 6);
