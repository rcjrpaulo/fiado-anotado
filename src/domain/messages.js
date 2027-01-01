// Texts for WhatsApp: three templates the person can edit. Art. 42 of the Consumer Code forbids threat and embarrassment.
import { brDate } from '../core/dates.js';
import { searchable } from '../core/text.js';
import { reais } from './amount.js';
import { pixFor } from './shop.js';

export const TEMPLATES = {
  reminder: {
    label: 'Lembrete',
    text: `Oi, {nome}! Tudo bem?
Passando para lembrar da sua conta: {valor}.
O combinado é dia {vencimento}.
Se preferir pagar por Pix, é só copiar o código abaixo:
{pix}
Qualquer dúvida, é só me chamar.
{loja}
{dados}`,
  },
  overdue: {
    label: 'Conta vencida',
    text: `Oi, {nome}! Tudo bem?
Vi aqui que ficou em aberto {valor}.
O combinado era dia {vencimento}.
Se já pagou, me avise que eu confiro. Se estiver apertado, me chame e a gente combina outra data.
Para pagar por Pix, copie o código abaixo:
{pix}
Agradeço desde já!
{loja}
{dados}`,
  },
  thanks: {
    label: 'Agradecimento',
    text: `Oi, {nome}!
Recebi seu pagamento de {valor}. Agradeço de coração!
Ainda fica em aberto: {saldo}.
{loja}`,
  },
};
export const PLACEHOLDERS = ['nome', 'valor', 'vencimento', 'saldo', 'pix', 'loja', 'dados'];
export const MAX_TEMPLATE = 1000;

/**
 * Fills the template. A line that depends on something missing (no Pix key, no date agreed) is left out, and so is the
 * line that only announces it: one that ends in ":" right before.
 */
export function fillTemplate(template, values) {
  const kept = [];
  for (const line of template.split('\n')) {
    const names = [...line.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).filter(name => PLACEHOLDERS.includes(name));
    if (names.some(name => !values[name])) {
      if (kept.at(-1)?.trimEnd().endsWith(':')) kept.pop();
      continue;
    }
    kept.push(line.replace(/\{(\w+)\}/g, (whole, name) => (PLACEHOLDERS.includes(name) ? values[name] : whole)));
  }
  return kept.join('\n').trim();
}

/** The template that suits the account now. */
export const suggestedKind = account => (account.overdue > 0 ? 'overdue' : account.balance > 0 ? 'reminder' : 'thanks');

/** Amounts that make sense to ask for, without repeating: [[cents, label, date]]. */
export function amountChoices(account) {
  const choices = [
    [account.overdue, 'O que já venceu', account.overdueSince],
    [account.nextAmount, 'O próximo vencimento', account.nextDue],
    [Math.max(0, account.balance), 'Tudo o que está em aberto', ''],
  ].filter(([cents]) => cents > 0);
  return choices.filter(([cents], i) => choices.findIndex(([other]) => other === cents) === i);
}

export const lastPayment = account =>
  account.rows.findLast(({ entry }) => entry.type === 'payment' && !entry.reversed)?.entry.cents ?? 0;

/** The message ready to send. `cents` and `due` are what is being asked for (or what was received, in the thanks). */
export function buildMessage({ kind, templates, shop, customer, account, cents, due }) {
  const balance = Math.max(0, account.balance);
  return fillTemplate(templates[kind], {
    nome: customer.name.split(' ')[0],
    valor: cents > 0 ? reais(cents) : '',
    vencimento: brDate(due),
    saldo: balance ? reais(balance) : '',
    pix: kind === 'thanks' ? '' : pixFor(shop, cents),
    loja: shop.name,
    dados: [shop.document, shop.address].filter(Boolean).join(', '),
  });
}

const HARSH =
  /\b(caloteir[oa]s?|calote|vergonha|vagabund[oa]|ladr(ao|a)|safad[oa]|policia|delegacia|process(o|ar|ado)|justica|advogad[oa]|spc|serasa|nome sujo|sujar (o )?(seu )?nome|ultimo aviso|vou (ai|contar|expor|publicar)|seu (patrao|chefe)|sua familia)\b/g;
/** Expressions that may sound like a threat or embarrassment. It warns; who decides is the person. */
export const harshWords = text => [...new Set(searchable(text).match(HARSH) ?? [])];
