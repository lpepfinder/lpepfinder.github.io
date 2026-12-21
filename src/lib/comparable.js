import { convert } from './currency.js';

/**
 * Value to compare prices across currencies: euro cents. A price in a currency without a known rate can't be compared:
 * it sorts after every price that can (never as if it were euros), and before a missing one. Without any rates, raw cents.
 */
export const UNKNOWN = 1e15;
export function comparable(cents, from, rates) {
  if (cents == null) return Infinity;
  const euros = convert(cents, from, 'EUR', rates);
  if (euros != null) return euros;
  return from && rates && Object.keys(rates).length ? UNKNOWN + cents : cents;
}
