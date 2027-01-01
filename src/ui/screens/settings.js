// What this product adds to "Ajustes": shop, Pix, texts, PIN and the care with data of other people.
import { h } from '../kit/dom.js';
import { button, confirmDialog, field, form, linkButton, showErrors, toast } from '../kit/widgets.js';
import { PIN_RULE, createPin, isPin, tryPin, waitLeft } from '../../domain/lock.js';
import { shopErrors } from '../../domain/shop.js';
import { NOT_SAVED, save } from './shared.js';

function shopSection(context) {
  const { shop } = context.store.get();
  const submit = (values, element) => {
    if (!showErrors(element, shopErrors(values))) return;
    if (save(context, state => (state.shop = values))) toast('Dados da loja salvos.');
  };
  const input = (name, label, props = {}) => field({ label, name, value: shop[name], ...props });
  return form(
    { class: 'card', onsubmit: submit },
    h('h2', null, 'Sua loja e o Pix'),
    h('p', null, 'Saem no extrato e nas mensagens. Tudo opcional.'),
    input('name', 'Nome da loja ou o seu', { maxlength: 60 }),
    input('document', 'Seu CPF ou CNPJ', {
      maxlength: 20,
      hint: 'O Código de Defesa do Consumidor (art. 42-A) pede nome, endereço e CPF ou CNPJ de quem cobra.',
    }),
    input('address', 'Endereço', { maxlength: 120 }),
    input('phone', 'Telefone da loja', { kind: 'tel' }),
    input('pixKey', 'Chave Pix', {
      maxlength: 77,
      hint: 'Celular: escreva com +55 e DDD. Exemplo: +55 11 90000-0000.',
    }),
    input('pixName', 'Nome de quem recebe o Pix', { maxlength: 25 }),
    input('pixCity', 'Cidade de quem recebe', { maxlength: 15 }),
    h(
      'div',
      { class: 'actions' },
      button('Salvar dados da loja', null, { kind: 'primary', type: 'submit' }),
      linkButton('Mudar os textos prontos', '#/mensagens')
    )
  );
}

const pinField = (label, name) =>
  field({ label, name, type: 'password', inputmode: 'numeric', maxlength: 8, autocomplete: 'off' });

const PIN_TRUTH = [
  'Impede que um curioso abra o app. Não embaralha os dados: quem entende de computador e tem o aparelho na mão consegue ler. A proteção de verdade é o bloqueio de tela do celular.',
  'Esqueceu o PIN? Não dá para recuperar. A saída é apagar os dados deste aparelho e restaurar um backup.',
  'O backup não leva o PIN: abre em qualquer aparelho, e quem tiver o arquivo lê tudo.',
];

function createPinForm(context, lock) {
  const submit = async ({ pin, again, aware }, element) => {
    const errors = {
      ...(!isPin(pin) && { pin: PIN_RULE }),
      ...(isPin(pin) && pin !== again && { again: 'Os dois PINs estão diferentes.' }),
      ...(!aware && { aware: 'Marque para continuar.' }),
    };
    if (!showErrors(element, errors)) return;
    if (!lock.set(await createPin(pin))) return void toast(NOT_SAVED);
    toast('PIN ligado. Ele será pedido quando o app abrir.');
    context.render();
  };
  return form(
    { onsubmit: submit },
    h('div', { class: 'grid' }, pinField('PIN novo', 'pin'), pinField('Repita o PIN', 'again')),
    h('p', { class: 'hint' }, PIN_RULE),
    field({
      label: 'Entendi: se eu esquecer o PIN, só um backup traz a caderneta de volta',
      name: 'aware',
      kind: 'checkbox',
    }),
    button('Ligar o PIN', null, { type: 'submit' })
  );
}

function removePinForm(context, lock) {
  const submit = async ({ current }, element) => {
    const before = lock.get();
    const { open, record } = await tryPin(current, before, Date.now());
    if (!showErrors(element, open ? {} : { current: wrongPinText(record) })) return void lock.set(record);
    lock.clear();
    toast('PIN desligado.');
    context.render();
  };
  return form(
    { onsubmit: submit },
    h('p', null, h('strong', null, 'O PIN está ligado.')),
    pinField('PIN atual', 'current'),
    button('Desligar o PIN', null, { type: 'submit' })
  );
}

export const wrongPinText = record =>
  waitLeft(record, Date.now()) ? 'PIN errado. Espere 30 segundos para tentar de novo.' : 'PIN errado.';

const pinSection = (context, lock) =>
  h(
    'section',
    { class: 'card' },
    h('h2', null, 'PIN para abrir o app'),
    PIN_TRUTH.map(text => h('p', null, text)),
    !window.crypto?.subtle
      ? h('p', { class: 'notice' }, 'Este navegador não permite criar o PIN.')
      : lock.get()
        ? removePinForm(context, lock)
        : createPinForm(context, lock)
  );

const careSection = ({ config }) =>
  h(
    'section',
    { class: 'card' },
    h('h2', null, 'Os dados dos seus clientes'),
    h('p', null, 'Nome, telefone e dívida são dados pessoais. Quem responde por eles é você. O básico da LGPD:'),
    h(
      'ul',
      null,
      h('li', null, 'Anote só o necessário para a conta. Nunca CPF, doença ou fofoca.'),
      h('li', null, 'Avise o cliente que você guarda a conta no celular. Se ele pedir, mostre e corrija.'),
      h('li', null, 'Não mostre a dívida de um para outro: nada de lista na parede, grupo ou status.'),
      h('li', null, 'Use bloqueio de tela no celular e cuide do arquivo de backup.'),
      h('li', null, 'Cliente que pagou e não volta mais: apague o cadastro quando não precisar dele.')
    ),
    h('p', null, h('a', { href: `${config.siteUrl}/guias/fiado-e-lgpd/` }, 'Ler o guia sobre os dados dos clientes'))
  );

export const productSettings = lock => context => [
  shopSection(context),
  pinSection(context, lock),
  careSection(context),
];

/** Asks before erasing everything from the screen that asks for the PIN. */
export const confirmForgotten = () =>
  confirmDialog({
    title: 'Apagar a caderneta deste aparelho?',
    text: 'Clientes, compras e pagamentos somem daqui. Se você tem um backup, restaure depois em Ajustes. Se não tem, não há como recuperar.',
    confirmLabel: 'Apagar e recomeçar',
    danger: true,
  });
