// The page of one customer: balance, what is open and the statement.
import { h } from '../kit/dom.js';
import { button, confirmDialog, emptyState, field, linkButton, toast } from '../kit/widgets.js';
import { shareFile } from '../kit/files.js';
import { brDate } from '../../core/dates.js';
import { fileName } from '../../core/text.js';
import { buildAccount } from '../../domain/account.js';
import { reais } from '../../domain/amount.js';
import { removeCustomer, reverseEntry } from '../../domain/records.js';
import { balanceText, entryTitle, installmentName, reversalNote, statementPdf } from '../../domain/statement.js';
import { findCustomer, missingScreen, save, screen, status, today } from './shared.js';

const SHOWN = 30;

export const sendStatement = (context, customer, account, full = false) => {
  const date = today();
  const bytes = statementPdf({ shop: context.store.get().shop, customer, account, today: date, full });
  return shareFile(`extrato-${fileName(customer.name)}-${date}.pdf`, bytes, 'application/pdf');
};

async function reverse(context, entry) {
  const agreed = await confirmDialog({
    title: 'Estornar este lançamento?',
    text: `${entryTitle(entry)}, ${reais(entry.cents)}. Ele deixa de contar, mas continua no extrato, riscado.`,
    confirmLabel: 'Estornar',
    danger: true,
  });
  if (!agreed) return;
  if (!save(context, state => reverseEntry(state, entry.id, { date: today(), reason: '' }))) return;
  toast('Lançamento estornado.');
  context.render();
}

const settledText = settled =>
  settled?.length
    ? `Quitou: ${settled.map(charge => `${installmentName(charge)}, ${reais(charge.cents)}`).join('; ')}`
    : '';

function entryItem(context, { entry, balance }, settlements) {
  const isPayment = entry.type === 'payment';
  return h(
    'li',
    { class: `entry ${entry.type}${entry.reversed ? ' reversed' : ''}` },
    h('span', { class: 'entry-date' }, brDate(entry.date)),
    h(entry.reversed ? 's' : 'strong', { class: 'entry-title' }, entryTitle(entry)),
    h('span', { class: 'entry-amount' }, `${isPayment ? '- ' : ''}${reais(entry.cents)}`),
    h(
      'div',
      { class: 'entry-details' },
      entry.reversed && h('p', null, reversalNote(entry.reversed)),
      entry.corrects && h('p', null, 'Entrou no lugar de um lançamento corrigido.'),
      settledText(settlements.get(entry.id)) && h('p', null, settledText(settlements.get(entry.id))),
      h('p', null, `Saldo: ${reais(balance)}`),
      !entry.reversed &&
        h(
          'p',
          { class: 'entry-actions' },
          h(
            'a',
            { href: `#/corrigir/${encodeURIComponent(entry.id)}`, 'aria-label': `Corrigir: ${entryTitle(entry)}` },
            'Corrigir'
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'link',
              onclick: () => reverse(context, entry),
              'aria-label': `Estornar: ${entryTitle(entry)}`,
            },
            'Estornar'
          )
        )
    )
  );
}

function statementSection(context, account) {
  const list = h('ul', { class: 'entries' });
  const latestFirst = account.rows.toReversed?.() ?? [...account.rows].reverse();
  const add = rows => rows.forEach(row => list.append(entryItem(context, row, account.settlements)));
  add(latestFirst.slice(0, SHOWN));
  const more =
    latestFirst.length > SHOWN &&
    button(`Mostrar mais ${latestFirst.length - SHOWN}`, event => {
      add(latestFirst.slice(SHOWN));
      event.target.remove();
    });
  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Extrato'),
    h('p', { class: 'hint' }, 'O mais recente em cima.'),
    list,
    more
  );
}

const openSection = ({ open }) =>
  open.length > 0 &&
  h(
    'section',
    { class: 'card' },
    h('h2', null, 'O que está em aberto'),
    h(
      'ul',
      { class: 'list' },
      open.map(charge =>
        h(
          'li',
          null,
          h(
            'span',
            null,
            installmentName(charge),
            h(
              'small',
              { class: charge.due && charge.due < today() ? 'due late-text' : 'due' },
              charge.due
                ? `${charge.due < today() ? 'Venceu' : 'Vence'} em ${brDate(charge.due)}`
                : 'Sem data combinada'
            )
          ),
          h('strong', { class: 'number' }, reais(charge.open))
        )
      )
    ),
    h('p', { class: 'hint' }, 'Cada pagamento quita primeiro o que vence antes.')
  );

function pdfSection(context, customer, account) {
  const full = field({ label: 'Mandar a história inteira', name: 'full', kind: 'checkbox' });
  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Extrato em PDF'),
    h('p', null, 'Com compras, pagamentos e, se você cadastrou a chave, o QR Code do Pix.'),
    account.balance > 0 && full,
    button('Enviar extrato em PDF', () =>
      sendStatement(context, customer, account, full.querySelector('input').checked)
    )
  );
}

function detailsSection(context, customer, account) {
  const erase = async () => {
    const owes = account.balance > 0 ? ` Ele ainda deve ${reais(account.balance)}.` : '';
    const agreed = await confirmDialog({
      title: `Apagar ${customer.name}?`,
      text: `O cadastro e todo o extrato somem deste aparelho, e os fechamentos antigos mudam.${owes} Não dá para desfazer.`,
      confirmLabel: 'Apagar cliente',
      danger: true,
    });
    if (!agreed || !save(context, state => removeCustomer(state, customer.id))) return;
    toast('Cliente apagado.');
    context.go('clientes');
  };
  const facts = [
    ['Telefone', customer.phone],
    ['Dia de pagar', customer.payDay || ''],
    ['Limite', customer.limit ? reais(customer.limit) : ''],
    ['Observação', customer.note],
  ].filter(([, value]) => value);
  return h(
    'section',
    { class: 'card' },
    h('h2', null, 'Cadastro'),
    facts.map(([label, value]) => h('p', null, h('strong', null, `${label}: `), value)),
    h(
      'div',
      { class: 'actions' },
      linkButton('Editar cadastro', `#/editar/${encodeURIComponent(customer.id)}`),
      button('Apagar cliente', erase, { kind: 'danger' })
    )
  );
}

export function customerScreen(context) {
  const customer = findCustomer(context, context.param);
  if (!customer) return missingScreen();
  const account = buildAccount(
    context.store.get().entries.filter(entry => entry.customerId === customer.id),
    today()
  );
  const id = encodeURIComponent(customer.id);
  return screen(
    customer.name,
    h(
      'section',
      { class: 'page-total' },
      h('p', { class: 'total' }, balanceText(account.balance)),
      h('p', null, status(customer, account), account.overdue > 0 && ` ${reais(account.overdue)} já venceu.`)
    ),
    h(
      'div',
      { class: 'actions main-actions' },
      linkButton('Anotar compra', `#/anotar/${id}`, { kind: 'primary' }),
      linkButton('Anotar pagamento', `#/receber/${id}`, { kind: 'primary' }),
      account.rows.length > 0 &&
        linkButton(account.balance > 0 ? 'Mandar lembrete' : 'Mandar mensagem', `#/cobrar/${id}`)
    ),
    account.rows.length
      ? [openSection(account), statementSection(context, account), pdfSection(context, customer, account)]
      : emptyState('Página em branco', 'Toque em "Anotar compra" quando este cliente levar alguma coisa fiado.'),
    detailsSection(context, customer, account)
  );
}
