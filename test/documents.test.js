import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAccount } from '../src/domain/account.js';
import { ITERATIONS, WAIT_MS, createPin, isPin, parsePin, tryPin, waitLeft } from '../src/domain/lock.js';
import {
  TEMPLATES,
  amountChoices,
  buildMessage,
  fillTemplate,
  harshWords,
  lastPayment,
  suggestedKind,
} from '../src/domain/messages.js';
import { PIX_PHONE_MESSAGE, hasPix, missingIdentification, pixFor, shopErrors } from '../src/domain/shop.js';
import { balanceText, entryTitle, statementPdf } from '../src/domain/statement.js';
import { parseState } from '../src/domain/state.js';

const TODAY = '2027-01-20';
const SHOP = {
  name: 'Mercadinho da Vila',
  document: '00.000.000/0000-00',
  address: 'Rua das Flores, 10',
  phone: '(00) 3000-0000',
  pixKey: 'loja@exemplo.com',
  pixName: 'Mercadinho',
  pixCity: 'Recife',
};
const BARE = Object.fromEntries(Object.keys(SHOP).map(key => [key, '']));
const templates = Object.fromEntries(Object.entries(TEMPLATES).map(([kind, { text }]) => [kind, text]));
const accountOf = (...entries) =>
  buildAccount(parseState({ entries: entries.map((e, i) => ({ id: `e${i}`, customerId: 'c', ...e })) }).entries, TODAY);
const buy = (date, cents, due = '') => ({
  type: 'purchase',
  date,
  cents,
  description: 'Arroz',
  parts: [{ due, cents }],
});
const pay = (date, cents, method = 'pix') => ({ type: 'payment', date, cents, method });
const customer = { id: 'c', name: 'Rosa Maria', phone: '', limit: 0, payDay: 0, note: '' };

test('a mobile number without +55 is not accepted as a Pix key, and the message teaches', () => {
  assert.equal(shopErrors({ ...SHOP, pixKey: '11900000000' }).pixKey, PIX_PHONE_MESSAGE);
  assert.equal(shopErrors({ ...SHOP, pixKey: '11 90000-0000' }).pixKey, PIX_PHONE_MESSAGE);
  assert.match(shopErrors({ ...SHOP, pixKey: 'minha chave' }).pixKey, /Não reconhecemos/);
  assert.deepEqual(shopErrors({ ...SHOP, pixKey: '+55 11 90000-0000' }), {});
  assert.deepEqual(Object.keys(shopErrors({ ...SHOP, pixName: '', pixCity: '' })), ['pixName', 'pixCity']);
  assert.deepEqual(shopErrors(BARE), {});
  assert.equal(hasPix({ ...SHOP, pixCity: '' }), false);
  assert.equal(pixFor(SHOP, 0), '');
  assert.match(pixFor(SHOP, 1050), /540510\.505802BR/); // field 54, size 05, "10.50"
});

test('what art. 42-A requires and is missing', () => {
  assert.deepEqual(missingIdentification(BARE), ['nome', 'endereço', 'CPF ou CNPJ']);
  assert.deepEqual(missingIdentification(SHOP), []);
});

test('a line that depends on something missing leaves, with the line that announces it', () => {
  assert.equal(fillTemplate('Oi, {nome}!\nCódigo:\n{pix}\nTchau', { nome: 'Rosa' }), 'Oi, Rosa!\nTchau');
  assert.equal(fillTemplate('{pix}\nfim {outro}', {}), 'fim {outro}');
  assert.equal(fillTemplate('Oi, {nome}', { nome: '{valor}', valor: '1' }), 'Oi, {valor}'); // filled only once
});

test('the overdue message asks for what is late, politely, with the Pix of that amount', () => {
  const account = accountOf(buy('2027-01-02', 1000, '2027-01-10'), buy('2027-01-03', 500, '2027-02-10'));
  assert.equal(suggestedKind(account), 'overdue');
  const [[cents, , due]] = amountChoices(account);
  const text = buildMessage({ kind: 'overdue', templates, shop: SHOP, customer, account, cents, due });
  assert.equal(
    text,
    `Oi, Rosa! Tudo bem?
Vi aqui que ficou em aberto R$ 10,00.
O combinado era dia 10/01/2027.
Se já pagou, me avise que eu confiro. Se estiver apertado, me chame e a gente combina outra data.
Para pagar por Pix, copie o código abaixo:
${pixFor(SHOP, 1000)}
Agradeço desde já!
Mercadinho da Vila
00.000.000/0000-00, Rua das Flores, 10`
  );
});

test('the reminder without Pix, date or shop data has no loose end', () => {
  const account = accountOf(buy('2027-01-02', 1000));
  assert.equal(suggestedKind(account), 'reminder');
  assert.deepEqual(amountChoices(account), [[1000, 'Tudo o que está em aberto', '']]);
  assert.equal(
    buildMessage({ kind: 'reminder', templates, shop: BARE, customer, account, cents: 1000, due: '' }),
    'Oi, Rosa! Tudo bem?\nPassando para lembrar da sua conta: R$ 10,00.\nQualquer dúvida, é só me chamar.'
  );
});

test('the amounts offered do not repeat', () => {
  const account = accountOf(
    buy('2027-01-02', 1000, '2027-01-10'),
    buy('2027-01-03', 500, '2027-02-10'),
    buy('2027-01-03', 200)
  );
  assert.deepEqual(amountChoices(account), [
    [1000, 'O que já venceu', '2027-01-10'],
    [500, 'O próximo vencimento', '2027-02-10'],
    [1700, 'Tudo o que está em aberto', ''],
  ]);
  assert.equal(amountChoices(accountOf(buy('2027-01-02', 1000, '2027-01-10'))).length, 1);
});

test('the thanks say what came in and what is still open', () => {
  const partial = accountOf(buy('2027-01-02', 1000), pay('2027-01-03', 400));
  const thanks = account =>
    buildMessage({ kind: 'thanks', templates, shop: SHOP, customer, account, cents: lastPayment(account), due: '' });
  assert.equal(
    thanks(partial),
    'Oi, Rosa!\nRecebi seu pagamento de R$ 4,00. Agradeço de coração!\nAinda fica em aberto: R$ 6,00.\nMercadinho da Vila'
  );
  const settled = accountOf(buy('2027-01-02', 1000), pay('2027-01-03', 1000));
  assert.equal(suggestedKind(settled), 'thanks');
  assert.doesNotMatch(thanks(settled), /aberto/);
  assert.equal(lastPayment(accountOf(buy('2027-01-02', 1000))), 0);
});

test('our own texts are not harsh, and a threat is pointed out', () => {
  assert.deepEqual(harshWords(Object.values(templates).join('\n')), []);
  assert.deepEqual(harshWords('Último aviso! Vou para a Justiça e seu nome vai pro SPC. Justiça!'), [
    'ultimo aviso',
    'justica',
    'spc',
  ]);
});

const textOf = bytes => Buffer.from(bytes).toString('latin1');

test('the statement in PDF brings the shop, every entry, the balance, what is open and the Pix', () => {
  const account = accountOf(
    buy('2026-12-01', 2000),
    pay('2026-12-05', 2000, 'other'),
    buy('2027-01-02', 1000, '2027-01-10'),
    { ...buy('2027-01-03', 99000), reversed: { date: '2027-01-04', reason: 'valor errado' } },
    { ...buy('2027-01-05', 900), parts: [450, 450].map((cents, i) => ({ due: `2027-0${i + 2}-10`, cents })) }
  );
  const pdf = full => textOf(statementPdf({ shop: SHOP, customer, account, today: TODAY, full }));
  const short = pdf(false);
  for (const text of [
    'Mercadinho da Vila',
    '00.000.000/0000-00',
    'Extrato de Rosa Maria',
    'Em aberto: R$ 19,00', // 10,00 + 9,00
    'Já vencido: R$ 10,00',
    'Estornado em', // the line breaks before the date
    'Arroz \\(2 de 2\\)',
    'Pagar R$ 10,00 com Pix',
    'Desde 02/01/2027',
  ])
    assert.ok(short.includes(text), text);
  assert.ok(!short.includes('01/12/2026'));
  assert.ok(pdf(true).includes('01/12/2026'));
});

test('the statement of an empty or settled account, without shop data, has no Pix', () => {
  const empty = textOf(statementPdf({ shop: BARE, customer, account: accountOf(), today: TODAY }));
  assert.ok(empty.includes('Conta em dia'));
  assert.ok(!empty.includes('Pix'));
});

test('titles and balances in words', () => {
  assert.equal(entryTitle({ type: 'payment', method: 'cash', description: '' }), 'Pagamento (dinheiro)');
  assert.equal(entryTitle({ type: 'payment', method: 'other', description: 'troca' }), 'Pagamento: troca');
  assert.equal(entryTitle({ type: 'purchase', parts: [1, 2], description: '' }), 'Compra em 2 parcelas');
  assert.equal(balanceText(-500), 'Crédito do cliente: R$ 5,00');
  assert.equal(balanceText(0), 'Conta em dia: nada em aberto');
});

test('the PIN opens only with the right number, and the record does not reveal it', async () => {
  const record = await createPin('1234', undefined, 10);
  assert.deepEqual(Object.keys(record), ['salt', 'hash', 'iterations', 'tries', 'waitUntil']);
  assert.ok(!JSON.stringify(record).includes('1234'));
  assert.equal((await tryPin('1234', record, 0)).open, true);
  for (const pin of ['1235', '123', '', '12345']) assert.equal((await tryPin(pin, record, 0)).open, false, pin);
  assert.notEqual((await createPin('1234', undefined, 10)).hash, record.hash); // the salt changes
  assert.ok(ITERATIONS >= 300_000);
  assert.deepEqual(['123', '1234', '12345678', '123456789', '12a4'].map(isPin), [false, true, true, false, false]);
});

test('the hash is PBKDF2 with SHA-256, as Node computes it', async () => {
  // pbkdf2Sync does not go through our code or crypto.subtle.
  const { pbkdf2Sync } = await import('node:crypto');
  const record = await createPin('987654', undefined, 1000);
  const expected = pbkdf2Sync('987654', Buffer.from(record.salt, 'hex'), 1000, 32, 'sha256').toString('hex');
  assert.equal(record.hash, expected);
});

test('five wrong tries make the person wait 30 seconds, even with the right PIN', async () => {
  let record = await createPin('1234', undefined, 10);
  for (let i = 0; i < 4; i++) ({ record } = await tryPin('0000', record, 1000));
  assert.equal(waitLeft(record, 1000), 0);
  ({ record } = await tryPin('0000', record, 1000));
  assert.equal(waitLeft(record, 1000), WAIT_MS);
  assert.equal((await tryPin('1234', record, 2000)).open, false);
  const after = await tryPin('1234', record, 1000 + WAIT_MS);
  assert.equal(after.open, true);
  assert.deepEqual([after.record.tries, after.record.waitUntil], [0, 0]);
  assert.equal(waitLeft({ waitUntil: 9e15 }, 0), WAIT_MS); // clock changed: never locked for days
});

test('a damaged PIN record means no PIN, never a door that does not open', async () => {
  const record = await createPin('1234', undefined, 10);
  assert.deepEqual(parsePin({ ...record, extra: 1 }), record);
  assert.deepEqual(parsePin({ ...record, tries: 'x', waitUntil: -1 }), record);
  for (const raw of [null, {}, { ...record, salt: 'zz' }, { ...record, hash: '' }, { ...record, iterations: 1e12 }])
    assert.equal(parsePin(raw), null);
});
