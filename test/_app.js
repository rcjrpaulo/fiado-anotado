// Starts the real product in jsdom, with the records of the test, and reads what is on the screen.
import { openDom, until, wait } from './_dom.js';
import { startApp } from '../src/ui/kit/app.js';
import { localIso } from '../src/core/dates.js';
import { createProduct } from '../src/ui/screens/index.js';
import { createPinStore } from '../src/ui/screens/lock.js';

export const SLUG = 'fiado-anotado';
export const today = localIso();

export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    full: false,
    getItem: key => map.get(key) ?? null,
    setItem(key, value) {
      if (this.full) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem: key => map.delete(key),
  };
}

/** Opens the app. `state` is what was stored. Returns helpers bound to this page. */
export async function openProduct({ state, route = '', salesOn = false } = {}) {
  const page = openDom();
  const storage = memoryStorage(state ? { [`${SLUG}:data`]: JSON.stringify(state) } : {});
  const config = {
    name: 'Fiado Anotado',
    slug: SLUG,
    siteUrl: '/fiado-anotado',
    salesOn,
    price: '24,90',
    platform: 'web',
  };
  const lock = createPinStore(SLUG, storage);
  location.hash = `#/${route}`;
  await wait();
  const context = await startApp(createProduct(lock), { root: document.getElementById('app'), config, storage });
  // Captures what would be downloaded or shared.
  const files = [];
  window.AndroidShell = {
    saveFile: (name, type, base64) => files.push({ name, type, bytes: Buffer.from(base64, 'base64') }),
    shareFile: (name, type, base64) => files.push({ name, type, bytes: Buffer.from(base64, 'base64') }),
  };
  return {
    ...page,
    context,
    storage,
    lock,
    files,
    text: () => document.querySelector('main').textContent,
    async visit(path) {
      location.hash = `#/${path}`;
      await wait(5);
    },
    /** Waits for the screen with this title. */
    title: text => until(() => document.querySelector('main h1')?.textContent === text),
    async answer(label) {
      await until(() => document.querySelector('dialog'));
      [...document.querySelectorAll('dialog button')].find(b => b.textContent === label).click();
      await wait(5);
    },
  };
}

export const customer = (id, name, extra = {}) => ({
  id,
  name,
  phone: '',
  limit: 0,
  payDay: 0,
  note: '',
  createdOn: today,
  ...extra,
});
export const purchase = (id, customerId, date, cents, due = '', extra = {}) => ({
  id,
  customerId,
  type: 'purchase',
  date,
  cents,
  description: `Compra ${id}`,
  corrects: '',
  reversed: null,
  parts: [{ due, cents }],
  ...extra,
});
export const payment = (id, customerId, date, cents, method = 'cash') => ({
  id,
  customerId,
  type: 'payment',
  date,
  cents,
  description: '',
  corrects: '',
  reversed: null,
  method,
});
