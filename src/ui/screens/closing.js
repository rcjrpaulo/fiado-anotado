// Closing of a day or of a month: what was sold on the tab, what came in and how, and the spreadsheet.
import { h } from '../kit/dom.js';
import { button, field, linkButton } from '../kit/widgets.js';
import { saveFile } from '../kit/files.js';
import { addDays, addMonths, brDate, isIsoDate, monthName } from '../../core/dates.js';
import { reais } from '../../domain/amount.js';
import { METHODS, closing, toCsv } from '../../domain/closing.js';
import { entryTitle } from '../../domain/statement.js';
import { screen, today } from './shared.js';

const isMonth = text => /^\d{4}-\d{2}$/.test(text) && isIsoDate(`${text}-01`);

const figure = (label, value, note) =>
  h('li', null, h('span', null, label), h('strong', null, value), note && h('small', null, note));

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function dayList(result, customers) {
  const names = new Map(customers.map(({ id, name }) => [id, name]));
  return h(
    'ul',
    { class: 'list' },
    result.entries.map(entry =>
      h(
        'li',
        null,
        h(
          'span',
          null,
          names.get(entry.customerId),
          h('small', { class: 'due' }, `${entryTitle(entry)}${entry.reversed ? ' (estornado)' : ''}`)
        ),
        h(entry.reversed ? 's' : 'strong', { class: 'number' }, reais(entry.cents))
      )
    )
  );
}

const monthTable = ({ days }) =>
  h(
    'div',
    { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Movimento por dia' },
    h(
      'table',
      null,
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { scope: 'col' }, 'Dia'),
          h('th', { scope: 'col', class: 'number' }, 'Vendido fiado'),
          h('th', { scope: 'col', class: 'number' }, 'Recebido')
        )
      ),
      h(
        'tbody',
        null,
        days.map(({ date, sold, received }) =>
          h(
            'tr',
            null,
            h('td', null, h('a', { href: `#/fechamento/${date}` }, brDate(date).slice(0, 5))),
            h('td', { class: 'number' }, reais(sold)),
            h('td', { class: 'number' }, reais(received))
          )
        )
      )
    )
  );

function periodNavigation(context, period, month) {
  const step = by => (month ? addMonths(`${period}-01`, by).slice(0, 7) : addDays(period, by));
  const picker = field({ label: 'Ir para o dia', name: 'day', kind: 'date', value: month ? '' : period, max: today() });
  picker
    .querySelector('input')
    .addEventListener(
      'change',
      event => isIsoDate(event.target.value) && context.go(`fechamento/${event.target.value}`)
    );
  const now = month ? today().slice(0, 7) : today();
  return h(
    'div',
    { class: 'period' },
    h(
      'div',
      { class: 'actions tabs' },
      linkButton('Dia', `#/fechamento/${month ? today() : period}`, { 'aria-current': month ? null : 'true' }),
      linkButton('Mês', `#/fechamento/${period.slice(0, 7)}`, { 'aria-current': month ? 'true' : null })
    ),
    h(
      'div',
      { class: 'actions' },
      linkButton('Anterior', `#/fechamento/${step(-1)}`),
      period < now && linkButton('Próximo', `#/fechamento/${step(1)}`)
    ),
    !month && picker
  );
}

export function closingScreen(context) {
  const { param, store } = context;
  const { entries, customers } = store.get();
  const month = isMonth(param);
  const period = month || isIsoDate(param) ? param : today();
  const result = closing(entries, period);
  const csv = (list, name) => saveFile(name, toCsv(list, customers), 'text/csv;charset=utf-8');
  return screen(
    month ? `Fechamento de ${monthName(period)}` : `Fechamento de ${brDate(period)}`,
    periodNavigation(context, period, month),
    h(
      'ul',
      { class: 'figures' },
      figure('Vendido fiado', reais(result.sold), count(result.purchases, 'compra', 'compras')),
      figure('Recebido', reais(result.received), count(result.payments, 'pagamento', 'pagamentos'))
    ),
    result.byMethod.length > 0 &&
      h(
        'section',
        { class: 'card' },
        h('h2', null, 'Como entrou'),
        h(
          'ul',
          { class: 'list' },
          result.byMethod.map(({ method, cents }) =>
            h('li', null, METHODS[method], h('strong', { class: 'number' }, reais(cents)))
          )
        ),
        h('p', { class: 'hint' }, 'Compare com o caixa e com o extrato do banco.')
      ),
    result.entries.length
      ? h(
          'section',
          { class: 'card' },
          h('h2', null, month ? 'Dia a dia' : 'Lançamentos'),
          month ? monthTable(result) : dayList(result, customers),
          result.reversed > 0 &&
            h(
              'p',
              { class: 'hint' },
              `${count(result.reversed, 'lançamento estornado, que não entra', 'lançamentos estornados, que não entram')} na soma.`
            )
        )
      : h('p', { class: 'card' }, month ? 'Nada anotado neste mês.' : 'Nada anotado neste dia.'),
    entries.length > 0 &&
      h(
        'section',
        { class: 'card' },
        h('h2', null, 'Planilha'),
        h('p', null, 'Arquivo CSV, que abre no Excel e no Google Planilhas. Tem o nome dos clientes: não publique.'),
        h(
          'div',
          { class: 'actions' },
          result.entries.length > 0 &&
            button(`Baixar ${month ? 'este mês' : 'este dia'}`, () => csv(result.entries, `fiado-${period}.csv`)),
          button('Baixar tudo', () => csv(entries, `fiado-tudo-${today()}.csv`))
        )
      )
  );
}
