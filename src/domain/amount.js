// Amounts are whole cents everywhere in this product: adding integers never loses or invents a cent.
import { brl, decimal, parseNumber, round } from '../core/money.js';

/** R$ 999.999,99: above this it is a typing mistake, not a purchase on a tab. */
export const MAX_CENTS = 99_999_999;

export const reais = cents => brl(cents / 100);
/** 850 -> "8,50", for filling a field. */
export const typed = cents => decimal(cents / 100);

/** Cents of one typed number, or null when it is not a positive amount with at most two decimal places. */
function parseCents(text) {
  const value = parseNumber(text);
  if (value === null || value <= 0 || round(value) !== value) return null;
  const cents = Math.round(value * 100);
  return cents <= MAX_CENTS ? cents : null;
}

/** "5,50 + 3,00" -> 850. A plus sign left at the end is ignored. Returns null when any part is not an amount. */
export function parseSum(text) {
  const pieces = String(text ?? '')
    .replace(/\+\s*$/, '')
    .split('+')
    .map(parseCents);
  if (pieces.includes(null)) return null;
  const total = pieces.reduce((sum, cents) => sum + cents, 0);
  return total <= MAX_CENTS ? total : null;
}

/** Splits in equal parts that add up exactly. The leftover cents go to the first parts: 100,00 in 3 = 33,34 + 33,33 + 33,33. */
export function splitCents(total, count) {
  const base = Math.floor(total / count);
  const leftover = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < leftover ? 1 : 0));
}

export const sumOf = (items, key = 'cents') => items.reduce((sum, item) => sum + item[key], 0);
