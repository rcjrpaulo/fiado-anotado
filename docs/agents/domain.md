# Business rules

Official sources were read on 2027-01-01. Links are in `NOTES.md`.

## Amounts (`amount.js`)

- Everything is a whole number of cents, from R$ 0,01 to R$ 999.999,99. Above that it is a typing mistake.
- `parseSum("5,50 + 3,00")` = 850. A third decimal place, a minus sign or an unreadable part refuses the whole text: guessing an
  amount is worse than asking again.
- Installments: equal parts, leftover cents in the first ones (100,00 in 3 = 33,34 + 33,33 + 33,33).

## Due dates (`schedule.js`)

- With an agreed day: the first one **after** the purchase. Bought on the day itself, it is due next month.
- The day is pulled back in short months (31 → Feb 28) and counted from the first installment, so it returns to 31 in March.
- Without an agreed day there is no due date, and the purchase is **never** late: under art. 397, sole paragraph, of the Civil
  Code, without a term the debtor is only in default after being notified.
- Due today is not late. "This week" is today and the next six days.

## Account (`account.js`)

- Entries are read by date; on the same day, in the order they were written down.
- **Each payment settles the oldest charges that exist at that moment.** Age is the due date or, without one, the day of the
  purchase; a tie goes to the one bought first. It follows the idea of art. 355 of the Civil Code (payment without indication goes
  first to what fell due first). Art. 352 lets the debtor indicate another debt: the app does not support it and the guide says so.
- What is paid in excess becomes credit and settles the next purchases. Credit of one customer never reduces what others owe.
- A reversed entry stays in the statement, with date and reason, and changes nothing else.
- The short statement (default in the PDF) starts after the last time the balance was zero or credit.

## Limit

A warning, never a block: the shopkeeper knows the customer. On the limit is fine; above it is not. Zero means no limit.

## Messages (`messages.js`)

- Art. 42 of the Consumer Code (CDC): no ridicule, embarrassment or threat; art. 71 makes it a crime. So the templates are kind,
  `harshWords()` points out risky expressions and there is no list of debtors to share.
- Art. 42-A: collection documents must show name, address and CPF/CNPJ of the supplier. The app asks for the shop's data
  (optional) and warns when something is missing. It never asks for the customer's CPF.
- A line whose `{word}` has no value is left out, with the line ending in ":" just before it.
- The Pix code carries the amount chosen. A mobile number without +55 is refused, because 11 digits look like a CPF.

## Interest and fines

Not calculated, on purpose. They depend on what was agreed before the sale (CDC, art. 52), the fine is limited to 2% in these
contracts (art. 52, § 1) and, without an agreed rate, the legal one changes every month (Civil Code, art. 406).

## PIN (`lock.js`)

- 4 to 8 digits, PBKDF2-SHA-256 with 310,000 iterations and a random salt. A short PIN can still be found by brute force by who
  copies the storage; and the records are not encrypted anyway. The screen says it only stops a casual look.
- Five wrong tries: 30 seconds of wait. Back after five minutes in another app: asks again.
- Forgotten: erase the records of the device and restore a backup. The backup has no PIN, so an old copy never locks anyone out.

## Customers' data (LGPD)

Minimum data (art. 6, III); the shopkeeper is responsible for it. Removing a customer removes the history (art. 18).

## Free version

15 customers, entries without limit. Example customers count while they exist. Editing, receiving, exporting and erasing are
never blocked.
