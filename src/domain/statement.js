// Statement of one customer in PDF, with the Pix QR Code.
import { createReport } from '../core/report.js';
import { wrapText } from '../core/pdf.js';
import { qrModules } from '../core/qr.js';
import { brDate } from '../core/dates.js';
import { sinceSettled } from './account.js';
import { reais, typed } from './amount.js';
import { METHODS } from './closing.js';
import { pixFor } from './shop.js';

const ACCENT = '#1f3f9a';
const QR_SIZE = 42;

/** "Compra: 2 pães (3 parcelas)", "Pagamento em Pix", with what happened to a reversed entry. */
export function entryTitle(entry) {
  const kind =
    entry.type === 'purchase'
      ? `Compra${entry.parts.length > 1 ? ` em ${entry.parts.length} parcelas` : ''}`
      : `Pagamento${entry.method === 'other' ? '' : ` (${METHODS[entry.method].toLowerCase()})`}`;
  return entry.description ? `${kind}: ${entry.description}` : kind;
}

export const reversalNote = ({ date, reason }) => `Estornado em ${brDate(date)}${reason ? `: ${reason}` : ''}`;

export const installmentName = ({ description, date, number, of }) =>
  `${description || `Compra de ${brDate(date)}`}${of > 1 ? ` (${number} de ${of})` : ''}`;

/** "A conta está em R$ 10,00", "quitada" or "com crédito". */
export const balanceText = balance =>
  balance > 0
    ? `Em aberto: ${reais(balance)}`
    : balance < 0
      ? `Crédito do cliente: ${reais(-balance)}`
      : 'Conta em dia: nada em aberto';

function drawEntries(doc, account, full) {
  const rows = full ? account.rows : sinceSettled(account);
  const first = rows[0];
  doc.heading('Compras e pagamentos');
  if (rows.length < account.rows.length)
    doc.text(`Desde ${brDate(first.entry.date)}. Antes disso, a conta estava em dia.`, { fill: '#4b5563' });
  doc.table({
    columns: [
      { title: 'Data', width: 2.3 },
      { title: 'Lançamento', width: 6.5 },
      { title: 'Compra', width: 2.3, align: 'right' },
      { title: 'Pagamento', width: 2.5, align: 'right' },
      { title: 'Saldo', width: 2.4, align: 'right' },
    ],
    rows: rows.map(({ entry, balance }) => {
      const amount = typed(entry.cents);
      const column = entry.reversed ? '' : amount;
      const title = entry.reversed
        ? `${entryTitle(entry)}, ${amount}. ${reversalNote(entry.reversed)}`
        : entryTitle(entry);
      const isPurchase = entry.type === 'purchase';
      return [brDate(entry.date), title, isPurchase ? column : '', isPurchase ? '' : column, typed(balance)];
    }),
  });
}

function drawOpen(doc, { open }, today) {
  if (!open.length) return;
  doc.heading('O que está em aberto');
  doc.table({
    columns: [
      { title: 'Vencimento', width: 3 },
      { title: 'De qual compra', width: 8 },
      { title: 'Em aberto', width: 3, align: 'right' },
    ],
    rows: open.map(charge => [
      charge.due ? `${brDate(charge.due)}${charge.due < today ? ' (vencido)' : ''}` : 'Sem data',
      installmentName(charge),
      typed(charge.open),
    ]),
  });
}

function drawPix(doc, shop, cents) {
  const code = pixFor(shop, cents);
  if (!code) return;
  doc.ensure(QR_SIZE + 16);
  doc.heading(`Pagar ${reais(cents)} com Pix`);
  const top = doc.y;
  doc.pdf.qr(qrModules(code), doc.margin, top, QR_SIZE);
  const left = doc.margin + QR_SIZE + 6;
  const lines = [
    `Recebe: ${shop.pixName}`,
    'Aponte a câmera do app do banco para o código.',
    'Está vendo este extrato no próprio celular? Use o código copia e cola que veio na mensagem ou peça para a loja.',
  ];
  let y = top + 4;
  for (const line of lines.flatMap(text => wrapText(text, doc.width - QR_SIZE - 6, 10))) {
    doc.pdf.text(line, left, y, { size: 10, fill: '#1f2937' });
    y += 5;
  }
  doc.y = Math.max(top + QR_SIZE, y) + 4;
}

/** `full` shows the whole history; otherwise, only since the last time the account was settled. */
export function statementPdf({ shop, customer, account, today, full = false }) {
  const doc = createReport({
    title: `Extrato de ${customer.name}`,
    accent: ACCENT,
    footer: `${shop.name ? `${shop.name}. ` : ''}Extrato de ${brDate(today)}. Não é nota fiscal.`,
  });
  if (shop.name) doc.text(shop.name, { size: 16, bold: true, fill: ACCENT });
  doc.text([shop.document, shop.address, shop.phone].filter(Boolean).join(' · '), { size: 9, fill: '#4b5563', gap: 3 });
  doc.rule();
  doc.text(`Extrato de ${customer.name}`, { size: 14, bold: true });
  doc.text(`Posição em ${brDate(today)}`, { fill: '#4b5563' });
  doc.text(balanceText(account.balance), { size: 15, bold: true, gap: 1 });
  if (account.overdue) doc.text(`Já vencido: ${reais(account.overdue)}`, { bold: true });
  if (account.rows.length) drawEntries(doc, account, full);
  drawOpen(doc, account, today);
  drawPix(doc, shop, account.overdue || account.balance);
  doc.text(
    'Cada pagamento quita primeiro o que vence antes. Achou alguma diferença? Fale com a loja para conferir e corrigir.',
    { size: 9, fill: '#4b5563' }
  );
  return doc.finish();
}
