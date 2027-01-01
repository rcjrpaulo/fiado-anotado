// Writes down a purchase or a payment, and corrects one already written.
import { h, replace } from '../kit/dom.js';
import { button, confirmDialog, field, form, showErrors, toast } from '../kit/widgets.js';
import { newId } from '../../core/text.js';
import { brDate, isIsoDate } from '../../core/dates.js';
import { buildAccount, isOverLimit } from '../../domain/account.js';
import { parseSum, reais, typed } from '../../domain/amount.js';
import { METHODS } from '../../domain/closing.js';
import { addEntry, correctEntry } from '../../domain/records.js';
import { MAX_PARTS, buildParts, nextPayDay, suggestedFirstDue } from '../../domain/schedule.js';
import { balanceText } from '../../domain/statement.js';
import { amountPad, AMOUNT_ERROR } from './amount-pad.js';
import { findCustomer, missingScreen, save, screen, today } from './shared.js';
import { pickerScreen } from './customers.js';

/** Account as it is without the entry being corrected, so that the preview does not count it twice. */
const accountOf = ({ store }, customer, except) =>
  buildAccount(
    store.get().entries.filter(entry => entry.customerId === customer.id && entry.id !== except),
    today()
  );

const dateError = date => {
  if (!isIsoDate(date) || date < '1990-01-01') return 'Informe a data.';
  return date > today() ? 'A data não pode ser depois de hoje.' : '';
};

function dueError({ date, count, firstDue }) {
  if (!firstDue) return count > 1 ? 'Informe o vencimento da primeira parcela.' : '';
  if (!isIsoDate(firstDue)) return 'Informe uma data válida ou deixe em branco.';
  return firstDue < date ? 'O vencimento não pode ser antes da compra.' : '';
}

function countError({ count }, cents) {
  if (!(count >= 1 && count <= MAX_PARTS)) return `Informe de 1 a ${MAX_PARTS} parcelas.`;
  return cents && cents < count ? 'O valor é pequeno demais para tantas parcelas.' : '';
}

/** Messages by field; an empty one means the field is fine. */
const entryErrors = (values, cents, isPurchase) => ({
  amount: cents ? '' : AMOUNT_ERROR,
  date: dateError(values.date),
  ...(isPurchase && { count: countError(values, cents), firstDue: dueError(values) }),
});

/** Date, due date and installments stay folded: most purchases need none of them. */
function purchaseOptions(customer, entry) {
  const date = entry?.date ?? today();
  const count = field({
    label: 'Em quantas parcelas',
    name: 'count',
    kind: 'integer',
    value: entry?.parts.length ?? 1,
  });
  const due = field({
    label: 'Vencimento (ou da 1ª parcela)',
    name: 'firstDue',
    kind: 'date',
    value: entry ? entry.parts[0].due : nextPayDay(date, customer.payDay),
    hint: 'Em branco: sem data combinada. Nunca aparece como vencido.',
  });
  const dateField = field({ label: 'Data da compra', name: 'date', kind: 'date', value: date, max: today() });
  const [countInput, dueInput, dateInput] = [count, due, dateField].map(box => box.querySelector('input'));
  countInput.addEventListener('input', () => {
    if (Number(countInput.value) > 1 && !dueInput.value && isIsoDate(dateInput.value))
      dueInput.value = suggestedFirstDue(dateInput.value, customer.payDay);
  });
  // Changing the day of the purchase moves the suggested due date, unless the person chose another one.
  let suggested = dueInput.value;
  dateInput.addEventListener('change', () => {
    if (entry || dueInput.value !== suggested || !isIsoDate(dateInput.value)) return;
    suggested = nextPayDay(dateInput.value, customer.payDay);
    dueInput.value = suggested;
  });
  return h(
    'details',
    { class: 'more', open: Boolean(entry) },
    h('summary', null, 'Data, vencimento e parcelas'),
    h('div', { class: 'grid' }, dateField, due, count)
  );
}

const paymentOptions = entry =>
  h(
    'div',
    { class: 'grid' },
    field({
      label: 'Como pagou',
      name: 'method',
      kind: 'select',
      value: entry?.method ?? 'cash',
      options: Object.entries(METHODS),
    }),
    field({ label: 'Data do pagamento', name: 'date', kind: 'date', value: entry?.date ?? today(), max: today() })
  );

function shortcuts(account, pad) {
  const choices = [
    [account.balance, 'Pagou tudo'],
    [account.overdue < account.balance ? account.overdue : 0, 'Pagou o vencido'],
  ].filter(([cents]) => cents > 0);
  return (
    choices.length > 0 &&
    h(
      'div',
      { class: 'actions shortcuts' },
      choices.map(([cents, label]) => button(`${label}: ${reais(cents)}`, () => pad.set(typed(cents))))
    )
  );
}

/** What the account becomes if this is saved, updated at each key. */
function previewText({ customer, account, isPurchase, cents, values }) {
  if (!cents) return [balanceText(account.balance)];
  const balance = account.balance + (isPurchase ? cents : -cents);
  const lines = [`Depois de anotar. ${balanceText(balance)}`];
  if (!isPurchase) return lines;
  const { count, firstDue } = values;
  if (count > 1 && count <= MAX_PARTS && cents >= count && isIsoDate(firstDue))
    lines.push(
      buildParts(cents, count, firstDue)
        .map((part, i) => `${i + 1}ª ${brDate(part.due)} ${reais(part.cents)}`)
        .join(' · ')
    );
  if (isOverLimit(customer, balance)) lines.push(`Passa do limite combinado, que é ${reais(customer.limit)}.`);
  return lines;
}

/** Asks only when something looks wrong. Returns whether to go on. */
function confirmUnusual({ customer, account, isPurchase, cents }) {
  const balance = account.balance + (isPurchase ? cents : -cents);
  if (isPurchase && isOverLimit(customer, balance))
    return confirmDialog({
      title: 'Passar do limite?',
      text: `A conta vai para ${reais(balance)} e o limite combinado é ${reais(customer.limit)}.`,
      confirmLabel: 'Anotar mesmo assim',
    });
  if (!isPurchase && balance < 0)
    return confirmDialog({
      title: 'Pagamento maior que a dívida?',
      text: `Vão sobrar ${reais(-balance)} de crédito, usados nas próximas compras. Se foi engano, corrija o valor.`,
      confirmLabel: 'Anotar com crédito',
    });
  return true;
}

function entryForm(context, { customer, type, entry }) {
  const isPurchase = type === 'purchase';
  const account = accountOf(context, customer, entry?.id);
  const preview = h('div', { class: 'preview', role: 'status' });
  const options = isPurchase ? purchaseOptions(customer, entry) : paymentOptions(entry);
  const optionValues = () => ({
    count: Number(options.querySelector('[name=count]')?.value),
    firstDue: options.querySelector('[name=firstDue]')?.value,
  });
  let typedCents = null;
  const refresh = () =>
    replace(
      preview,
      previewText({ customer, account, isPurchase, cents: typedCents, values: optionValues() }).map(line =>
        h('p', null, line)
      )
    );
  const pad = amountPad({
    value: entry ? typed(entry.cents) : '',
    onchange: cents => {
      typedCents = cents;
      refresh();
    },
  });
  options.addEventListener('input', refresh);
  options.addEventListener('change', refresh);

  const submit = async (values, element) => {
    const cents = parseSum(values.amount);
    const errors = entryErrors(values, cents, isPurchase);
    if (errors.date || errors.count || errors.firstDue) options.open = true;
    if (!showErrors(element, errors)) return;
    if (!(await confirmUnusual({ customer, account, isPurchase, cents }))) return;
    const record = {
      id: newId(),
      customerId: customer.id,
      type,
      date: values.date,
      cents,
      description: values.description,
      ...(isPurchase ? { parts: buildParts(cents, values.count, values.firstDue) } : { method: values.method }),
    };
    const saved = save(context, state => {
      if (entry) correctEntry(state, entry.id, record, { date: today(), reason: values.reason });
      else addEntry(state, record);
    });
    if (!saved) return;
    toast(entry ? 'Corrigido. O lançamento antigo ficou no extrato como estornado.' : `Anotado: ${reais(cents)}.`);
    context.go(`cliente/${customer.id}`);
  };
  return form(
    { class: 'card entry-form', onsubmit: submit },
    !isPurchase && shortcuts(account, pad),
    pad,
    preview,
    field({
      label: isPurchase ? 'O que levou (opcional)' : 'Observação (opcional)',
      name: 'description',
      value: entry?.description ?? '',
      maxlength: 120,
    }),
    options,
    entry && field({ label: 'Motivo da correção (opcional)', name: 'reason', maxlength: 120 }),
    button(entry ? 'Salvar correção' : isPurchase ? 'Anotar compra' : 'Anotar pagamento', null, {
      kind: 'primary wide',
      type: 'submit',
    })
  );
}

const PICKERS = {
  purchase: { title: 'Quem comprou?', route: 'anotar' },
  payment: { title: 'Quem pagou?', route: 'receber' },
};

const newEntryScreen = type => context => {
  if (!context.param) return pickerScreen(context, PICKERS[type]);
  const customer = findCustomer(context, context.param);
  if (!customer) return missingScreen();
  return screen(
    type === 'purchase' ? 'Anotar compra' : 'Anotar pagamento',
    h('p', { class: 'who' }, customer.name),
    entryForm(context, { customer, type })
  );
};
export const purchaseScreen = newEntryScreen('purchase');
export const paymentScreen = newEntryScreen('payment');

export function correctionScreen(context) {
  const entry = context.store.get().entries.find(item => item.id === context.param);
  if (!entry || entry.reversed) return missingScreen('Este lançamento já foi estornado ou não existe mais.');
  const customer = findCustomer(context, entry.customerId);
  return screen(
    'Corrigir lançamento',
    h('p', { class: 'who' }, customer.name),
    h('p', null, 'O lançamento errado continua no extrato, riscado, e o certo entra no lugar dele.'),
    entryForm(context, { customer, type: entry.type, entry })
  );
}
