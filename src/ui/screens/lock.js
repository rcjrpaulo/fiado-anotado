// The PIN: where it is kept and the screen that asks for it before the app starts.
import { h, replace } from '../kit/dom.js';
import { button, field, form, showErrors } from '../kit/widgets.js';
import { parsePin, tryPin } from '../../domain/lock.js';
import { confirmForgotten, wrongPinText } from './settings.js';
import { screen } from './shared.js';

export const AWAY_MS = 5 * 60_000;

/** Kept apart from the records, so that the backup never carries it. */
export function createPinStore(slug, storage) {
  const key = `${slug}:pin`;
  return {
    get() {
      try {
        return parsePin(JSON.parse(storage.getItem(key)));
      } catch {
        return null;
      }
    },
    set(record) {
      try {
        storage.setItem(key, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    },
    clear: () => storage.removeItem(key),
    /** For who forgot the PIN. The license of who bought stays. */
    eraseRecords() {
      storage.removeItem(`${slug}:data`);
      storage.removeItem(key);
    },
  };
}

/** Resolves when the right PIN is typed or the records are erased. */
export const askPin = (root, lock, name) =>
  new Promise(resolve => {
    let checking = false;
    const submit = async ({ pin }, element) => {
      if (checking) return;
      checking = true;
      const { open, record } = await tryPin(pin, lock.get(), Date.now());
      checking = false;
      lock.set(record);
      if (open) return void resolve();
      element.querySelector('input').value = '';
      showErrors(element, { pin: wrongPinText(record) });
    };
    const forgot = async () => {
      if (!(await confirmForgotten())) return;
      lock.eraseRecords();
      resolve();
    };
    replace(
      root,
      h(
        'main',
        { id: 'conteudo', tabindex: '-1', class: 'lock' },
        screen(
          name,
          form(
            { class: 'card', onsubmit: submit },
            field({ label: 'Digite o PIN', name: 'pin', type: 'password', inputmode: 'numeric', maxlength: 8 }),
            button('Abrir', null, { kind: 'primary wide', type: 'submit' })
          ),
          h(
            'details',
            null,
            h('summary', null, 'Esqueci o PIN'),
            h(
              'p',
              null,
              'Não guardamos o PIN e ninguém consegue recuperar. Dá para apagar tudo e restaurar um backup.'
            ),
            button('Apagar os dados deste aparelho', forgot, { kind: 'danger' })
          )
        )
      )
    );
    root.querySelector('input').focus();
  });

/** Asks for the PIN again when the person comes back after five minutes in another app. */
export function lockWhenAway(lock, { now = Date.now, reload = () => location.reload() } = {}) {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = now();
    else if (hiddenAt && now() - hiddenAt >= AWAY_MS && lock.get()) reload();
  });
}
