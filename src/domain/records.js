// Changes to the records. They receive the state (a copy the store hands over) and change it.
// An entry is never edited or erased: it is reversed, and the reversed one stays in the statement.

/** Dated debt (purchase) or money received (payment). `corrects` points to the entry this one replaced. */
export function addEntry(state, { id, customerId, type, date, cents, description, parts, method, corrects = '' }) {
  state.entries.push({
    id,
    customerId,
    type,
    date,
    cents,
    description,
    corrects,
    reversed: null,
    ...(type === 'purchase' ? { parts } : { method }),
  });
}

/** Cancels the effect of an entry, keeping what it was. Reversing twice changes nothing. */
export function reverseEntry(state, id, { date, reason }) {
  const entry = state.entries.find(item => item.id === id);
  if (!entry || entry.reversed) return false;
  entry.reversed = { date, reason };
  return true;
}

/** Reverses the wrong entry and writes the right one, linked to it. */
export function correctEntry(state, id, corrected, { date, reason }) {
  const old = state.entries.find(entry => entry.id === id);
  if (!reverseEntry(state, id, { date, reason })) return false;
  addEntry(state, { ...corrected, customerId: old.customerId, type: old.type, corrects: id });
  return true;
}

/** Erases the customer with the whole history: the only real deletion, for who asks to have the data removed. */
export function removeCustomer(state, id) {
  state.customers = state.customers.filter(customer => customer.id !== id);
  state.entries = state.entries.filter(entry => entry.customerId !== id);
}

export const removeExample = state =>
  state.customers.filter(customer => customer.example).forEach(customer => removeCustomer(state, customer.id));
