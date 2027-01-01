// Creates or changes a customer. In the creation it also takes what was already owed in the paper notebook.
import { h } from '../kit/dom.js';
import { button, field, form, linkButton, showErrors, toast } from '../kit/widgets.js';
import { limitNotice } from '../kit/app.js';
import { newId } from '../../core/text.js';
import { nextPayDay } from '../../domain/schedule.js';
import { addEntry } from '../../domain/records.js';
import { parseSum, typed } from '../../domain/amount.js';
import { LIMITS_TEXT } from '../../domain/state.js';
import { findCustomer, missingScreen, save, screen, today } from './shared.js';

const AMOUNT = 'Escreva um valor, como 200,00, ou deixe em branco.';

function errorsOf({ name, phone, limit, payDay, opening = '' }, rawPayDay) {
  const digits = phone.replace(/\D/g, '').length;
  return {
    ...(!name && { name: 'Informe o nome.' }),
    ...(phone && (digits < 10 || digits > 13) && { phone: 'Informe o telefone com DDD.' }),
    ...(limit && parseSum(limit) === null && { limit: AMOUNT }),
    ...(rawPayDay && !(payDay >= 1 && payDay <= 31) && { payDay: 'Informe um dia de 1 a 31.' }),
    ...(opening && parseSum(opening) === null && { opening: AMOUNT }),
  };
}

const openingEntry = (customer, cents, date) => ({
  id: newId(),
  customerId: customer.id,
  type: 'purchase',
  date,
  cents,
  description: 'O que já devia no caderno',
  parts: [{ due: nextPayDay(date, customer.payDay), cents }],
});

const BLANK = { name: '', phone: '', limit: 0, payDay: 0, note: '' };

function customerFields(customer) {
  const isNew = !customer;
  const { name, phone, limit, payDay, note } = customer ?? BLANK;
  return [
    field({ label: 'Nome ou apelido', name: 'name', value: name, maxlength: 80 }),
    field({ label: 'Telefone com DDD (opcional)', name: 'phone', kind: 'tel', value: phone }),
    h(
      'div',
      { class: 'grid' },
      field({
        label: 'Dia combinado para pagar (opcional)',
        name: 'payDay',
        kind: 'integer',
        value: payDay || '',
        hint: 'De 1 a 31. Serve para saber o que venceu.',
      }),
      field({
        label: 'Limite de fiado (opcional)',
        name: 'limit',
        value: limit ? typed(limit) : '',
        inputmode: 'decimal',
        hint: 'O app avisa quando passar. Não bloqueia.',
      })
    ),
    isNew &&
      field({
        label: 'Quanto já deve no caderno (opcional)',
        name: 'opening',
        inputmode: 'decimal',
        hint: 'Entra como a primeira compra da conta.',
      }),
    field({
      label: 'Observação (opcional)',
      name: 'note',
      kind: 'multiline',
      value: note,
      rows: 2,
      maxlength: 300,
      hint: 'Só o que ajuda na conta. Não anote documento, doença ou assunto pessoal do cliente.',
    }),
  ];
}

export function customerFormScreen(context) {
  const { param, plan, store } = context;
  const customer = param ? findCustomer(context, param) : null;
  if (param && !customer) return missingScreen();
  if (!customer && !plan.canAdd('customers', store.get().customers.length))
    return screen('Novo cliente', limitNotice(context, LIMITS_TEXT));

  const submit = (values, element) => {
    const rawPayDay = element.querySelector('[name=payDay]').value.trim();
    if (!showErrors(element, errorsOf(values, rawPayDay))) return;
    const date = today();
    const data = {
      name: values.name,
      phone: values.phone,
      limit: parseSum(values.limit) ?? 0,
      payDay: values.payDay ?? 0,
      note: values.note,
    };
    const record = customer
      ? { id: customer.id, createdOn: customer.createdOn, ...data }
      : { id: newId(), createdOn: date, ...data };
    const opening = parseSum(values.opening);
    const saved = save(context, state => {
      if (customer) state.customers = state.customers.map(item => (item.id === record.id ? record : item));
      else state.customers.push(record);
      if (opening) addEntry(state, openingEntry(record, opening, date));
    });
    if (!saved) return;
    toast(customer ? 'Cadastro atualizado.' : 'Cliente cadastrado.');
    context.go(`cliente/${record.id}`);
  };
  return screen(
    customer ? 'Editar cliente' : 'Novo cliente',
    form(
      { class: 'card', onsubmit: submit },
      customerFields(customer),
      h(
        'div',
        { class: 'actions' },
        button('Salvar cliente', null, { kind: 'primary', type: 'submit' }),
        linkButton('Voltar', customer ? `#/cliente/${encodeURIComponent(customer.id)}` : '#/clientes')
      )
    )
  );
}
