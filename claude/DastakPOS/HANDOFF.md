# Handoff
Last updated: 28 Dec 2026
Current phase: 3 Billing (code delivered, needs device test)

## Done
- Phase 1: Android build succeeded on owner's PC (D:\DastakPOS, com.dastakpos)
- Phase 2A/2B: profile, menu, sizes, add-ons, deals, CSV, tax rates
- Phase 3: cart, discount, split payment, tax, sequential bill numbers
- Passed here: type check, tests, Android JS bundle

## Next task
- Test Phase 3 on device, then Phase 4: printing (need printer model)

## Tested on real device
- 2A, 2B, 3: not confirmed

## Limits
- Prices are before tax. Discount is on the whole bill only
- Cart is lost if the app is closed (hold/resume comes in Phase 6)
- Stock is not reduced yet (Phase 7). No bill history screen yet (Phase 5)

## Waiting on others
- PRA/FBR: POS ID, sandbox token, API document; how to tax split payments
