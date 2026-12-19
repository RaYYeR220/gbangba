import Link from "next/link";
import "./landing.css";
import { HeroField } from "@/components/landing/HeroField";
import { landingData } from "@/server/landing";
import { compareModels } from "@/core/compare";
import { naira } from "@/core/format";

export const dynamic = "force-dynamic";

function Brand() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        return <circle key={i} cx={11 + 8.2 * Math.cos(a)} cy={11 + 8.2 * Math.sin(a)} r={i === 0 ? 2.1 : 1.45} fill={i === 0 ? "#c6f24e" : "#e9ede6"} />;
      })}
    </svg>
  );
}

const tickFor = (st: string) =>
  st === "arrived" ? (
    <span className="tk">
      ✓<span className="lp-acc">✓</span>
    </span>
  ) : st === "paid" ? (
    <span className="tk lp-amber">✓</span>
  ) : st === "disputed" ? (
    <span className="tk lp-red">✓?</span>
  ) : (
    <span className="tk" style={{ opacity: 0.35 }}>
      ○
    </span>
  );

const stWord = (st: string, collector: string) =>
  st === "arrived" ? "arrived" : st === "paid" ? `paid · waiting for ${collector}` : st === "disputed" ? `${collector}: not arrived yet` : "not paid yet";

export default async function Home() {
  const d = await landingData();
  const rec = d.members[d.recipientId];
  const [treasurer, notebook, gbangba] = compareModels({ members: 12, contribution: 50_000, guaranteedSlots: 6 });

  return (
    <main className="lp">
      <div className="grain" aria-hidden />
      <header className="lp-nav">
        <Link className="lp-brand" href="/" aria-label="Gbangba">
          <Brand />
          Gbangba
        </Link>
        <nav className="lp-links">
          <a href="#how">How it works</a>
          <a href="#akowe">Akọ̀wé</a>
          <a href="#record">The record</a>
          <Link href="/compare">Where the money sits</Link>
        </nav>
        <a className="lp-navcta" href="/demo">
          Open the demo
        </a>
      </header>

      <HeroField data={d} />

      <section className="lp-band" id="how">
        <div className="lp-wrap lp-verbs">
          <div>
            <div className="lp-eyebrow">
              <i />
              Pay
            </div>
            <h3>Pay the collector.</h3>
            <p>
              Your {naira(d.contribution)} goes from your own bank app straight into this round&apos;s collector&apos;s account. The organiser never touches it: <span className="mono">₦0</span> in the middle.
            </p>
          </div>
          <div>
            <div className="lp-eyebrow">
              <i />
              Tick
            </div>
            <h3>Tick it twice.</h3>
            <p>You tick ✓ paid; the collector ticks ✓✓ arrived. A receipt or a bank alert can back it up, and a dispute sits on the record with both sides&apos; evidence.</p>
          </div>
          <div>
            <div className="lp-eyebrow">
              <i />
              Check
            </div>
            <h3>Every phone checks.</h3>
            <p>
              Each entry is chained to the one before, and every member&apos;s phone keeps a copy. Rewrite an old payment and the phones that saw it say exactly what changed. Record <span className="mono">{d.fingerprint}</span>.
            </p>
          </div>
        </div>
      </section>

      <section className="lp-band">
        <div className="lp-wrap lp-split">
          <div>
            <div className="lp-eyebrow">
              <i />
              Round {d.round} of {d.rounds}, live
            </div>
            <h2 className="lp-h2">This is the whole app: one round, nine payments, two ticks each.</h2>
            <p className="lp-p">
              Everybody in the demo group pays {rec.name} {naira(d.contribution)} this week, straight into {rec.bank} ••{rec.tail}. {d.paidCount} have paid, {d.arrived} have arrived. {naira(d.paidDirect)} has moved member to member since round 1, and none of it ever sat with the organiser.
            </p>
            <div className="lp-cta">
              <a className="hf-btn p" href="/demo">
                Open your own copy
              </a>
              <span className="lp-p" style={{ alignSelf: "center", fontSize: 14 }}>
                No sign-in. Pay, collect, ask Akọ̀wé, try to cheat.
              </span>
            </div>
          </div>
          <div className="lp-card">
            <div className="lp-row" style={{ gridTemplateColumns: "1fr auto", borderTop: 0, color: "var(--l-ink2)", fontSize: 13 }}>
              <span>
                Pay <b style={{ color: "var(--l-ink)", fontWeight: 500 }}>{rec.name}</b> · {rec.bank} ••{rec.tail}
              </span>
              <span className="mono">{naira(d.contribution)} each</span>
            </div>
            {d.payments.map((p) => (
              <div className="lp-row" key={p.payerId}>
                <span className="who">{d.members[p.payerId].name}</span>
                <span className="st">
                  {stWord(p.st, rec.short)}
                  {p.paid ? ` · ${p.paid}` : ""}
                </span>
                {tickFor(p.st)}
              </div>
            ))}
            <div className="lp-row" style={{ gridTemplateColumns: "1fr auto", color: "var(--l-ink2)", fontSize: 13 }}>
              <span>
                Held in the middle <b className="lp-acc" style={{ fontWeight: 500 }}>₦0</b>
              </span>
              <span>
                record <span className="mono" style={{ color: "var(--l-ink)" }}>{d.fingerprint}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-band">
        <div className="lp-wrap">
          <div className="lp-eyebrow">
            <i />
            Arena Market, Lagos · 29 November 2026
          </div>
          <h2 className="lp-h2" style={{ maxWidth: "20ch" }}>
            A secretary left for the Netherlands with ₦63 million.
          </h2>
          <p className="lp-p">
            He kept a ₦1M-a-week traders&apos; group in one account, apologised in the WhatsApp group and deleted his account (
            <a className="lp-link" href="https://vanedonline.com/2026/11/29/arena-market-trader-allegedly-flees-to-netherlands-with-%e2%82%a663-million-contribution-money/" target="_blank" rel="noreferrer">
              report
            </a>
            ). In Gbangba there is no account in the middle to leave with. The other way ajo breaks, an early collector who stops paying, is what guarantors are for: the first turns go only to members whose guarantor accepted.
          </p>
          <div className="lp-stats" style={{ marginTop: 40 }}>
            <div className="lp-stat">
              <b>{naira(treasurer.peakCustody)}</b>
              <span>with one treasurer on payout day, in a 12-member ₦50,000 group. {naira(treasurer.throughMiddlePerCycle)} passes through them each cycle.</span>
            </div>
            <div className="lp-stat">
              <b className="lp-acc">₦0</b>
              <span>with anyone in the middle in Gbangba. Members pay the collector directly, every round.</span>
            </div>
            <div className="lp-stat">
              <b>
                {naira(gbangba.expectedLoss)}
              </b>
              <span>
                expected loss if one collector vanishes at a random turn, against {naira(notebook.expectedLoss)} with a notebook. <Link className="lp-link" href="/compare">See the arithmetic</Link>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-band" id="akowe">
        <div className="lp-wrap lp-split">
          <div>
            <div className="lp-eyebrow">
              <i />
              Akọ̀wé, the group&apos;s secretary
            </div>
            <h2 className="lp-h2">Ask in Yorùbá, Hausa, Igbo, Pidgin or English. By voice note.</h2>
            <p className="lp-p">
              Akọ̀wé answers from the record, reads transfer receipts and bank alerts, drafts reminders in each member&apos;s own language, and reads your group&apos;s old WhatsApp chat to show the gaps a notebook hides. It never ticks anything itself: it offers a button, and a person taps it.
            </p>
            <div className="lp-stats" style={{ marginTop: 32, gridTemplateColumns: "1fr 1fr" }}>
              <div className="lp-stat">
                <b className="lp-acc">16/16</b>
                <span>planted problems found in five old chats in five languages, with 0 false alarms.</span>
              </div>
              <div className="lp-stat">
                <b>13/16</b>
                <span>for an English keyword search given the same chats and the true order, with 55 false alarms.</span>
              </div>
            </div>
            <div className="lp-cta">
              <Link className="hf-btn s" href="/import">
                Read an old chat
              </Link>
            </div>
          </div>
          <div className="lp-card lp-chat">
            <div className="lp-q">
              <small>voice note · Yorùbá · transcript</small>Ẹ káàárọ̀, mo ti san ẹgbẹ̀rún márùn-ún náírà fún màmá Bísí lónìí. Ìgbà wo ni yóò kàn mí láti gba owó àjọ?
            </div>
            <div className="lp-a">
              <small>Akọ̀wé</small>Ẹ káàárọ̀. Ìpele karùn-ún yìí gan-an ni tiyín láti gba owó àjọ, tí yóò parí ní Ọjọ́ Ìṣẹ́gun 22 Dec. Ẹ kò ní owó kankan láti san ní ìpele yìí. Bákan náà, ₦20,000 ni owó àjọ wa lálàkọ́kọ́, kò sì sí Màmá Bísí nínú ẹgbẹ́ wa.
            </div>
            <div className="lp-q">
              <small>Hausa</small>Yaushe ne lokacina na karɓar kuɗi?
            </div>
            <div className="lp-a">
              <small>Akọ̀wé</small>Lokacinki na karɓar kuɗi shine zagaye na 6, ranar Talata 29 ga Disamba, da ƙarfe 23:59. A yanzu muna zagaye na 5 ne.
            </div>
            <p style={{ fontSize: 12, color: "var(--l-ink3)" }}>From test conversations with the demo group on 19 December. The Yorùbá answer also corrects the question: the contribution is ₦20,000, and there is no Mama Bisi in the group.</p>
          </div>
        </div>
      </section>

      <section className="lp-band" id="record">
        <div className="lp-wrap lp-split">
          <div>
            <div className="lp-eyebrow">
              <i />
              The record
            </div>
            <h2 className="lp-h2">Nobody chose the order. Nobody can quietly change the past.</h2>
            <p className="lp-p">
              When the list is locked, Gbangba fixes a drand round a few seconds in the future: a public random number signed by the League of Entropy. The payout order comes from that number and every member&apos;s secret word, so anyone can recompute it. Every payment, confirmation and dispute is chained to the entry before it, and every phone keeps a copy and checks it on every visit.
            </p>
            <div className="lp-cta">
              <Link className="hf-btn s" href="/c/oja-oba-demo/verify">
                Verify the demo group in your browser
              </Link>
            </div>
          </div>
          <div className="lp-card mono" style={{ fontSize: 13, lineHeight: 1.75, color: "var(--l-ink2)" }}>
            <div style={{ color: "var(--l-ink3)" }}>$ pnpm verify https://gbangba.vercel.app/c/oja-oba-demo</div>
            <div>
              <span className="lp-acc">PASS</span> hash chain ({d.entries} entries, head {d.fingerprint})
            </div>
            <div>
              <span className="lp-acc">PASS</span> every entry obeys the circle&apos;s rules
            </div>
            <div>
              <span className="lp-acc">PASS</span> drand beacon signature (round {d.drandRound})
            </div>
            <div>
              <span className="lp-acc">PASS</span> beacon round fixed at lock time
            </div>
            <div>
              <span className="lp-acc">PASS</span> seed follows from words + beacon
            </div>
            <div>
              <span className="lp-acc">PASS</span> payout order follows from the seed
            </div>
            <div style={{ marginTop: 8 }}>held in the middle: ₦0</div>
          </div>
        </div>
      </section>

      <section className="lp-band">
        <div className="lp-wrap" style={{ textAlign: "center" }}>
          <h2 className="lp-h2" style={{ margin: "0 auto 18px" }}>
            Run your next cycle in the open.
          </h2>
          <p className="lp-p" style={{ margin: "0 auto" }}>
            Start a group, share the invite in your WhatsApp, and lock the list when everyone has joined. Or bring the chat you already have.
          </p>
          <div className="lp-cta" style={{ justifyContent: "center" }}>
            <a className="hf-btn p" href="/demo">
              Try the demo group
            </a>
            <Link className="hf-btn s" href="/new">
              Start your ajo
            </Link>
            <Link className="hf-btn s" href="/import">
              Bring your old chat
            </Link>
          </div>
        </div>
      </section>

      <footer className="lp-foot">
        <span>Gbangba · Yorùbá for &ldquo;in the open&rdquo;</span>
        <span>
          <a href="https://github.com/RaYYeR220/gbangba" target="_blank" rel="noreferrer">
            Source and honest limits
          </a>{" "}
          · Demo group data is fictional
        </span>
      </footer>
    </main>
  );
}
