// Data of who sells: what appears on the statement and how the customer pays.
import { isPixKey, normalizePixKey, pixCode } from '../core/pix.js';

export const PIX_PHONE_MESSAGE =
  'Se a chave é o seu celular, escreva com +55 e o DDD, assim: +55 11 90000-0000. Se é CPF, confira os números.';

/** Returns the messages of the form, by field. Everything is optional, but a Pix key needs name and city. */
export function shopErrors({ pixKey, pixName, pixCity }) {
  if (!pixKey) return {};
  const errors = {};
  if (!isPixKey(pixKey))
    errors.pixKey = /^\d{10,11}$/.test(normalizePixKey(pixKey))
      ? PIX_PHONE_MESSAGE
      : 'Não reconhecemos esta chave. Use CPF, CNPJ, e-mail, celular com +55 ou a chave aleatória completa.';
  if (!pixName) errors.pixName = 'Informe o nome de quem recebe, como está no banco.';
  if (!pixCity) errors.pixCity = 'Informe a cidade. O código do Pix exige.';
  return errors;
}

export const hasPix = shop => Boolean(shop.pixKey) && Object.keys(shopErrors(shop)).length === 0;

/** "Copia e cola" with the amount, or '' when there is no valid key. */
export const pixFor = (shop, cents) =>
  hasPix(shop) && cents > 0
    ? pixCode({ key: shop.pixKey, name: shop.pixName, city: shop.pixCity, amount: cents / 100 })
    : '';

/** What art. 42-A of the Consumer Code requires on collection documents and is still missing. */
export const missingIdentification = shop =>
  [
    [shop.name, 'nome'],
    [shop.address, 'endereço'],
    [shop.document, 'CPF ou CNPJ'],
  ]
    .filter(([value]) => !value)
    .map(([, label]) => label);
