# Project notes

## Decisions

- **Cents, not reais**: the shared `money.js` works in reais; here thousands of small amounts are added, so the state stores
  whole cents and only the edges convert.
- **Balances are calculated, never stored.** A stored balance can disagree with its entries; a calculated one cannot.
- **A payment is applied when it happens**, to the charges that exist then. Recalculating against all the purchases ever made
  would change, months later, what an old payment had settled.
- **Reversal instead of editing**: the customer may have seen the old number.
- **The PIN lives outside the state.** Inside it, the backup would carry the hash, and restoring an old copy would bring back a
  forgotten PIN. Erasing from the PIN screen keeps the license of who paid.
- **The backup reminder** counts any copy started in "Ajustes" as made, even if the person gives up in the share sheet: the frame
  does not tell. In the button of the first screen, giving up is detected.
- **Orphan entries come back** under "Cliente recuperado": dropping them would erase money to receive.
- **No Map.groupBy**: it is missing in phones that are still common among the audience.
- **The Pix text is not in the PDF**: broken in lines, it copies wrong. The QR Code is there, and the text goes in the message.
- **CSV** with semicolon, decimal comma and BOM (Brazilian Excel); cells that start like a formula get a quote.
- **Identity**: ruled page, blue ballpoint, red margin line. System fonts only.

## Sources (read on 2027-01-01)

- Consumer Code, Law 8,078/1990: arts. 39 IX, 42, 42-A, 43, 52, 71.
  https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
- Civil Code, Law 10,406/2002: arts. 189, 199, 202, 205, 206, 319, 320, 352 to 355, 397, 406 (wording of Law 14,905/2024).
  https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm
- LGPD, Law 13,709/2018: arts. 4, 6, 7, 18, 46, 48.
  https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm
- Small claims courts, Law 9,099/1995: arts. 3, 8, 9, 54. https://www.planalto.gov.br/ccivil_03/leis/l9099.htm

The pages were read through a tool that quotes excerpts, not in full.

## Pending or uncertain

- **Which limitation period applies to a tab without signature** is open to discussion. The guide says so and does not decide.
- **No lawyer reviewed the texts.**
- The schedule of reminders, the limits and the three-month review in the guides are our suggestions, and the texts say so.
- Not tried with real shopkeepers, on a real phone, in the Android package, or paying the Pix in a bank app (the QR Code is read by
  an independent decoder in the tests of the shared tools).
- Not supported: choosing which purchase a payment settles, two devices in the same notebook, more than one agreed day per month.
- Years of heavy use: `localStorage` usually holds about 5 MB. When it is full, the app refuses the entry and says so; it does not
  warn in advance.
