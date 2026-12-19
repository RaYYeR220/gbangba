"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

export interface HeroPayment {
  payerId: string;
  st: "arrived" | "paid" | "disputed" | "due";
  paid?: string;
  arr?: string;
  via?: string;
}

export interface HeroData {
  members: Record<string, { short: string; name: string; bank: string; tail: string }>;
  /** payout order, turn 1 first */
  order: string[];
  recipientId: string;
  round: number;
  rounds: number;
  contribution: number;
  pot: number;
  due: string;
  /** this round's payments, in the order they happened (unpaid last) */
  payments: HeroPayment[];
  fingerprint: string;
  drandRound: number;
}

const NGN = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

// palette
const GROUND = "11,15,13";
const INK = "233,237,230";
const ACC = "198,242,78";
const RED = "255,122,102";

/**
 * The landing hero: this round's money as dots of ₦1,000 streaming around the
 * group's ring straight to the collector. Nothing ever passes through the
 * middle. Driven by the demo group's live record.
 */
export function HeroField({ data }: { data: HeroData }) {
  const heroRef = useRef<HTMLElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ovRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current!, copy = copyRef.current!, cv = canvasRef.current!, ov = ovRef.current!, pop = popRef.current!;
    const ctx = cv.getContext("2d")!;
    // every string that reaches innerHTML is escaped first
    const esc = (s = "") => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
    const M = Object.fromEntries(
      Object.entries(data.members).map(([k, m]) => [k, { short: esc(m.short), name: esc(m.name), bank: esc(m.bank), tail: esc(m.tail) }]),
    );
    const ORDER = data.order;
    const R5 = data.payments.map((p) => ({ ...p, paid: esc(p.paid), arr: esc(p.arr), via: p.via ? esc(p.via) : undefined }));
    const DUE = esc(data.due);
    const RID = data.recipientId;
    const KI = ORDER.indexOf(RID);
    const rec = M[RID];
    const SHARE = data.contribution;
    const POT = data.pot;
    const PER = 20;
    const DOT = SHARE / PER;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
    const ease = (x: number) => {
      x = clamp(x);
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    };
    const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);
    const GA = Math.PI * (3 - Math.sqrt(5));
    const potSeats = Math.round(POT / DOT);

    let W = 0, H = 0, cx = 0, cy = 0, rx = 0, ry = 0, unit = 1, small = false;
    let ANG: number[] = [], POS: [number, number][] = [];
    let copyBox = { x: 0, y: 0, w: 0, h: 0 };
    let sel = -1;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dots: { i: number; d: number; n: number; jit: number; ph: number }[] = [];
    R5.forEach((_, i) => {
      for (let d = 0; d < PER; d++) dots.push({ i, d, n: i * PER + d, jit: rnd() * 2 - 1, ph: rnd() * 6.28 });
    });

    // overlay labels
    ov.innerHTML = "";
    const mk = (cls: string, html = "") => {
      const d = document.createElement("div");
      d.className = cls;
      d.innerHTML = html;
      ov.appendChild(d);
      return d;
    };
    const els = {
      cl: R5.map((p) => mk("hf-cl", `<span>${M[p.payerId].short}</span><span class="t"></span>`)),
      pot: mk(
        "hf-pot",
        `<div class="who">${rec.name} <span class="bank">· ${rec.bank} ••${rec.tail} · collects round ${data.round}</span></div><div class="amt"><span class="n">₦0</span><small>of ${NGN.format(POT)} arrived</small></div>`,
      ),
      ev: mk("hf-ev"),
      zero: mk("hf-zero", "<b>₦0</b><span>held in the middle</span>"),
    };

    const SE = 2.6;
    const sp = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / SE);
    const ring = (a: number, s = 1): [number, number] => [cx + rx * s * sp(Math.cos(a)), cy + ry * s * sp(Math.sin(a))];
    const seatC = (d: number) => {
      const r = 3.25 * unit * Math.sqrt(d + 0.5), a = d * GA;
      return [r * Math.cos(a), r * Math.sin(a)];
    };
    const seatP = (n: number) => {
      const r = 3.7 * unit * Math.sqrt(n + 0.5), a = n * GA;
      return [r * Math.cos(a), r * Math.sin(a)];
    };
    const potR = () => 3.7 * unit * Math.sqrt(potSeats) + 9 * unit;
    let LANES: { a0: number; a1: number; bow: number }[] = [];
    function lane(i: number) {
      const j = ORDER.indexOf(R5[i].payerId);
      let a0 = ANG[j];
      let target = Math.PI / 2;
      if (a0 < Math.PI / 2) a0 += Math.PI * 2;
      if (a0 > Math.PI * 1.5) target = Math.PI / 2 + Math.PI * 2;
      const span = Math.abs(target - a0);
      return { a0, a1: target, bow: 0.028 + 0.05 * (span / Math.PI) };
    }
    function onLane(i: number, u: number): [number, number, number] {
      const L = LANES[i], a = L.a0 + (L.a1 - L.a0) * u, s = 1 + L.bow * Math.sin(Math.PI * u);
      const [x, y] = ring(a, s);
      return [x, y, a];
    }

    function build() {
      const r = hero.getBoundingClientRect();
      W = r.width;
      small = W < 760;
      const vh = window.innerHeight;
      const cb = copy.getBoundingClientRect();
      let x0 = 1e9, x1 = -1e9;
      copy.querySelectorAll("h1,.hf-sub,.hf-ctas a,.hf-proof").forEach((el) => {
        const rg = document.createRange();
        rg.selectNodeContents(el);
        const b = rg.getBoundingClientRect();
        x0 = Math.min(x0, b.left);
        x1 = Math.max(x1, b.right);
      });
      copyBox = { x: x0 - r.left, y: cb.top - r.top, w: x1 - x0, h: cb.height };
      if (!small) {
        H = vh;
        unit = clamp(H / 900, 0.85, 1.2);
        const navH = 72, topY = navH + 50, potY = H - 28 - 54 - 12 - potR();
        ry = (potY - topY) / 2;
        cy = topY + ry;
        cx = W / 2;
        rx = Math.min(W / 2 - 120, ry * 2.3);
      } else {
        cx = W / 2;
        rx = W / 2 - 44;
        ry = 118;
        cy = copyBox.y + copyBox.h + 40 + ry;
        H = Math.max(vh, cy + ry + 150);
        unit = 0.72;
      }
      hero.style.height = H + "px";
      ANG = ORDER.map((_, j) => Math.PI / 2 + (j - KI) * ((Math.PI * 2) / ORDER.length));
      POS = ANG.map((a) => ring(a));
      LANES = R5.map((_, i) => lane(i));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      R5.forEach((p, i) => {
        const j = ORDER.indexOf(p.payerId), [x, y] = POS[j], e = els.cl[i];
        const top = Math.abs(Math.sin(ANG[j]) + 1) < 0.05;
        if (top) {
          e.style.left = x + 22 * unit + "px";
          e.style.top = y - 9 + "px";
          e.style.transform = "translate(0,0)";
        } else {
          const dx = cx - x, dy = cy - y, d = Math.hypot(dx, dy) || 1;
          e.style.left = x + (dx / d) * 24 * unit + "px";
          e.style.top = y + (dy / d) * 20 * unit + "px";
          e.style.transform = `translate(${dx < 0 ? -100 : 0}%,-50%)`;
        }
        e.style.fontSize = small ? "11px" : "";
      });
      const [kx, ky] = POS[KI];
      els.pot.style.left = kx + "px";
      els.pot.style.top = ky + potR() + 12 + "px";
      els.ev.style.left = kx + "px";
      els.ev.style.top = ky - potR() - 30 + "px";
      els.zero.style.left = cx + "px";
      els.zero.style.top = cy + "px";
      if (small) {
        els.pot.style.transform = "translate(-50%,0) scale(.86)";
        els.pot.style.transformOrigin = "50% 0";
      } else els.pot.style.transform = "";
    }

    const STAG = 0.036, TR = 2.3, GAP = 1.0, START = 0.4, OFFSET = 3.4;
    const CYC = Math.max(22, START + R5.length * GAP + 8);
    const dep = (i: number) => START + i * GAP;
    const landT = (i: number) => dep(i) + (PER - 1) * STAG + TR;
    const confT = (i: number) => landT(i) + 0.35;
    const stallT = (i: number) => dep(i) + (PER - 1) * STAG + 1.1;
    function cycleT(T: number) {
      if (reduce) return { c: 1e6, fade: 1, back: 0 };
      const t = T + OFFSET, c = t % CYC;
      const fade = c > CYC - 1.6 ? clamp((CYC - c) / 1.2) : 1;
      return { c: c > CYC - 1.6 ? 1e6 : c, fade, back: c > CYC - 1.6 ? 1 - fade : 0 };
    }

    let lastAmt = -1, lastEv = "", lastTicks = "";
    function draw(T: number) {
      ctx.clearRect(0, 0, W, H);
      const { c, fade, back } = cycleT(T);
      const ent = reduce ? 1 : easeOut(T / 1.1);

      ctx.strokeStyle = `rgba(${INK},${0.075 * ent})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k <= 240; k++) {
        const [x, y] = ring((k / 240) * Math.PI * 2);
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();

      R5.forEach((p, i) => {
        if (p.st === "due") return;
        const prog = clamp((c - dep(i)) / (TR + (PER - 1) * STAG));
        if (prog <= 0) return;
        const uMax = Math.min(prog, p.st === "disputed" ? 0.09 : 1);
        const confirmed = p.st === "arrived" && c >= confT(i);
        const dimSel = sel >= 0 && sel !== i ? 0.3 : 1;
        ctx.lineWidth = 1;
        if (p.st === "arrived") ctx.strokeStyle = confirmed ? `rgba(${ACC},${0.26 * fade * dimSel})` : `rgba(${INK},${0.13 * fade * dimSel})`;
        else if (p.st === "paid") {
          ctx.strokeStyle = `rgba(${INK},${0.2 * fade * dimSel})`;
          ctx.setLineDash([2, 5]);
        } else {
          ctx.strokeStyle = `rgba(${RED},${0.35 * fade * dimSel})`;
          ctx.setLineDash([2, 5]);
        }
        ctx.beginPath();
        for (let k = 0; k <= 64; k++) {
          const [x, y] = onLane(i, (k / 64) * uMax);
          if (k) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      });

      const [kx, ky] = POS[KI];
      ctx.fillStyle = `rgb(${GROUND})`;
      ctx.beginPath();
      ctx.arc(kx, ky, potR(), 0, 7);
      ctx.fill();
      for (let n = 0; n < potSeats; n++) {
        const [ox, oy] = seatP(n);
        ctx.fillStyle = `rgba(${INK},${0.09 * ent})`;
        ctx.beginPath();
        ctx.arc(kx + ox, ky + oy, 1.25 * unit, 0, 7);
        ctx.fill();
      }
      const arrivedN = R5.reduce((n, p, i) => n + (p.st === "arrived" && cycleT(T).c >= confT(i) ? 1 : 0), 0);
      if (arrivedN) {
        const gr = 3.7 * unit * Math.sqrt(arrivedN * PER) + 14 * unit;
        const g = ctx.createRadialGradient(kx, ky, 0, kx, ky, gr);
        g.addColorStop(0, `rgba(${ACC},${0.14 * fade})`);
        g.addColorStop(1, `rgba(${ACC},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(kx, ky, gr, 0, 7);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(${ACC},${0.3 * ent})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(kx, ky, potR(), 0, 7);
      ctx.stroke();

      // members who haven't paid: a quiet dashed ring round their cluster
      R5.forEach((p) => {
        if (p.st !== "due") return;
        const j = ORDER.indexOf(p.payerId);
        ctx.strokeStyle = `rgba(${INK},${0.18 * ent})`;
        ctx.setLineDash([1.5, 3.5]);
        ctx.beginPath();
        ctx.arc(POS[j][0], POS[j][1], 3.25 * unit * Math.sqrt(PER) + 7 * unit, 0, 7);
        ctx.stroke();
        ctx.setLineDash([]);
      });

      let amt = 0;
      const tick: Record<number, string> = {};
      for (const o of dots) {
        const p = R5[o.i], j = ORDER.indexOf(p.payerId);
        const [sx, sy] = POS[j], [csx, csy] = seatC(o.d);
        const start = dep(o.i) + o.d * STAG;
        let u = p.st === "due" ? 0 : clamp((c - start) / TR);
        const dimSel = sel >= 0 && sel !== o.i ? 0.28 : 1;
        let x: number, y: number, r = 1.55 * unit, col: string, a = 1;
        const entD = reduce ? 1 : easeOut((T - 0.15 - j * 0.05) / 0.8);
        if (p.st === "disputed") u = c < start ? 0 : 0.09 * easeOut((c - start) / 1.1);
        if (u <= 0) {
          x = sx + csx;
          y = sy + csy;
          col = INK;
          a = (p.st === "due" ? 0.34 : 0.62) * entD;
          r = 1.7 * unit;
        } else {
          const e = p.st === "disputed" ? u : ease(u);
          const [lx, ly, ang] = onLane(o.i, e);
          const [ex, ey] = p.st === "disputed" ? [csx, csy] : seatP(o.n);
          const blend = p.st === "disputed" ? 0 : e;
          const nrm = Math.sin(Math.PI * e) * o.jit * 5 * unit;
          x = lx + (csx * (1 - blend) + ex * blend) + Math.cos(ang) * nrm;
          y = ly + (csy * (1 - blend) + ey * blend) + Math.sin(ang) * nrm;
          if (p.st === "disputed") {
            const sc = clamp((c - stallT(o.i)) / 0.5);
            x += Math.sin(T * 3 + o.ph) * 0.8 * sc;
            y += Math.cos(T * 2.6 + o.ph) * 0.8 * sc;
            col = sc > 0 ? RED : INK;
            a = 0.92;
          } else if (u < 1) {
            col = INK;
            a = 0.95;
            r = 2 * unit;
          } else if (p.st === "arrived" && c >= confT(o.i)) {
            col = ACC;
            a = 1;
            r = 1.95 * unit;
          } else if (p.st === "paid") {
            col = INK;
            a = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(T * 2.2 + o.n * 0.07));
            r = 1.75 * unit;
          } else {
            col = INK;
            a = 0.9;
            r = 1.8 * unit;
          }
        }
        if (back > 0 && u > 0) a *= fade;
        if (back > 0 && p.st !== "due") {
          ctx.fillStyle = `rgba(${INK},${0.5 * back})`;
          ctx.beginPath();
          ctx.arc(sx + csx, sy + csy, 1.55 * unit, 0, 7);
          ctx.fill();
        }
        if (u > 0 && u < 1 && p.st !== "disputed" && !back) {
          const e2 = ease(Math.max(0, u - 0.03));
          const [tx, ty] = onLane(o.i, e2);
          const [ex2, ey2] = seatP(o.n);
          const bx = tx + (csx * (1 - e2) + ex2 * e2), by = ty + (csy * (1 - e2) + ey2 * e2);
          ctx.strokeStyle = `rgba(${INK},${0.22 * dimSel})`;
          ctx.lineWidth = 1.2 * unit;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        ctx.fillStyle = `rgba(${col},${a * dimSel})`;
        if (p.st === "disputed" && col !== INK) {
          ctx.strokeStyle = `rgba(${col},${a * dimSel})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, r + 0.2, 0, 7);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, 7);
          ctx.fill();
        }
      }
      R5.forEach((p, i) => {
        let t = "";
        if (p.st !== "due" && c >= dep(i)) t = "✓";
        if (p.st === "arrived" && c >= confT(i)) {
          t = "✓✓";
          amt += SHARE;
        }
        if (p.st === "disputed" && c >= stallT(i) + 0.3) t = "✓?";
        tick[i] = t;
      });
      if (fade < 1) amt = 0;

      if (!small) {
        const gx = copyBox.x + copyBox.w / 2, gy = copyBox.y + copyBox.h / 2;
        const RX = copyBox.w / 2 + 70, RY = copyBox.h / 2 + 46;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.scale(1, RY / RX);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, RX);
        g.addColorStop(0, `rgba(${GROUND},.97)`);
        g.addColorStop(0.8, `rgba(${GROUND},.9)`);
        g.addColorStop(1, `rgba(${GROUND},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, RX, 0, 7);
        ctx.fill();
        ctx.restore();
      }

      const tk = JSON.stringify(tick);
      if (tk !== lastTicks) {
        lastTicks = tk;
        R5.forEach((_, i) => {
          const t = tick[i];
          els.cl[i].querySelector(".t")!.innerHTML = t === "✓✓" ? '✓<span class="a">✓</span>' : t === "✓?" ? '✓<span class="q">?</span>' : t;
        });
      }
      els.cl.forEach((e, i) => {
        e.classList.toggle("dim", sel >= 0 && sel !== i);
        e.classList.toggle("on", sel === i);
      });
      if (amt !== lastAmt) {
        const n = els.pot.querySelector(".n")!;
        n.textContent = NGN.format(amt);
        if (lastAmt >= 0 && !reduce) {
          n.classList.remove("up");
          void (n as HTMLElement).offsetWidth;
          n.classList.add("up");
        }
        lastAmt = amt;
      }
      const ev = fade < 1 ? "next round starts the same way" : eventText(c);
      if (ev !== lastEv) {
        els.ev.innerHTML = ev;
        lastEv = ev;
      }
    }

    function eventText(c: number) {
      let last: string | null = null, lt = -1;
      R5.forEach((p, i) => {
        const who = M[p.payerId].short;
        const evs: [number, string][] = [];
        if (p.st === "due") evs.push([dep(i), `${who} · not paid yet · due ${DUE}`]);
        else evs.push([dep(i), `${p.paid} · ${who} ✓ paid`]);
        if (p.st === "arrived") evs.push([confT(i), `${p.arr} · ${who} ✓<span class="a">✓</span> arrived`]);
        if (p.st === "paid") evs.push([landT(i), `${p.paid} · ${who} ✓ paid · waiting for ${rec.short}`]);
        if (p.st === "disputed") evs.push([stallT(i) + 0.3, `${p.paid} · ${who} ✓ paid · <span class="q">${rec.short}: nothing came in yet</span>`]);
        evs.forEach(([t, txt]) => {
          if (t <= c && t > lt) {
            lt = t;
            last = txt;
          }
        });
      });
      return last ?? `Round ${data.round} · due ${DUE}`;
    }

    function popHtml(i: number) {
      const p = R5[i], m = M[p.payerId];
      const rows: string[] = [];
      rows.push(`<div class="row"><span>${PER} × <span class="m">${NGN.format(DOT)}</span></span><span class="m">${NGN.format(SHARE)}</span></div>`);
      if (p.st === "due") rows.push(`<div class="row"><span>not paid yet</span><span>due ${DUE}</span></div>`);
      else rows.push(`<div class="row"><span>✓ paid</span><span class="m">${p.paid}</span></div>`);
      if (p.st === "arrived") rows.push(`<div class="row"><span>✓<span class="a">✓</span> arrived</span><span class="m">${p.arr}</span></div>`);
      if (p.st === "paid") rows.push(`<div class="row"><span>✓✓ waiting</span><span>${rec.short} hasn't confirmed</span></div>`);
      if (p.st === "disputed") rows.push(`<div class="row"><span class="q">queried</span><span>${rec.short}: nothing came in yet</span></div>`);
      const note = p.via ? `<div class="row"><span>how</span><span>${p.via}</span></div>` : "";
      return `<button class="x" aria-label="Close">×</button><b>${m.name}</b>${m.bank} → ${rec.bank} ••${rec.tail}${rows.join("")}${note}`;
    }
    function hitCluster(mx: number, my: number) {
      let best = -1, bd = 1e9;
      R5.forEach((p, i) => {
        const [x, y] = POS[ORDER.indexOf(p.payerId)];
        const d = Math.hypot(mx - x, my - (y + 10 * unit));
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      return bd < 38 * unit ? best : -1;
    }
    function openPop(i: number) {
      sel = i;
      pop.innerHTML = popHtml(i);
      const [x, y] = POS[ORDER.indexOf(R5[i].payerId)];
      let px = x - 131, py = y + 52 * unit;
      if (py + 190 > H) py = y - 210;
      px = clamp(px, 14, W - 276);
      pop.style.left = px + "px";
      pop.style.top = py + "px";
      pop.classList.add("on");
      (pop.querySelector(".x") as HTMLButtonElement).onclick = (e) => {
        e.stopPropagation();
        closePop();
      };
      if (reduce) draw(1e6);
    }
    function closePop() {
      sel = -1;
      pop.classList.remove("on");
      if (reduce) draw(1e6);
    }
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("a,button,.hf-pop")) return;
      const r = hero.getBoundingClientRect();
      const i = hitCluster(e.clientX - r.left, e.clientY - r.top);
      if (i >= 0) openPop(i);
      else closePop();
    };
    const onMove = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("a,button,.hf-pop")) return;
      const r = hero.getBoundingClientRect();
      hero.style.cursor = hitCluster(e.clientX - r.left, e.clientY - r.top) >= 0 ? "pointer" : "";
    };
    hero.addEventListener("click", onClick);
    hero.addEventListener("pointermove", onMove);

    let t0: number | null = null, raf = 0, visible = true, hidden = false, pausedAt: number | null = null, ready = false, alive = true;
    const frame = (now: number) => {
      if (t0 === null) t0 = now;
      draw((now - t0) / 1000);
      raf = visible && !hidden && alive ? requestAnimationFrame(frame) : 0;
    };
    const start = () => {
      if (ready && !raf && !reduce && alive) raf = requestAnimationFrame(frame);
    };
    const resume = () => {
      if (pausedAt != null && t0 != null) t0 += performance.now() - pausedAt;
      pausedAt = null;
      start();
    };
    const io = new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible) resume();
      else pausedAt = performance.now();
    });
    io.observe(hero);
    const onVis = () => {
      hidden = document.hidden;
      if (hidden) pausedAt = performance.now();
      else resume();
    };
    document.addEventListener("visibilitychange", onVis);
    let rt: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        build();
        if (reduce) draw(1e6);
      }, 80);
    };
    addEventListener("resize", onResize);
    (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!alive) return;
      ready = true;
      build();
      if (reduce) draw(1e6);
      else start();
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      removeEventListener("resize", onResize);
      hero.removeEventListener("click", onClick);
      hero.removeEventListener("pointermove", onMove);
    };
  }, [data]);

  return (
    <section ref={heroRef} className="hf-hero" id="hero">
      <div className="hf-pool" aria-hidden />
      <canvas
        ref={canvasRef}
        className="hf-field"
        aria-label={`Demo group, round ${data.round}: each member's ${NGN.format(data.contribution)} shown as dots of ₦1,000, streaming around the edge straight to ${data.members[data.recipientId].name}. Nothing passes through the middle.`}
      />
      <div ref={ovRef} className="hf-ov" aria-hidden />
      <div ref={copyRef} className="hf-copy">
        <h1 className="hf-rv">The money never rests in the middle.</h1>
        <p className="hf-sub hf-rv d1">
          Ajo where every member pays this round&apos;s collector straight into their own account. Both sides tick it. Every phone checks the record.
        </p>
        <div className="hf-ctas hf-rv d2">
          <a className="hf-btn p" href="/demo">
            Try the demo group
          </a>
          <Link className="hf-btn s" href="/new">
            Start your ajo
          </Link>
        </div>
        <p className="hf-proof hf-rv d3">
          Live demo group<span className="sep">·</span>₦0 held by any organiser<span className="sep">·</span>record <span className="m">{data.fingerprint}</span>
          <span className="sep">·</span>order drawn from drand round <span className="m">#{data.drandRound}</span>
        </p>
      </div>
      <div ref={popRef} className="hf-pop" role="dialog" aria-live="polite" />
    </section>
  );
}
