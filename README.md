# Gbangba

**Ajo where nobody holds the pot.** Members pay each round's collector straight into the collector's own account, both sides tick every payment, and every phone in the group checks that the record was never quietly rewritten. ₦0 ever rests with an organiser, because there is no organiser account to rest in.

**Live:** https://gbangba.vercel.app · **Try the demo group (no sign-in):** https://gbangba.vercel.app/demo

![This round's money as dots of ₦1,000, streaming around the group straight to the collector. Nothing passes through the middle.](docs/landing.png)

---

On 29 November 2026 the secretary of a ₦1M-a-week traders' contribution group at Arena Market, Lagos [reportedly left for the Netherlands with ₦63 million](https://vanedonline.com/2026/11/29/arena-market-trader-allegedly-flees-to-netherlands-with-%e2%82%a663-million-contribution-money/), apologised in the group's WhatsApp and deleted his account. Every December the same story runs in a new market: the collector, the secretary or the "mama osusu" who held everyone's money is gone before payout day ([Zikoko, 16 Nov](https://www.zikoko.com/money/nigerians-share-their-ajo-horror-stories/), [TheRadar, 22 Nov](https://theradar.ng/business/ajo-esusu-and-december-thrift-how-the-money-moves-and-who-protects-members-when-it-fails)).

Ajo (esusu, adashe, isusu, osusu) is how millions of Nigerians save for rent, stock and school fees. It fails in two ways: **the person holding the money disappears**, or **an early collector stops paying** after taking the pot. Gbangba removes the first and covers the second.

## What it does

- **Pay the collector, not a middleman.** Each round shows who collects, their bank and account number. You pay them directly from your own bank app and tap *I've paid* (✓). The collector taps *It arrived* (✓✓). Gbangba never touches money.
- **Both sides, on the record.** Payments, confirmations, disputes and guarantor calls go into an append-only record. Each entry's hash covers the one before it, and every phone keeps a copy. If anyone with server access rewrites an old entry, even re-sealing the whole chain, the phones that saw the old version say so, entry by entry.
- **A payout order nobody chose.** When the list is locked, Gbangba fixes a future round of [drand](https://drand.love), the public randomness beacon run by the League of Entropy. The order comes from that beacon and the members' secret words. Anyone can recompute it and check the beacon's BLS signature.
- **Early turns need a guarantor.** The first turns go to members whose guarantor accepted from their own link. If an early collector stops paying, the collector they owe can call the guarantor, who pays on their behalf, on the record.
- **Akọ̀wé, the group's secretary.** Ask in Yorùbá, Hausa, Igbo, Pidgin or English, by voice note or text. Akọ̀wé answers from the record, reads transfer receipts and bank SMS alerts, drafts reminders in each member's own language, and reads a group's old WhatsApp chat to show the gaps a notebook hides. It never changes the record itself: it offers a button, and a person taps it.

| The round, both ticks on every payment | A re-dated receipt, caught by its own session ID |
|---|---|
| ![Round board](docs/board.png) | ![Receipt checks](docs/receipt-check.png) |

![A rewrite of an old payment, caught by the phone that saw it](docs/rewrite-caught.png)

## Try it in two minutes

1. Open **https://gbangba.vercel.app/demo**. You get your own copy of a 10-member market group in round 5 of 10, as the member who still has to pay.
2. Tap **I've paid**, then try the sample receipts. *A receipt with an edited time* fails because the time hidden inside its NIP session ID doesn't match the printed time. *Last week's receipt* fails because its session ID was already used. The genuine one passes and goes on the record with your tick.
3. Switch to **Collect as …** and confirm payments with *It arrived*, or paste a bank alert and let Akọ̀wé match it to the payer.
4. Tap **Ask Akọ̀wé** and ask *"Abeg, who never pay this week?"*, or send a voice note in Yorùbá.
5. Tap **Try to rewrite history**. The server changes an old ₦20,000 payment to ₦2,000 and re-seals the chain. Your phone shows what you saw and what it says now.
6. Open **Verify it yourself**: every check runs in your browser against the raw record.

![An old WhatsApp chat read into rounds, with the gaps it hides](docs/import.png)

Other pages: [read an old WhatsApp chat](https://gbangba.vercel.app/import) · [where the money sits, three ways](https://gbangba.vercel.app/compare) · [start your own ajo](https://gbangba.vercel.app/new).

## Numbers

| | |
|---|---|
| Money an organiser holds at any moment | **₦0** (by design: there is no organiser account) |
| Same 12-member ₦50,000 circle, treasurer model | ₦600,000 with one person on payout day, ₦7.2M through one person per cycle |
| Expected loss if one collector vanishes at a random turn | notebook ₦275,000 · Gbangba with 6 guaranteed turns ₦62,500 ([model](src/core/compare.ts)) |
| Old-chat reading, 5 chats in 5 languages, 16 planted problems | **Akọ̀wé 16/16, 0 false alarms** · English keyword search 13/16, 55 false alarms ([eval](eval/results.json)) |
| Sample receipts (genuine, edited time, wrong account, reused) | 4/4 judged as expected |
| Automated tests | 59 unit (ledger, rules, draw, BLS beacon, receipts, alerts, chat parsing, comparison) + 2 end-to-end on a phone viewport |

## Check it yourself

```bash
pnpm install
pnpm verify https://gbangba.vercel.app/c/oja-oba-demo
```

```
PASS  hash chain  (108 entries, head 8a8b·e297)
PASS  every entry obeys the circle's rules
PASS  drand beacon signature (League of Entropy, quicknet)  (round 33993395)
PASS  beacon round was fixed at lock, before it was published  (9 s ahead)
PASS  seed follows from members' words + beacon
PASS  payout order follows from the seed
paid directly member to member: ₦820,000 · held in the middle: ₦0
```

Add `--remember` and the verifier keeps this run's hashes on your machine, like a member's phone does; the next run fails if any entry it saw has changed. Example output: the head fingerprint changes every time the group moves. For a private circle, pass your personal link instead of the circle URL. The shared demo group is read-only; `/demo` gives each visitor a private copy to act in.

## How it is built

```
 phone (Next.js app)                         server (Next.js on Vercel, London)            Postgres (Supabase, London)
 ─────────────────────                       ────────────────────────────────             ───────────────────────────
 re-hashes the whole record   ◀── events ──  append(): lock circle row, replay log,  ──▶  events: append-only (trigger)
 keeps a copy, flags rewrites                check every rule, seal, insert               circles, tokens, receipt_checks
 recomputes the drand draw                   drand: fetch + verify BLS signature
                                             Akọ̀wé: tools over the replayed state ──▶ language model (read-only tools)
```

- `src/core`: everything that decides what is true, shared by the phone, the server and the tests: the hash-chained ledger, the circle's rules (`applyEvent` refuses illegal entries: only the payer marks a payment, only the collector confirms it, a session ID can't be reused, the draw must follow from the beacon), the drand draw with BLS verification, the receipt checks, the bank-alert parser, the WhatsApp export parser and reconciliation, and the comparison model.
- `src/server`: the database, the append transaction, personal-link tokens, drand, and the model calls.
- `src/app`: pages and API routes. `src/components`: the board, sheets and Akọ̀wé.
- Receipt images are read and discarded: only the extracted fields, the checks and the image's hash are kept. Chat exports are read for the page and not stored.

## Run it locally

```bash
pnpm install
cp .env.example .env.local   # fill in the values below
pnpm dev
pnpm test
```

| Variable | What |
|---|---|
| `DATABASE_URL` | Postgres connection string (tables in `db/schema.sql`) |
| `VENICE_API_KEY` | Venice API key for the language, speech and vision models |
| `SESSION_SECRET` | 32+ random bytes, hex |
| `NEXT_PUBLIC_SITE_URL` | public URL, for links in shared messages |

## Honest limits

- **Gbangba does not move or verify money.** The collector's ✓✓ is what settles a payment. Receipt checks catch common fakes (wrong account, wrong amount, a reused or re-dated receipt); a carefully forged receipt can still pass them.
- **A phone only catches a rewrite of what it already saw.** A member who never opened the board has no copy to compare. The record is also not anchored anywhere public yet.
- **A private circle's link is its key.** Anyone holding a member's personal link acts as that member.
- **Guarantors are a promise, not escrow.** Gbangba records the promise and the call; it cannot force anyone to pay. A guarantor link opened in the member's own browser is refused, but a member with a second phone could accept their own guarantee: the group sees the guarantor's name and relation on the record and should check it.
- **The demo group is fictional.** Its account numbers start with 00000 and are not real accounts.
- **The import eval uses chats we wrote** with planted problems; real chats are messier.

## Credits

Next.js, React, Tailwind CSS, postgres.js, zod, nanoid, @noble/hashes and @noble/curves (SHA-256, BLS12-381), Vitest, tsx. drand quicknet (League of Entropy) for public randomness. Supabase for Postgres, Vercel for hosting. Models through the Venice API: Gemini 3.8 Flash (Akọ̀wé, receipt and alert reading, chat import), ElevenLabs Scribe v2 (speech to text), Gemini 3.8 Flash TTS (read-aloud). NIP institution codes from the public NIBSS list.

MIT licence.
