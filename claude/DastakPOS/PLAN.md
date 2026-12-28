# POS App Plan
(Changes rarely. Edit only when a decision changes.)

## Product
Offline-first Android POS for restaurants and retail. React Native CLI (not Expo), TypeScript, SQLite (op-sqlite, own migrations in src/db/migrations.ts, no ORM).

## Fixed rules
- Money is stored as integers (paisa), never floats.
- Stock: off by default for restaurant food, on for retail; each item can override.
- Bills are never deleted. Use void/return with a reason.
- Tax rates are editable settings and can differ by payment method.
- Never invent an FBR/PRA invoice number. Unsent sales show "not synced".
- Every database change needs a migration.

## Phases
- [x] 1 Foundation: project, theme, database, business types, stock flag, tax fields. Done: app opens on device.
- [ ] 2A Menu: business profile, categories, items, sizes. Done: menu saved on device.
- [ ] 2B Menu extras: add-ons, deals, CSV import, tax rates. Done: menu imported.
- [ ] 3 Billing: cart, discounts, payments, split, tax, bill numbers. Done: total tests pass.
- [ ] 4 Printing: Bluetooth, USB, LAN, 58/80mm, Urdu. Done: real receipt prints.
- [ ] 5 Control: PINs, void/return, shifts, day-end report, backup. Done: full day runs.
- [ ] 6 Restaurant: tables, order types, kitchen slips, hold, split/merge. Done: table order works.
- [ ] 7 Inventory: barcode, stock, suppliers, udhaar, expiry, IMEI. Done: stock matches sales.
- [ ] 8 FBR/PRA: sending, QR, offline queue, credit notes. Done: sandbox accepts invoices.
- [ ] 9 Release: license, Urdu screens, stress tests, signed APK. Done: ready for client.

Note: for a PRA-registered restaurant client, do Phase 8 right after Phase 6.

## Working rules for the AI
- Read PLAN.md and HANDOFF.md first.
- Work on the current phase only. Propose a short task list and wait for OK.
- Change only the files needed; do not rewrite the whole project.
- Explain in simple English. The owner knows JavaScript, not Android/Kotlin.
- At session end, rewrite HANDOFF.md.
