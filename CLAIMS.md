# Claims and their evidence

Every public statement about Gbangba, tagged by how you can check it.

- **REPRODUCIBLE**: run the file or command and get the same result.
- **VERIFIED-LIVE**: true of the deployed site; check it there.
- **MODELED**: arithmetic on stated assumptions, not a measurement.
- **NOT CLAIMED**: things we deliberately don't say.

| Claim | Tier | Evidence |
|---|---|---|
| Members pay the collector directly; Gbangba never receives money | VERIFIED-LIVE | No payment API anywhere in the code; the pay screen shows the collector's own account. `src/components/board/ActionCard.tsx` |
| Only the payer can mark a payment, only that round's collector can confirm it | REPRODUCIBLE | `src/core/state.ts` (`applyEvent`), tests in `src/core/state.test.ts` |
| A rewritten record is caught by phones that saw the old one, even if the chain is re-sealed | REPRODUCIBLE + VERIFIED-LIVE | test *"catches a rewrite that recomputes every hash"* in `src/core/ledger.test.ts`; *Try to rewrite history* in the demo |
| The payout order follows from members' words and a drand round fixed before it existed | REPRODUCIBLE | `pnpm verify <circle url>`; `src/core/draw.ts`; the rules re-derive the order and refuse a hand-picked one (`state.test.ts`) |
| The drand beacon is checked against the League of Entropy's BLS signature | REPRODUCIBLE | `verifyBeacon` in `src/core/draw.ts`; test with a real quicknet beacon in `draw.test.ts` |
| Early turns go only to members whose guarantor accepted from the guarantor's link, and nobody can change their guarantor after the lock | REPRODUCIBLE | `drawOrder`, the `guarantor.named`/`guarantor.accepted` rules; tests in `draw.test.ts` and `state.test.ts` |
| The drand round is fixed while it is still in the future | REPRODUCIBLE | the `circle.locked` rule; `pnpm verify` prints how many seconds ahead it was |
| Receipt checks catch an edited time, a wrong account, a wrong amount and a reused session ID | REPRODUCIBLE | `src/core/receipt.test.ts`; the four sample receipts in the demo |
| Reading old chats: 16/16 planted problems, 0 false alarms; keyword search 13/16 with 55 false alarms | REPRODUCIBLE | `pnpm eval:import <base url>` with the dev server; `eval/chats`, `eval/answers.json`, `eval/results.json` |
| Treasurer model: ₦600,000 with one person on payout day, ₦7.2M per cycle (12 × ₦50,000) | MODELED | `src/core/compare.ts`, pinned in `parsers.test.ts` |
| Expected loss from one vanishing collector: ₦275,000 notebook vs ₦62,500 Gbangba (6 guaranteed turns) | MODELED | same |
| Akọ̀wé understands voice notes in Yorùbá, Hausa, Igbo, Pidgin and English | VERIFIED-LIVE | microphone in the demo; transcription by ElevenLabs Scribe v2, answers by Gemini 3.8 Flash |
| Akọ̀wé cannot change the record | REPRODUCIBLE | `src/server/ai/akowe.ts`: its tools read state; `propose_action` only returns a button for a person to tap |

## Not claimed

- That Gbangba verifies a transfer reached a bank account. It doesn't: the collector's confirmation does.
- That a forged receipt can't pass the checks. A careful forgery can.
- That the record is anchored on a public chain or log. It isn't yet; a phone that never saw the record can't detect a rewrite.
- That any real group uses it yet. The demo group and the chats are fictional.
- That guarantors are legally bound. Gbangba records the promise and the call.
- That a guarantor is a different person. A guarantor link opened in the member's own browser is refused, but a member with two phones could accept their own guarantee; the guarantor's name and relation are on the record for the group to check.

## Simulated in the demo

- The demo group's members, account numbers (starting 00000) and history.
- The sample receipts: unbranded, watermarked SAMPLE, generated for the demo group.
- The *Try to rewrite history* button: it performs, on your demo copy only, the edit a dishonest operator with database access could make.
