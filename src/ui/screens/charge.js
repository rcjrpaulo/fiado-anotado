// A kind message on WhatsApp, with Pix. The person reads and changes the text before sending.
import { h, replace } from '../kit/dom.js';
import { button, field, qrImage, toast } from '../kit/widgets.js';
import { copyText, whatsappLink } from '../kit/files.js';
import { buildAccount } from '../../domain/account.js';
import { reais } from '../../domain/amount.js';
import {
  TEMPLATES,
  amountChoices,
  buildMessage,
  harshWords,
  lastPayment,
  suggestedKind,
} from '../../domain/messages.js';
import { hasPix, missingIdentification, pixFor } from '../../domain/shop.js';
import { sendStatement } from './customer.js';
import { findCustomer, missingScreen, screen, today } from './shared.js';

const copy = async text =>
  toast((await copyText(text)) ? 'Copiado.' : 'Não foi possível copiar. Selecione o texto e copie.');

function pixBlock(shop, cents) {
  const code = pixFor(shop, cents);
  if (code)
    return h(
      'section',
      { class: 'card' },
      h('h2', null, `Pix de ${reais(cents)}`),
      h('p', null, 'Mostre na tela para o cliente pagar agora.'),
      qrImage(code, `QR Code Pix de ${reais(cents)}`),
      button('Copiar código Pix', () => copy(code)),
      h('p', { class: 'hint' }, 'O app não sabe quando o Pix cai. Confira no banco e anote o pagamento.')
    );
  return (
    !hasPix(shop) &&
    h(
      'p',
      { class: 'notice' },
      'Quer mandar o Pix junto? ',
      h('a', { href: '#/ajustes' }, 'Cadastre sua chave em Ajustes'),
      '.'
    )
  );
}

const identificationNotice = shop => {
  const missing = missingIdentification(shop);
  return (
    missing.length > 0 &&
    h(
      'p',
      { class: 'notice' },
      `Falta ${missing.join(', ')} da loja. O Código de Defesa do Consumidor (art. 42-A) pede esses dados em documento de cobrança. `,
      h('a', { href: '#/ajustes' }, 'Preencher em Ajustes'),
      '.'
    )
  );
};

const messageFields = (account, choices) => ({
  kindField: field({
    label: 'Tipo de mensagem',
    name: 'kind',
    kind: 'select',
    value: suggestedKind(account),
    options: Object.entries(TEMPLATES).map(([kind, { label }]) => [kind, label]),
  }),
  amountField: field({
    label: 'Valor a lembrar',
    name: 'choice',
    kind: 'select',
    value: 0,
    options: choices.map(([cents, label], i) => [i, `${label}: ${reais(cents)}`]),
  }),
  textField: field({ label: 'Mensagem', name: 'text', kind: 'multiline', rows: 11, maxlength: 2000 }),
});

export function chargeScreen(context) {
  const customer = findCustomer(context, context.param);
  if (!customer) return missingScreen();
  const { shop, templates, entries } = context.store.get();
  const account = buildAccount(
    entries.filter(entry => entry.customerId === customer.id),
    today()
  );
  const choices = amountChoices(account);
  const { kindField, amountField, textField } = messageFields(account, choices);
  const [kindSelect, amountSelect, text] = [
    kindField.querySelector('select'),
    amountField.querySelector('select'),
    textField.querySelector('textarea'),
  ];
  const warning = h('p', { class: 'field-error', role: 'status' });
  const pixArea = h('div', null);
  const send = h('a', { class: 'button primary', target: '_blank', rel: 'noopener noreferrer' }, 'Abrir no WhatsApp');
  const refreshText = () => {
    send.href = whatsappLink(text.value, customer.phone);
    const harsh = harshWords(text.value);
    warning.textContent = harsh.length
      ? `Cuidado com: ${harsh.join(', ')}. Pode soar como ameaça ou constrangimento, o que a lei proíbe.`
      : '';
  };
  const rebuild = () => {
    const kind = kindSelect.value;
    const isThanks = kind === 'thanks';
    const [cents = 0, , due = ''] = isThanks ? [lastPayment(account)] : (choices[amountSelect.value] ?? []);
    amountField.hidden = isThanks || !choices.length;
    text.value = buildMessage({ kind, templates, shop, customer, account, cents, due });
    replace(pixArea, isThanks ? null : pixBlock(shop, cents));
    refreshText();
  };
  kindSelect.addEventListener('change', rebuild);
  amountSelect.addEventListener('change', rebuild);
  text.addEventListener('input', refreshText);
  rebuild();
  return screen(
    'Mandar mensagem',
    h('p', { class: 'who' }, customer.name),
    h(
      'section',
      { class: 'card' },
      kindField,
      amountField,
      textField,
      warning,
      h(
        'div',
        { class: 'actions' },
        send,
        button('Copiar mensagem', () => copy(text.value))
      ),
      !customer.phone &&
        h('p', { class: 'hint' }, 'Sem telefone no cadastro: o WhatsApp vai perguntar para quem mandar.')
    ),
    account.balance > 0 && identificationNotice(shop),
    h(
      'p',
      { class: 'hint tip' },
      'Mande só para a própria pessoa, em horário comercial. Nunca em grupo, status ou para parente e patrão.'
    ),
    pixArea,
    h(
      'div',
      { class: 'actions' },
      button('Enviar extrato em PDF', () => sendStatement(context, customer, account)),
      h('a', { href: '#/mensagens' }, 'Mudar os textos prontos')
    )
  );
}
