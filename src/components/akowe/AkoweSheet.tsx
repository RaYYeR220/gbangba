"use client";

import { useEffect, useRef, useState } from "react";
import { Btn, Sheet, cx } from "@/components/board/parts";
import { post } from "@/lib/useCircle";

interface Proposal {
  kind: "mark_paid" | "confirm_arrived" | "remind" | "call_guarantor";
  round: number;
  memberId: string;
  memberName: string;
  label: string;
  message?: string;
}

interface Msg {
  role: "user" | "assistant";
  text: string;
  voice?: boolean;
  proposals?: Proposal[];
  done?: Record<number, string>;
}

const LANG_CHIPS = [
  { code: "", label: "Auto" },
  { code: "yo", label: "Yorùbá" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
  { code: "pcm", label: "Naijá" },
  { code: "en", label: "English" },
];

const STARTERS = [
  "Abeg, who never pay this week?",
  "Ta ló kù tí kò tíì san owó àjọ ọ̀sẹ̀ yìí?",
  "Yaushe ne lokacina na karɓa?",
  "Remind whoever is late, in their own language.",
];

export function AkoweSheet({
  open,
  onClose,
  circleId,
  onRecordChange,
  onPay,
}: {
  open: boolean;
  onClose: () => void;
  circleId: string;
  onRecordChange: () => void;
  onPay: (round: number) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [lang, setLang] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const chunks = useRef<Blob[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs, busy]);

  const history = () => msgs.map((m) => ({ role: m.role, text: m.text }));

  async function ask(body: FormData | { text: string }) {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ transcript?: string; reply: string; proposals: Proposal[] }>(`/api/circles/${circleId}/akowe`, body);
      setMsgs((m) => {
        const next = [...m];
        if (r.transcript) next.push({ role: "user", text: r.transcript, voice: true });
        next.push({ role: "assistant", text: r.reply, proposals: r.proposals });
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Akọ̀wé could not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function send(t = text) {
    const q = t.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { role: "user", text: q }]);
    await ask({ text: q, history: history() } as never);
  }

  async function toggleMic() {
    if (rec) {
      rec.stop();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRec(null);
        const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
        const fd = new FormData();
        fd.set("audio", blob, "note.webm");
        fd.set("history", JSON.stringify(history()));
        if (lang) fd.set("lang", lang);
        await ask(fd);
      };
      r.start();
      setRec(r);
      setTimeout(() => r.state === "recording" && r.stop(), 45_000);
    } catch {
      setError("Allow the microphone to send a voice note, or type instead.");
    }
  }

  async function listen(i: number, t: string) {
    if (speaking === i) {
      audio.current?.pause();
      setSpeaking(null);
      return;
    }
    setSpeaking(i);
    try {
      const res = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      audio.current?.pause();
      audio.current = new Audio(url);
      audio.current.onended = () => setSpeaking(null);
      await audio.current.play();
    } catch {
      setSpeaking(null);
      setError("Could not read that out just now.");
    }
  }

  async function run(mi: number, pi: number, p: Proposal) {
    const mark = (label: string) =>
      setMsgs((ms) => ms.map((m, i) => (i === mi ? { ...m, done: { ...(m.done ?? {}), [pi]: label } } : m)));
    try {
      if (p.kind === "mark_paid") {
        onClose();
        onPay(p.round);
        return;
      }
      if (p.kind === "confirm_arrived") {
        await post(`/api/circles/${circleId}/confirm`, { round: p.round, payerId: p.memberId });
        mark("Confirmed ✓✓");
        onRecordChange();
      } else if (p.kind === "call_guarantor") {
        await post(`/api/circles/${circleId}/call-guarantor`, { round: p.round, memberId: p.memberId });
        mark("Guarantor called");
        onRecordChange();
      } else if (p.kind === "remind" && p.message) {
        window.open(`https://wa.me/?text=${encodeURIComponent(p.message)}`, "_blank", "noopener");
        mark("Opened in WhatsApp");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Akọ̀wé, the circle's secretary">
      <p className="mb-3 text-[14px] text-muted">
        Ask in Yorùbá, Hausa, Igbo, Pidgin or English, by voice or text. Akọ̀wé answers from the record and can draft a reminder or prepare a tick, but only you can tap it.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Voice note language">
        {LANG_CHIPS.map((l) => (
          <button
            key={l.code}
            role="radio"
            aria-checked={lang === l.code}
            onClick={() => setLang(l.code)}
            className={cx("rounded-full px-3 py-1 text-[13px]", lang === l.code ? "bg-ink text-bg" : "border border-line-strong text-muted hover:bg-ink/[0.04]")}
          >
            {l.label}
          </button>
        ))}
      </div>

      <div className="mb-3 max-h-[46svh] space-y-3 overflow-y-auto pr-1">
        {msgs.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded-[var(--radius-md)] border border-line px-3 py-2 text-left text-[14px] hover:bg-ink/[0.03]">
                {s}
              </button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[88%] rounded-[var(--radius-md)] px-3.5 py-2.5 text-[15px] leading-relaxed", m.role === "user" ? "bg-ink text-bg" : "border border-line bg-bg/60")}>
              {m.voice && <div className="mb-1 text-[11px] uppercase tracking-[0.08em] opacity-70">voice note · transcript</div>}
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.role === "assistant" && (
                <button onClick={() => listen(i, m.text)} className="mt-1.5 text-[12px] text-muted underline-offset-2 hover:underline">
                  {speaking === i ? "Stop" : "Listen"}
                </button>
              )}
              {m.proposals?.map((p, pi) => (
                <div key={pi} className="mt-2">
                  {m.done?.[pi] ? (
                    <span className="text-[13px] text-ok">{m.done[pi]}</span>
                  ) : (
                    <button onClick={() => run(i, pi, p)} className="w-full rounded-full bg-accent px-3 py-2 text-[14px] font-medium text-accent-ink hover:opacity-90">
                      {p.label}
                    </button>
                  )}
                  {p.message && <div className="mt-1.5 rounded-[var(--radius-sm)] bg-card px-2.5 py-1.5 text-[13px] text-muted">{p.message}</div>}
                </div>
              ))}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-[14px] text-muted" role="status">
            <span className="h-3 w-3 animate-pulse rounded-full bg-accent" /> Akọ̀wé is checking the record…
          </div>
        )}
        <div ref={end} />
      </div>
      {error && <p className="mb-2 text-[14px] text-bad">{error}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleMic}
          aria-label={rec ? "Stop and send voice note" : "Record a voice note"}
          className={cx("flex h-12 w-12 shrink-0 items-center justify-center rounded-full border", rec ? "animate-pulse border-bad bg-bad text-white" : "border-line-strong hover:bg-ink/[0.04]")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            {rec ? <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" /> : <><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>}
          </svg>
        </button>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={rec ? "Recording… tap stop to send" : "Type a question"}
          className="min-h-12 flex-1 rounded-full border border-line-strong bg-bg/50 px-4 text-[15px] outline-none focus:border-accent"
        />
        <Btn type="submit" disabled={!text.trim() || busy}>
          Ask
        </Btn>
      </form>
    </Sheet>
  );
}
