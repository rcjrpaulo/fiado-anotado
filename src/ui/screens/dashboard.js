// First screen: how much there is to receive, what is late and the two buttons used all day.
import { h } from '../kit/dom.js';
import { button, confirmDialog, emptyState, linkButton, toast } from '../kit/widgets.js';
import { shareFile } from '../kit/files.js';
import { makeBackup } from '../../core/backup.js';
import { plural } from '../../core/text.js';
import { brDate } from '../../core/dates.js';
import { reais } from '../../domain/amount.js';
import { BACKUP_EVERY_DAYS, dashboard, needsBackup } from '../../domain/dashboard.js';
import { addExample } from '../../domain/example.js';
import { removeExample } from '../../domain/records.js';
import { customerRow, save, screen, today } from './shared.js';

const welcome = context =>
  screen(
    'Sua caderneta',
    emptyState(
      'Comece por um cliente',
      'Cadastre o nome, anote a compra e pronto: o app soma, mostra o que venceu e prepara o lembrete no WhatsApp.',
      h(
        'div',
        { class: 'actions center' },
        linkButton('Cadastrar cliente', '#/editar', { kind: 'primary' }),
        button('Ver com um exemplo', () => {
          if (save(context, state => addExample(state, today()))) context.render();
        })
      )
    ),
    h('p', { class: 'hint' }, 'Tudo fica só neste aparelho. Já tem backup? Restaure em Ajustes.')
  );

const exampleNotice = context =>
  h(
    'div',
    { class: 'notice' },
    h('p', null, 'Você está vendo clientes inventados. Mexa à vontade e apague quando for usar de verdade.'),
    button('Apagar o exemplo', async () => {
      const agreed = await confirmDialog({
        title: 'Apagar o exemplo?',
        text: 'Saem os clientes de exemplo e o que foi anotado neles. Os seus clientes ficam.',
        confirmLabel: 'Apagar exemplo',
      });
      if (agreed && save(context, removeExample)) context.render();
    })
  );

function backupNotice(context) {
  const done = () => {
    if (save(context, state => (state.lastBackup = today()))) context.render();
  };
  const keep = async () => {
    const { slug } = context.config;
    const text = makeBackup({ app: slug, data: { ...context.store.get(), lastBackup: today() } });
    const result = await shareFile(`${slug}-backup-${today()}.json`, text, 'application/json');
    if (result === 'cancelled') return;
    toast('Confira se o arquivo chegou aonde você mandou.');
    done();
  };
  return h(
    'div',
    { class: 'notice' },
    h(
      'p',
      null,
      `Faz ${BACKUP_EVERY_DAYS} dias ou mais sem uma cópia de segurança. Se o celular sumir, a caderneta some junto.`
    ),
    h('div', { class: 'actions' }, button('Guardar cópia agora', keep), button('Já guardei', done))
  );
}

const figure = (label, cents, note, extra = '') =>
  h('li', { class: extra }, h('span', null, label), h('strong', null, reais(cents)), note && h('small', null, note));

const people = count => plural(count, 'cliente', 'clientes');

const group = (title, hint, list, route) =>
  list.length > 0 &&
  h(
    'section',
    { class: 'card' },
    h('h2', null, title),
    hint && h('p', { class: 'hint' }, hint),
    h(
      'ul',
      { class: 'list customers' },
      list.map(item => customerRow(item, `#/${route}/${encodeURIComponent(item.customer.id)}`))
    )
  );

const withAmount = (list, key) =>
  list.map(({ customer, account }) => ({ customer, account: { ...account, balance: account[key] } }));

export function dashboardScreen(context) {
  const state = context.store.get();
  if (!state.customers.length) return welcome(context);
  const date = today();
  const totals = dashboard(state, date);
  return screen(
    'Sua caderneta',
    state.customers.some(customer => customer.example) && exampleNotice(context),
    needsBackup(state, date) && backupNotice(context),
    h(
      'section',
      { class: 'page-total' },
      h('p', null, 'Total a receber'),
      h('p', { class: 'total' }, reais(totals.receivable)),
      h('p', null, totals.owing ? `De ${people(totals.owing)}` : 'Ninguém está devendo'),
      totals.credit > 0 && h('p', { class: 'hint' }, `Crédito de clientes com você: ${reais(totals.credit)}`)
    ),
    h(
      'div',
      { class: 'actions main-actions' },
      linkButton('Anotar compra', '#/anotar', { kind: 'primary' }),
      linkButton('Anotar pagamento', '#/receber', { kind: 'primary' })
    ),
    h(
      'ul',
      { class: 'figures' },
      figure('Atrasado', totals.overdue, people(totals.late.length), totals.overdue ? 'late' : ''),
      figure('Vence em 7 dias', totals.dueThisWeek, people(totals.thisWeek.length)),
      figure('Recebido no mês', totals.receivedThisMonth, `até ${brDate(date).slice(0, 5)}`)
    ),
    group('Vencidos', 'Toque para mandar um lembrete.', withAmount(totals.late, 'overdue'), 'cobrar'),
    group('Vencem em 7 dias', '', withAmount(totals.thisWeek, 'dueThisWeek'), 'cobrar'),
    group('Passaram do limite', 'O valor é o total em aberto.', totals.overLimit, 'cliente')
  );
}
