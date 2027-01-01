// The day of a shop: first customer, purchases, installments, payment, correction, reminder, closing, PIN and restore.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, click, content, fill, fits, openApp, openTab } from './support.js';

const scheme = value => [{ name: 'prefers-color-scheme', value }];
const SCREENS = [
  '',
  'clientes',
  'cliente/ex-tiao',
  'anotar/ex-rosa',
  'receber/ex-rosa',
  'cobrar/ex-tiao',
  'fechamento',
];
const shotName = route => route.split('/')[0] || 'inicio';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const title = (tab, text) =>
  tab.waitForFunction(wanted => document.querySelector('main h1')?.textContent === wanted, { timeout: 5000 }, text);

/** Taps the keys of the screen, as with the thumb. */
async function tapKeys(tab, keys) {
  for (const key of keys)
    await tab.evaluate(
      wanted => [...document.querySelectorAll('.key')].find(k => k.textContent === wanted).click(),
      key
    );
}

async function waitForFile(folder, pattern) {
  for (let i = 0; i < 50; i++) {
    const name = readdirSync(folder).find(file => pattern.test(file));
    if (name) return join(folder, name);
    await pause(100);
  }
  throw new Error(`No file ${pattern} in the downloads`);
}

async function fillShop(tab) {
  await openApp(tab, 'ajustes');
  await fill(tab, 'Nome da loja ou o seu', 'Mercadinho da Vila');
  await fill(tab, 'Seu CPF ou CNPJ', '00.000.000/0000-00');
  await fill(tab, 'Endereço', 'Rua das Flores, 10');
  await fill(tab, 'Chave Pix', '11900000000');
  await click(tab, 'Salvar dados da loja');
  check('a mobile number without +55 is explained', (await content(tab)).includes('escreva com +55 e o DDD'));
  await fill(tab, 'Chave Pix', 'loja@exemplo.com');
  await fill(tab, 'Nome de quem recebe o Pix', 'Mercadinho');
  await fill(tab, 'Cidade de quem recebe', 'Recife');
  await click(tab, 'Salvar dados da loja');
}

async function sellAndReceive(tab, shot) {
  const evil = '<img src=x onerror=alert(1)>';
  await openApp(tab);
  await shot(tab, 'vazio');
  await click(tab, 'Cadastrar cliente');
  await title(tab, 'Novo cliente');
  await fill(tab, 'Nome ou apelido', evil);
  await fill(tab, 'Observação (opcional)', evil);
  await click(tab, 'Salvar cliente');
  await title(tab, evil);
  check('a name with HTML is only text', (await tab.$('main img')) === null);

  await click(tab, 'Anotar compra');
  await title(tab, 'Anotar compra');
  await tapKeys(tab, ['5', ',', '5', '0', '+', '3']);
  check('the keypad adds: 5,50 + 3 = 8,50', (await content(tab)).includes('= R$ 8,50'));
  await fill(tab, 'O que levou (opcional)', evil);
  await click(tab, 'Anotar compra');
  await title(tab, evil);
  check('the purchase is in the balance', (await content(tab)).includes('Em aberto: R$ 8,50'));

  await click(tab, 'Anotar compra');
  await title(tab, 'Anotar compra');
  await fill(tab, 'Valor', '100');
  await tab.$eval('details.more', details => (details.open = true));
  await fill(tab, 'Em quantas parcelas', '3');
  check('the installments close to the cent', /R\$ 33,34 · .*R\$ 33,33 · .*R\$ 33,33/.test(await content(tab)));
  await shot(tab, 'parcelas');
  await click(tab, 'Anotar compra');
  await title(tab, evil);

  await click(tab, 'Anotar pagamento');
  await title(tab, 'Anotar pagamento');
  await fill(tab, 'Valor', '8,50');
  await click(tab, 'Anotar pagamento');
  await title(tab, evil);
  check('the payment settles the oldest purchase', (await content(tab)).includes('Em aberto: R$ 100,00'));

  await click(tab, 'Corrigir');
  await title(tab, 'Corrigir lançamento');
  await fill(tab, 'Valor', '8');
  await click(tab, 'Salvar correção');
  await title(tab, evil);
  const text = await content(tab);
  check('the correction counts and the wrong entry stays', text.includes('R$ 100,50') && text.includes('Estornado em'));
  await shot(tab, 'correcao', { fullPage: true });
}

async function remindAndClose(tab, shot, downloads) {
  await openApp(tab, 'clientes');
  await tab.evaluate(() => document.querySelector('.row').click());
  await click(tab, 'Mandar lembrete');
  await title(tab, 'Mandar mensagem');
  const link = await tab.$$eval('a', links => links.find(a => a.textContent === 'Abrir no WhatsApp').href);
  check('WhatsApp receives the text with the Pix', decodeURIComponent(link).includes('br.gov.bcb.pix'));
  await click(tab, 'Enviar extrato em PDF');
  const pdf = await waitForFile(downloads, /^extrato-.*\.pdf$/);
  check('the statement is a PDF', readFileSync(pdf).subarray(0, 5).toString() === '%PDF-');
  await openApp(tab, 'fechamento');
  await click(tab, 'Baixar tudo');
  const csv = readFileSync(await waitForFile(downloads, /\.csv$/), 'utf8');
  check('the spreadsheet has every entry, the reversed one too', csv.trim().split('\r\n').length === 5);
  await openApp(tab, 'ajustes');
  await shot(tab, 'ajustes', { fullPage: true });
  await click(tab, 'Baixar backup');
  return waitForFile(downloads, /backup.*\.json$/);
}

async function lockAndRestore(tab, shot, backup) {
  await fill(tab, 'PIN novo', '4321');
  await fill(tab, 'Repita o PIN', '4321');
  await fill(tab, 'Entendi: se eu esquecer o PIN, só um backup traz a caderneta de volta', true);
  await click(tab, 'Ligar o PIN');
  await tab.waitForFunction(() => /O PIN está ligado/.test(document.body.innerText));
  await tab.reload({ waitUntil: 'load' });
  await tab.waitForSelector('main.lock');
  check('the app opens asking for the PIN, without records on the screen', !(await content(tab)).includes('R$'));
  await shot(tab, 'pin');
  await fill(tab, 'Digite o PIN', '1111');
  await click(tab, 'Abrir');
  await tab.waitForFunction(() => /PIN errado/.test(document.body.innerText));
  await fill(tab, 'Digite o PIN', '4321');
  await click(tab, 'Abrir');
  await tab.waitForSelector('#app[data-ready="1"]');
  check('the right PIN opens', true);

  await tab.reload({ waitUntil: 'load' });
  await tab.waitForSelector('main.lock');
  await tab.$eval('.lock details', details => (details.open = true));
  await click(tab, 'Apagar os dados deste aparelho');
  await click(tab, 'Apagar e recomeçar');
  await tab.waitForSelector('#app[data-ready="1"]');
  await openApp(tab, 'ajustes');
  const input = await tab.$('#restore-file');
  await input.uploadFile(backup);
  await tab.waitForSelector('dialog');
  await click(tab, 'Restaurar');
  await pause(300);
  await openApp(tab);
  check('the backup made before the PIN brings everything back', (await content(tab)).includes('R$ 100,50'));
  await tab.reload({ waitUntil: 'load' });
  check('the restored app does not ask for a PIN', (await tab.$('main.lock')) === null);
}

/** `shot(tab, name)` saves a screenshot when SHOTS=folder is set. */
export async function productChecks(browser, { shot }) {
  const log = { external: [], errors: [] };
  const downloads = process.env.DOWNLOADS || mkdtempSync(join(tmpdir(), 'e2e-files-'));
  mkdirSync(downloads, { recursive: true });
  const tab = await openTab(browser, log);
  // The share sheet belongs to the system and nobody would answer it here: the file goes to the downloads instead.
  await tab.evaluateOnNewDocument(() => {
    navigator.canShare = () => false;
  });
  const session = await tab.createCDPSession();
  await session.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await tab.emulateMediaFeatures(scheme('light'));
  await sellAndReceive(tab, shot);
  await fillShop(tab);
  const backup = await remindAndClose(tab, shot, downloads);
  await lockAndRestore(tab, shot, backup);

  await openApp(tab, 'ajustes');
  await click(tab, 'Apagar meus dados deste aparelho');
  await click(tab, 'Apagar tudo');
  await fillShop(tab);
  await openApp(tab);
  await click(tab, 'Ver com um exemplo');
  check('the example adds up: 253,40', (await content(tab)).includes('R$ 253,40'));
  for (const [look, suffix] of [
    ['light', ''],
    ['dark', '-escuro'],
  ]) {
    await tab.emulateMediaFeatures(scheme(look));
    for (const route of SCREENS) {
      await openApp(tab, route);
      await tab.$$eval('.toast', toasts => toasts.forEach(toast => toast.remove()));
      await shot(tab, shotName(route) + suffix);
      await shot(tab, `${shotName(route)}-inteiro${suffix}`, { fullPage: true });
    }
  }
  await tab.emulateMediaFeatures(scheme('light'));
  await openApp(tab, 'cobrar/ex-tiao');
  await click(tab, 'Enviar extrato em PDF');
  await waitForFile(downloads, /^extrato-tiao/);
  await tab.setViewport({ width: 320, height: 640 });
  const wide = [];
  for (const route of [...SCREENS, 'editar', 'mensagens', 'ajustes', 'corrigir/ex-6']) {
    await openApp(tab, route);
    if (!(await fits(tab))) wide.push(route || 'inicio');
  }
  check('every screen of the app fits in 320 px', wide.length === 0, wide.join(', '));
  if (!process.env.DOWNLOADS) rmSync(downloads, { recursive: true, force: true });
  check('no error or external request', log.errors.length + log.external.length === 0, log.errors.join(' | '));
  await tab.close();
}
