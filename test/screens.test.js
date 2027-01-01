import test from 'node:test';
import assert from 'node:assert/strict';
import { click, fill, until, wait } from './_dom.js';
import { customer, memoryStorage, openProduct, payment, purchase, today, SLUG } from './_app.js';
import { addDays, brDate } from '../src/core/dates.js';
import { nextPayDay } from '../src/domain/schedule.js';
import { AWAY_MS, askPin, createPinStore, lockWhenAway } from '../src/ui/screens/lock.js';
import { createPin } from '../src/domain/lock.js';
import { openDom } from './_dom.js';

const press = (...keys) =>
  keys.forEach(key => [...document.querySelectorAll('.key')].find(k => k.textContent === key).click());
const amount = () => document.querySelector('[name=amount]').value;
const field = name => document.querySelector(`[name=${name}]`);
const late = addDays(today, -5);

test('from the empty notebook to a purchase written with the keypad', async () => {
  const app = await openProduct();
  assert.match(app.text(), /Comece por um cliente/);
  click('Cadastrar cliente');
  await app.title('Novo cliente');
  click('Salvar cliente');
  assert.match(app.text(), /Informe o nome/);
  fill('Telefone com DDD (opcional)', '123');
  fill('Dia combinado para pagar (opcional)', '40');
  fill('Limite de fiado (opcional)', 'x');
  fill('Quanto já deve no caderno (opcional)', 'x');
  click('Salvar cliente');
  for (const message of [/telefone com DDD/, /dia de 1 a 31/, /Escreva um valor/]) assert.match(app.text(), message);
  fill('Nome ou apelido', '<img src=x onerror=alert(1)>');
  fill('Telefone com DDD (opcional)', '(00) 90000-0001');
  fill('Dia combinado para pagar (opcional)', '10');
  fill('Limite de fiado (opcional)', '50');
  fill('Quanto já deve no caderno (opcional)', '12,00 + 3,00');
  click('Salvar cliente');
  await app.title('<img src=x onerror=alert(1)>');
  assert.equal(document.querySelector('main img'), null);
  assert.match(app.text(), /Em aberto: R\$ 15,00/);

  click('Anotar compra');
  await app.title('Anotar compra');
  click('Anotar compra'); // empty amount
  assert.match(app.text(), /Digite o valor/);
  press('5', ',', '5', '0', '+', '+', '3', '9', '⌫');
  assert.equal(amount(), '5,50 + 3');
  assert.equal(document.querySelector('.amount-total').textContent, '= R$ 8,50');
  press('⌫', '⌫');
  assert.equal(amount(), '5,50');
  press('+', '3');
  assert.match(app.text(), /Depois de anotar. Em aberto: R\$ 23,50/); // 15,00 + 8,50
  fill('O que levou (opcional)', 'Pão');
  click('Anotar compra');
  await app.title('<img src=x onerror=alert(1)>');
  const [, entry] = app.context.store.get().entries;
  assert.equal(entry.cents, 850);
  assert.deepEqual(entry.parts, [{ due: nextPayDay(today, 10), cents: 850 }]);
  app.close();
});

test('passing the limit and paying too much ask first', async () => {
  const app = await openProduct({
    state: { customers: [customer('c', 'Zé', { limit: 1000 })], entries: [] },
    route: 'anotar/c',
  });
  press('1', '1');
  assert.match(app.text(), /Passa do limite combinado, que é R\$ 10,00/);
  click('Anotar compra');
  await app.answer('Cancelar');
  assert.equal(app.context.store.get().entries.length, 0);
  click('Anotar compra');
  await app.answer('Anotar mesmo assim');
  await app.title('Zé');
  assert.match(app.text(), /Passou do limite/);
  click('Anotar pagamento');
  await app.title('Anotar pagamento');
  click('Pagou tudo: R$ 11,00');
  assert.equal(amount(), '11,00');
  assert.match(app.text(), /Conta em dia/);
  press('+', '4');
  click('Anotar pagamento');
  await app.answer('Anotar com crédito');
  await app.title('Zé');
  assert.match(app.text(), /Crédito do cliente: R\$ 4,00/);
  assert.match(app.text(), /Com crédito/);
  assert.match(app.text(), /Quitou: .*R\$ 11,00/);
  app.close();
});

test('installments: preview, exact cents and messages', async () => {
  const app = await openProduct({ state: { customers: [customer('c', 'Zé')] }, route: 'anotar/c' });
  press('1', '0', '0');
  fill('Em quantas parcelas', '3');
  assert.equal(field('firstDue').value.length, 10); // suggested by itself
  assert.match(app.text(), /1ª .*R\$ 33,34 · 2ª .*R\$ 33,33 · 3ª/);
  fill('Vencimento (ou da 1ª parcela)', '');
  click('Anotar compra');
  assert.match(app.text(), /vencimento da primeira parcela/);
  assert.equal(document.querySelector('details.more').open, true);
  fill('Vencimento (ou da 1ª parcela)', addDays(today, -1));
  fill('Em quantas parcelas', '99');
  fill('Data da compra', addDays(today, 1));
  click('Anotar compra');
  assert.match(app.text(), /depois de hoje/);
  assert.match(app.text(), /1 a 36 parcelas/);
  fill('Data da compra', today);
  fill('Em quantas parcelas', '3');
  click('Anotar compra');
  assert.match(app.text(), /não pode ser antes da compra/);
  document.querySelector('.amount-pad').set('0,02');
  click('Anotar compra');
  assert.match(app.text(), /pequeno demais/);
  document.querySelector('.amount-pad').set('100');
  fill('Vencimento (ou da 1ª parcela)', today);
  fill('Data da compra', '');
  click('Anotar compra');
  assert.match(app.text(), /Informe a data/);
  fill('Data da compra', today);
  click('Anotar compra');
  await app.title('Zé');
  assert.deepEqual(
    app.context.store.get().entries[0].parts.map(part => part.cents),
    [3334, 3333, 3333]
  );
  assert.match(app.text(), /\(1 de 3\)/);
  app.close();
});

test('the suggested due date follows the date of the purchase, unless the person chose one', async () => {
  const app = await openProduct({ state: { customers: [customer('c', 'Zé', { payDay: 10 })] }, route: 'anotar/c' });
  fill('Data da compra', '2026-03-05');
  assert.equal(field('firstDue').value, '2026-03-10');
  fill('Data da compra', '');
  fill('Vencimento (ou da 1ª parcela)', '2026-05-01');
  fill('Data da compra', '2026-04-05');
  assert.equal(field('firstDue').value, '2026-05-01');
  app.close();
});

test('correcting and reversing keep the old entry in the statement', async () => {
  const state = {
    customers: [customer('c', 'Zé')],
    entries: [purchase('a', 'c', today, 9000), payment('p', 'c', today, 100, 'pix')],
  };
  const app = await openProduct({ state, route: 'corrigir/a' });
  assert.equal(amount(), '90,00');
  document.querySelector('.amount-pad').set('9');
  assert.match(app.text(), /Em aberto: R\$ 8,00/); // 9,00 - 1,00: the wrong 90,00 does not count twice
  fill('Motivo da correção (opcional)', 'zero a mais');
  click('Salvar correção');
  await app.title('Zé');
  assert.match(app.text(), /Em aberto: R\$ 8,00/);
  assert.equal(document.querySelector('s').textContent, 'Compra: Compra a');
  assert.match(app.text(), /Estornado em .*: zero a mais/);
  assert.match(app.text(), /no lugar de um lançamento corrigido/);

  const reverse = () => document.querySelector('.entry.payment .link').click();
  reverse();
  await app.answer('Cancelar');
  assert.match(app.text(), /Em aberto: R\$ 8,00/);
  reverse();
  await app.answer('Estornar');
  assert.match(app.text(), /Em aberto: R\$ 9,00/);
  await app.visit('corrigir/a');
  assert.match(app.text(), /já foi estornado/);
  await app.visit(`corrigir/${app.context.store.get().entries.at(-1).id}`);
  assert.equal(document.querySelector('h1').textContent, 'Corrigir lançamento');
  app.close();
});

test('a payment can be corrected too', async () => {
  const state = { customers: [customer('c', 'Zé')], entries: [payment('p', 'c', today, 100, 'pix')] };
  const app = await openProduct({ state, route: 'corrigir/p' });
  assert.equal(field('method').value, 'pix');
  click('Salvar correção');
  await app.answer('Anotar com crédito');
  assert.equal(app.context.store.get().entries.length, 2);
  app.close();
});

test('list, search and picker', async () => {
  const names = ['Ana', 'Bruno', 'Célia', 'Davi', 'Élio', 'Fábio'];
  const state = {
    customers: names.map((name, i) => customer(`c${i}`, name)),
    entries: [purchase('a', 'c4', today, 100), purchase('b', 'c2', today, 100)],
  };
  const app = await openProduct({ state, route: 'clientes' });
  const shown = () => [...document.querySelectorAll('.row-name')].map(e => e.firstChild.textContent);
  assert.deepEqual(shown(), names);
  fill('Procurar por nome ou telefone', 'elio');
  assert.deepEqual(shown(), ['Élio']);
  fill('Procurar por nome ou telefone', 'zzz');
  assert.match(app.text(), /Ninguém com esse nome/);
  await app.visit('anotar');
  assert.equal(document.querySelector('h1').textContent, 'Quem comprou?');
  assert.deepEqual(shown().slice(0, 2), ['Célia', 'Élio']); // the latest movement first
  await app.visit('receber');
  assert.equal(document.querySelector('h1').textContent, 'Quem pagou?');
  app.close();
});

test('empty screens teach, and addresses that do not exist do not break', async () => {
  const app = await openProduct({ route: 'clientes' });
  assert.match(app.text(), /Ninguém na caderneta ainda/);
  for (const route of ['anotar', 'receber']) {
    await app.visit(route);
    assert.match(app.text(), /Cadastrar o primeiro cliente/);
  }
  for (const route of ['cliente/x', 'editar/x', 'anotar/x', 'cobrar/x', 'corrigir/x']) {
    await app.visit(route);
    assert.match(app.text(), /Ver clientes/, route);
  }
  await app.visit('fechamento');
  assert.match(app.text(), /Nada anotado neste dia/);
  await app.visit('fechamento/2026-02');
  assert.match(app.text(), /fevereiro de 2026.*Nada anotado neste mês/);
  app.close();
});

test('editing and erasing a customer', async () => {
  const state = {
    customers: [customer('c', 'Zé', { limit: 5000, payDay: 5, phone: '(00) 90000-0001', note: 'irmão da Bia' })],
    entries: [purchase('a', 'c', today, 100)],
  };
  const app = await openProduct({ state, route: 'editar/c' });
  assert.equal(field('limit').value, '50,00');
  assert.equal(field('opening'), null);
  fill('Nome ou apelido', 'José');
  click('Salvar cliente');
  await app.title('José');
  assert.match(app.text(), /irmão da Bia/);
  click('Apagar cliente');
  await app.answer('Cancelar');
  click('Apagar cliente');
  await until(() => document.querySelector('dialog'));
  assert.match(document.querySelector('dialog').textContent, /ainda deve R\$ 1,00/);
  await app.answer('Apagar cliente');
  await app.title('Clientes');
  assert.deepEqual(app.context.store.get().customers, []);
  assert.deepEqual(app.context.store.get().entries, []);
  app.close();
});

test('the free version stops at 15 customers and everything else keeps working', async () => {
  const customers = Array.from({ length: 15 }, (_, i) => customer(`c${i}`, `Cliente ${i}`));
  const app = await openProduct({ state: { customers }, route: 'clientes', salesOn: true });
  assert.match(app.text(), /até 15 clientes/);
  await app.visit('editar');
  assert.match(app.text(), /até 15 clientes/);
  assert.equal(document.querySelector('main form'), null);
  await app.visit('editar/c1');
  assert.ok(document.querySelector('main form'));
  app.close();
  const few = await openProduct({ state: { customers: customers.slice(1) }, route: 'editar', salesOn: true });
  assert.ok(document.querySelector('main form')); // the 15th still fits
  few.close();
});

test('the first screen: example, totals, lists and the reminder of the backup', async () => {
  const app = await openProduct();
  click('Ver com um exemplo');
  assert.match(app.text(), /Total a receberR\$ 253,40/); // 34,40 + 119,00 + 100,00
  assert.match(app.text(), /clientes inventados/);
  assert.match(app.text(), /Passaram do limite/);
  click('Apagar o exemplo');
  await app.answer('Apagar exemplo');
  assert.match(app.text(), /Comece por um cliente/);
  app.close();

  const old = { createdOn: addDays(today, -20) };
  const state = {
    customers: [customer('c', 'Zé', old), customer('d', 'Bia', old)],
    entries: [purchase('a', 'c', addDays(today, -20), 1000, late), payment('b', 'd', today, 300)],
  };
  const real = await openProduct({ state });
  assert.match(real.text(), /AtrasadoR\$ 10,001 cliente/);
  assert.match(real.text(), /Crédito de clientes com você: R\$ 3,00/);
  click('Guardar cópia agora');
  await until(() => !/cópia de segurança/.test(real.text()));
  const backup = JSON.parse(real.files[0].bytes);
  assert.equal(backup.app, SLUG);
  assert.equal(backup.data.lastBackup, today);
  assert.equal(real.context.store.get().lastBackup, today);
  real.close();

  const paid = await openProduct({ state: { ...state, entries: state.entries.slice(1) } });
  assert.match(paid.text(), /Ninguém está devendo/);
  delete window.AndroidShell;
  Object.assign(navigator, {
    canShare: () => true,
    share: () => Promise.reject(Object.assign(new Error(), { name: 'AbortError' })),
  });
  click('Guardar cópia agora');
  await wait(20);
  assert.match(paid.text(), /cópia de segurança/); // gave up sharing: still remembered
  click('Já guardei');
  assert.doesNotMatch(paid.text(), /cópia de segurança/);
  paid.close();
});

test('the message follows the kind and the amount, warns about a threat and opens WhatsApp', async () => {
  const state = {
    shop: { name: 'Loja', pixKey: 'loja@exemplo.com', pixName: 'Loja', pixCity: 'Recife' },
    customers: [customer('c', 'Rosa Maria', { phone: '(00) 90000-0001' }), customer('d', 'Bia')],
    entries: [
      purchase('a', 'c', addDays(today, -30), 1000, late),
      purchase('b', 'c', today, 500, addDays(today, 20)),
      payment('p', 'd', today, 100),
    ],
  };
  const app = await openProduct({ state, route: 'cobrar/c' });
  const text = () => field('text').value;
  const link = () => [...document.querySelectorAll('a')].find(a => a.textContent === 'Abrir no WhatsApp').href;
  assert.match(text(), /Oi, Rosa!.*ficou em aberto R\$ 10,00/s);
  assert.match(app.text(), /Pix de R\$ 10,00/);
  assert.match(app.text(), /Falta endereço, CPF ou CNPJ da loja/);
  assert.ok(link().startsWith('https://wa.me/5500900000001?text=Oi%2C%20Rosa!'));
  fill('Valor a lembrar', '2');
  assert.match(text(), /R\$ 15,00/);
  assert.match(app.text(), /Pix de R\$ 15,00/);
  fill('Mensagem', 'Vou te expor no SPC');
  assert.match(app.text(), /Cuidado com: spc/);
  assert.ok(link().endsWith(encodeURIComponent('Vou te expor no SPC')));
  fill('Tipo de mensagem', 'thanks');
  assert.doesNotMatch(app.text(), /Cuidado com/);
  assert.doesNotMatch(app.text(), /Pix de/);
  assert.equal(field('choice').closest('.field').hidden, true);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
  click('Copiar mensagem');
  await until(() => /Copiado/.test(document.body.textContent));
  fill('Tipo de mensagem', 'overdue');
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  click('Copiar código Pix');
  await until(() => /Não foi possível copiar/.test(document.body.textContent));
  click('Enviar extrato em PDF');
  await until(() => app.files.length === 1);
  assert.equal(app.files[0].name, `extrato-rosa-maria-${today}.pdf`);
  assert.equal(app.files[0].bytes.subarray(0, 5).toString(), '%PDF-');

  await app.visit('cobrar/d'); // only credit, no phone
  assert.match(text(), /Recebi seu pagamento de R\$ 1,00/);
  assert.match(app.text(), /vai perguntar para quem mandar/);
  fill('Tipo de mensagem', 'reminder');
  assert.doesNotMatch(app.text(), /Pix de/);
  app.close();
});

test('without a Pix key the message screen shows where to fill it in', async () => {
  const state = { customers: [customer('c', 'Zé')], entries: [purchase('a', 'c', today, 1000)] };
  const app = await openProduct({ state, route: 'cobrar/c' });
  assert.match(app.text(), /Cadastre sua chave em Ajustes/);
  app.close();
});

test('the statement in PDF can take the whole history', async () => {
  const before = addDays(today, -9);
  const state = {
    customers: [customer('c', 'Zé')],
    entries: [
      ...Array.from({ length: 31 }, (_, i) => purchase(`x${i}`, 'c', before, 100)),
      payment('p', 'c', before, 3100),
      purchase('b', 'c', today, 500),
    ],
  };
  const app = await openProduct({ state, route: 'cliente/c' });
  assert.equal(document.querySelectorAll('.entry').length, 30);
  click('Mostrar mais 3');
  assert.equal(document.querySelectorAll('.entry').length, 33);
  click('Enviar extrato em PDF');
  await until(() => app.files.length === 1);
  fill('Mandar a história inteira', true);
  click('Enviar extrato em PDF');
  await until(() => app.files.length === 2);
  const [short, full] = app.files.map(file => file.bytes.toString('latin1'));
  assert.ok(!short.includes('Compra x1)') && full.includes('Compra x1)'));
  app.close();
});

test('closing of the day, of the month and the spreadsheets', async () => {
  const state = {
    customers: [customer('c', 'Zé')],
    entries: [
      purchase('a', 'c', '2026-03-10', 1000),
      payment('b', 'c', '2026-03-10', 400, 'pix'),
      purchase('d', 'c', '2026-03-11', 70000, '', { reversed: { date: '2026-03-11', reason: '' } }),
      purchase('e', 'c', '2026-03-12', 200),
    ],
  };
  const app = await openProduct({ state, route: 'fechamento/2026-03-10' });
  assert.match(app.text(), /Vendido fiadoR\$ 10,001 compraRecebidoR\$ 4,001 pagamento/);
  assert.match(app.text(), /PixR\$ 4,00/);
  click('Baixar este dia');
  click('Próximo');
  await app.title('Fechamento de 11/03/2026');
  assert.match(app.text(), /1 lançamento estornado, que não entra/);
  click('Mês');
  await app.title('Fechamento de março de 2026');
  assert.match(app.text(), /Vendido fiadoR\$ 12,002 compras/);
  click('Baixar este mês');
  click('Anterior');
  await app.title('Fechamento de fevereiro de 2026');
  click('Baixar tudo');
  await until(() => app.files.length === 3);
  assert.deepEqual(
    app.files.map(file => file.name),
    ['fiado-2026-03-10.csv', 'fiado-2026-03.csv', `fiado-tudo-${today}.csv`]
  );
  assert.equal(app.files[0].bytes.toString().trim().split('\r\n').length, 3); // header and two entries
  click('Dia');
  await app.title(`Fechamento de ${brDate(today)}`);
  fill('Ir para o dia', '');
  fill('Ir para o dia', '2026-03-12');
  await app.title('Fechamento de 12/03/2026');
  app.close();
});

test('the texts can be changed, warned about and put back', async () => {
  const app = await openProduct({ route: 'mensagens' });
  const original = field('reminder').value;
  fill('Lembrete', 'Oi, {nome}');
  click('Salvar textos');
  assert.equal(app.context.store.get().templates.reminder, 'Oi, {nome}');
  assert.match(document.body.textContent, /Textos salvos/);
  fill('Conta vencida', 'Pague ou vou na polícia');
  click('Salvar textos');
  assert.match(document.body.textContent, /Cuidado com: policia/);
  fill('Lembrete', '');
  click('Salvar textos');
  assert.equal(field('reminder').value, original);
  app.close();
});

test('the shop: a mobile number as a Pix key is explained, and a good one is saved', async () => {
  const app = await openProduct({ route: 'ajustes' });
  fill('Chave Pix', '11900000000');
  click('Salvar dados da loja');
  assert.match(app.text(), /escreva com \+55 e o DDD/);
  fill('Chave Pix', '+55 11 90000-0000');
  fill('Nome de quem recebe o Pix', 'Ana');
  fill('Cidade de quem recebe', 'Recife');
  click('Salvar dados da loja');
  assert.equal(app.context.store.get().shop.pixCity, 'Recife');
  app.close();
});

test('a full device: nothing changes and the person is told, in every place that saves', async () => {
  const old = { createdOn: addDays(today, -20) };
  const state = { customers: [customer('c', 'Zé', old)], entries: [purchase('a', 'c', today, 100)] };
  const app = await openProduct({ state, route: 'anotar/c' });
  const before = structuredClone(app.context.store.get());
  app.storage.full = true;
  const refused = async action => {
    document.querySelector('.toast-area')?.remove();
    await action();
    await until(() => /não deixou salvar/.test(document.body.textContent));
    assert.deepEqual(app.context.store.get(), before);
  };
  press('5');
  await refused(() => click('Anotar compra'));
  await app.visit('editar/c');
  await refused(() => click('Salvar cliente'));
  await app.visit('cliente/c');
  await refused(async () => {
    click('Estornar');
    await app.answer('Estornar');
  });
  await refused(async () => {
    click('Apagar cliente');
    await app.answer('Apagar cliente');
  });
  await app.visit('mensagens');
  await refused(() => click('Salvar textos'));
  await app.visit('ajustes');
  await refused(() => click('Salvar dados da loja'));
  await refused(() => {
    fill('PIN novo', '1234');
    fill('Repita o PIN', '1234');
    fill('Entendi: se eu esquecer o PIN, só um backup traz a caderneta de volta', true);
    click('Ligar o PIN');
  });
  await app.visit('');
  await refused(() => click('Já guardei'));
  app.close();
  const empty = await openProduct();
  empty.storage.full = true;
  click('Ver com um exemplo');
  assert.match(document.body.textContent, /não deixou salvar/);
  empty.close();
});

test('the PIN: turned on with care, kept out of the backup and turned off only with it', async () => {
  const state = {
    customers: [customer('c', 'Zé', { createdOn: addDays(today, -20) })],
    entries: [purchase('a', 'c', today, 1)],
  };
  const app = await openProduct({ state, route: 'ajustes' });
  assert.match(app.text(), /Não embaralha os dados/);
  fill('PIN novo', '12');
  click('Ligar o PIN');
  assert.match(app.text(), /Use de 4 a 8 números/);
  assert.match(app.text(), /Marque para continuar/);
  fill('PIN novo', '1234');
  fill('Repita o PIN', '1235');
  click('Ligar o PIN');
  assert.match(app.text(), /estão diferentes/);
  fill('Repita o PIN', '1234');
  fill('Entendi: se eu esquecer o PIN, só um backup traz a caderneta de volta', true);
  click('Ligar o PIN');
  await until(() => /O PIN está ligado/.test(app.text()));
  const record = app.lock.get();

  click('Baixar backup');
  await until(() => app.files.length === 1);
  const backup = app.files[0].bytes.toString();
  assert.equal(JSON.parse(backup).data.lastBackup, today);
  assert.equal(app.context.store.get().lastBackup, today); // the first screen stops reminding
  assert.ok(backup.includes('"Zé"'));
  assert.ok(!backup.includes(record.hash) && !backup.includes(record.salt));

  fill('PIN atual', '0000');
  click('Desligar o PIN');
  await until(() => /PIN errado/.test(app.text()));
  assert.equal(app.lock.get().tries, 1);
  fill('PIN atual', '1234');
  click('Desligar o PIN');
  await until(() => /PIN novo/.test(app.text()));
  assert.equal(app.lock.get(), null);

  // "Apagar meus dados" also takes the PIN away.
  app.lock.set(record);
  await app.context.eraseAll();
  assert.equal(app.lock.get(), null);
  const { crypto } = window;
  Object.defineProperty(window, 'crypto', { value: {}, configurable: true });
  app.context.render();
  assert.match(app.text(), /não permite criar o PIN/);
  Object.defineProperty(window, 'crypto', { value: crypto, configurable: true });
  await app.context.product.files.importAll();
  app.close();
});

test('the lock screen opens with the PIN, makes who insists wait and lets who forgot start over', async () => {
  const page = openDom();
  const root = document.getElementById('app');
  const storage = memoryStorage({ [`${SLUG}:data`]: '{}', [`${SLUG}:license`]: 'key' });
  const lock = createPinStore(SLUG, storage);
  const record = await createPin('4321', undefined, 10);
  lock.set(record);
  let open = false;
  let asked = askPin(root, lock, 'Fiado Anotado').then(() => (open = true));
  const tryWith = async pin => {
    const { tries } = lock.get();
    fill('Digite o PIN', pin);
    click('Abrir');
    click('Abrir'); // double tap: counts once
    await until(() => open || lock.get().tries !== tries || /Espere/.test(root.textContent));
    await wait(5);
  };
  await tryWith('0000');
  assert.equal(lock.get().tries, 1);
  assert.match(root.textContent, /PIN errado\./);
  assert.equal(open, false);
  for (let i = 0; i < 4; i++) await tryWith('1111');
  assert.match(root.textContent, /Espere 30 segundos/);
  await tryWith('4321');
  assert.equal(open, false);
  lock.set({ ...lock.get(), waitUntil: 0 });
  await tryWith('4321');
  await asked;
  assert.equal(open, true);
  assert.equal(lock.get().tries, 0);

  asked = askPin(root, lock, 'Fiado Anotado');
  const answer = async label => {
    click('Apagar os dados deste aparelho');
    await until(() => document.querySelector('dialog'));
    [...document.querySelectorAll('dialog button')].find(b => b.textContent === label).click();
    await wait(5);
  };
  await answer('Cancelar');
  assert.ok(lock.get());
  await answer('Apagar e recomeçar');
  await asked;
  assert.equal(lock.get(), null);
  assert.equal(storage.getItem(`${SLUG}:data`), null);
  assert.equal(storage.getItem(`${SLUG}:license`), 'key'); // who paid does not pay again

  storage.setItem(`${SLUG}:pin`, '{broken');
  assert.equal(lock.get(), null);
  page.close();
});

test('the PIN is asked again after five minutes away, not before', async () => {
  const page = openDom();
  const lock = createPinStore(SLUG, memoryStorage());
  lock.set(await createPin('4321', undefined, 10));
  let clock = 1000;
  let reloads = 0;
  lockWhenAway(lock, { now: () => clock, reload: () => reloads++ });
  const go = hidden => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new window.Event('visibilitychange'));
  };
  go(false);
  go(true);
  clock += AWAY_MS - 1;
  go(false);
  assert.equal(reloads, 0);
  go(true);
  clock += AWAY_MS;
  go(false);
  assert.equal(reloads, 1);
  lock.clear();
  go(false);
  assert.equal(reloads, 1);
  page.close();
});
