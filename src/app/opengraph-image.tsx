import { ImageResponse } from "next/og";

export const alt = "Gbangba: the money never rests in the middle";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Google Fonts serves TTF to a plain server request; subset it to the text we draw. */
async function font(family: string, weight: number, text: string): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`)).text();
  const url = css.match(/src: url\((.+?)\) format/)?.[1];
  if (!url) throw new Error(`font ${family} unavailable`);
  return (await fetch(url)).arrayBuffer();
}

const TITLE = "The money never rests in the middle.";
const SUB = "Ajo where members pay the collector directly, both sides tick it, and every phone checks the record.";

/** Share card: ten members on a ring, money flowing along the rim to one collector, ₦0 in the middle. */
export default async function OpengraphImage() {
  const [serif, sans] = await Promise.all([font("Fraunces", 400, `Gbangba${TITLE}₦0`), font("Inter", 400, `${SUB}in the middle`)]);
  const cx = 845, cy = 315, rx = 238, ry = 228;
  const seats = Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i - 0) * ((Math.PI * 2) / 10);
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), i };
  });
  const dots: { x: number; y: number; lit: boolean }[] = [];
  seats.forEach((s, k) => {
    if (k === 0) return;
    for (let d = 0; d < 12; d++) {
      const r = 3.2 * Math.sqrt(d + 0.5), a = d * 2.39996;
      dots.push({ x: s.x + r * Math.cos(a) * 2.2, y: s.y + r * Math.sin(a) * 2.2, lit: k < 6 });
    }
  });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#0b0f0d", color: "#e9ede6", position: "relative", fontFamily: "Fraunces" }}>
        <svg width="1200" height="630" style={{ position: "absolute", left: 0, top: 0 }}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="rgba(233,237,230,0.12)" strokeWidth="1.5" />
          {seats.slice(1, 6).map((s, k) => {
            // along the rim, bowed slightly outward: never through the middle
            const a0 = Math.PI / 2 + (k + 1) * ((Math.PI * 2) / 10);
            const pts = Array.from({ length: 41 }, (_, t) => {
              const u = t / 40, a = a0 + (Math.PI / 2 - a0) * u, sc = 1 + (0.05 + 0.02 * k) * Math.sin(Math.PI * u);
              return `${(cx + rx * sc * Math.cos(a)).toFixed(1)},${(cy + ry * sc * Math.sin(a)).toFixed(1)}`;
            });
            return <polyline key={k} points={pts.join(" ")} fill="none" stroke="rgba(198,242,78,0.45)" strokeWidth="1.5" />;
          })}
          {dots.map((d, k) => (
            <circle key={k} cx={d.x} cy={d.y} r="2.4" fill={d.lit ? "#c6f24e" : "rgba(233,237,230,0.55)"} />
          ))}
          <circle cx={seats[0].x} cy={seats[0].y} r="30" fill="#0b0f0d" stroke="#c6f24e" strokeWidth="1.5" />
          {Array.from({ length: 40 }, (_, d) => {
            const r = 3.4 * Math.sqrt(d + 0.5), a = d * 2.39996;
            return <circle key={d} cx={seats[0].x + r * Math.cos(a)} cy={seats[0].y + r * Math.sin(a)} r="1.9" fill="#c6f24e" />;
          })}
        </svg>
        <div style={{ position: "absolute", left: cx - 80, top: cy - 44, width: 160, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div style={{ fontSize: 64, lineHeight: 1 }}>₦0</div>
          <div style={{ fontSize: 18, color: "#aab2a7", fontFamily: "Inter", marginTop: 6 }}>in the middle</div>
        </div>
        <div style={{ position: "absolute", left: 72, top: 92, width: 520, display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, letterSpacing: -0.5, display: "flex", alignItems: "center", gap: 12 }}>Gbangba</div>
          <div style={{ fontSize: 70, lineHeight: 1.02, letterSpacing: -2.5, marginTop: 40 }}>{TITLE}</div>
          <div style={{ fontSize: 24, lineHeight: 1.45, color: "#b9c0b6", marginTop: 30, fontFamily: "Inter" }}>{SUB}</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Fraunces", data: serif, weight: 400, style: "normal" },
        { name: "Inter", data: sans, weight: 400, style: "normal" },
      ],
    },
  );
}
