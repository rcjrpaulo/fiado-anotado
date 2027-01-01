// Amount field with large keys and a running sum: "5,50 + 3,00". The keyboard of the phone stays closed.
import { h } from '../kit/dom.js';
import { field } from '../kit/widgets.js';
import { parseSum, reais } from '../../domain/amount.js';

export const AMOUNT_ERROR = 'Digite o valor, por exemplo 8,50 ou 5,50 + 3,00.';
const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0', 'Apagar'];

/** `onchange(cents or null)` runs at each key. The element has `set(text)` to fill it from a shortcut. */
export function amountPad({ value = '', onchange = () => {} }) {
  const box = field({
    label: 'Valor',
    name: 'amount',
    value,
    inputmode: 'none',
    maxlength: 80,
    placeholder: '0,00',
    class: 'amount-input',
  });
  const input = box.querySelector('input');
  const total = h('output', { class: 'amount-total', for: input.id });
  const refresh = () => {
    const cents = parseSum(input.value);
    total.textContent = input.value.includes('+') && cents ? `= ${reais(cents)}` : '';
    onchange(cents);
  };
  const press = key => {
    if (key === 'Apagar') input.value = input.value.replace(/( \+ |.)$/, '');
    else if (key === '+') input.value = /\d$/.test(input.value) ? `${input.value} + ` : input.value;
    else input.value += key;
    refresh();
  };
  const keyButton = (key, props = {}) =>
    h('button', { type: 'button', class: 'key', onclick: () => press(key), ...props }, key === 'Apagar' ? '⌫' : key);
  input.addEventListener('input', refresh);
  const element = h(
    'div',
    { class: 'amount-pad' },
    box,
    total,
    h(
      'div',
      { class: 'keys', role: 'group', 'aria-label': 'Teclado de números' },
      KEYS.map(key => keyButton(key, key === 'Apagar' ? { 'aria-label': 'Apagar o último número' } : {})),
      keyButton('+', { class: 'key plus', 'aria-label': 'Somar outro valor' })
    )
  );
  element.set = text => {
    input.value = text;
    refresh();
  };
  refresh();
  return element;
}
