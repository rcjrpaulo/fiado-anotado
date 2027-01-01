// Entry point of the app page.
import { readConfig, startApp } from './kit/app.js';
import { safeStorage } from './kit/store.js';
import { createProduct } from './screens/index.js';
import { askPin, createPinStore, lockWhenAway } from './screens/lock.js';

const config = readConfig();
const storage = safeStorage();
const lock = createPinStore(config.slug, storage);
if (lock.get()) await askPin(document.getElementById('app'), lock, config.name);
await startApp(createProduct(lock), { config, storage });
lockWhenAway(lock);
