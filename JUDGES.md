# Reviewing Gbangba in five minutes

Everything below runs on the live site with no sign-in, no app install and no money.

| Minute | Open | What you should see |
|---|---|---|
| 0 | https://gbangba.vercel.app/demo | Your own copy of a 10-member market ajo, round 5 of 10, as Ngozi (or whoever still has to pay today). The header says **Held in the middle ₦0**. |
| 1 | *I've paid* → **Receipt with an edited time** | Akọ̀wé reads the receipt; the check *Time inside the ID* fails: the NIP session ID says the transfer happened days earlier than the printed time. The receipt can't be attached. |
| 1 | *I've paid* → **A real-looking receipt** → *Mark as paid, with this receipt* | All checks pass; your row gets one tick (✓, paid). |
| 2 | **Collect as …** (top bar) | You are now the collector. Tap *It arrived* on a payment: two ticks (✓✓). Or *Paste a bank alert* → *Use a sample alert* → Akọ̀wé reads it and a second offline parser cross-checks the amount. |
| 3 | **Ask Akọ̀wé** (bottom right) | Ask *"Abeg, who never pay this week?"* or tap the Yorùbá question. Answers come from the record; it offers buttons, it never ticks by itself. Try the microphone. |
| 4 | **Try to rewrite history** | The server changes an old ₦20,000 payment to ₦2,000 and re-seals the whole chain. Your phone shows *History changed after this phone saw it*, with what you saw and what it says now. *Undo the rewrite* puts it back. |
| 5 | **Verify it yourself** (in *The record*) | Six checks run in your browser: hashes, your phone's copy, the drand beacon's BLS signature, the beacon round fixed in advance, the payout order recomputed, every rule replayed. |

More:

- **Old chat import:** https://gbangba.vercel.app/import → *Try a sample chat (fictional)*. A six-member Pidgin/Yorùbá/Hausa/Igbo chat; Akọ̀wé finds the double record, the ₦10,000 short payment, the two payments the collector never confirmed and the missing one.
- **Where the money sits:** https://gbangba.vercel.app/compare. The treasurer model, a notebook, and Gbangba on the same circle, with sliders.
- **A real new circle:** https://gbangba.vercel.app/new. Create one, open the invite in another browser, join, lock the list and watch the order being drawn from a live drand round about 9 seconds later.
- **From a terminal:** `pnpm verify https://gbangba.vercel.app/c/oja-oba-demo` (6 PASS lines).
- **Measured:** `eval/results.json`: 16/16 planted problems found, 0 false alarms, across 5 chats in 5 languages, against 13/16 and 55 false alarms for keyword search.

Where to look in the code:

- `src/core/state.ts`: the rules every entry must pass, and `describe()` for positions and exposure.
- `src/core/ledger.ts`: canonical JSON, hashing, chain verification, phone-copy comparison.
- `src/core/draw.ts`: seed, unbiased shuffle, guarantor turns, drand BLS verification.
- `src/core/receipt.ts`: the receipt checks, including the NIP session-ID time and bank checks.
- `src/server/ai/akowe.ts`: Akọ̀wé's tools; the only one that touches the record returns a button.
