import { handle, HttpError } from "@/server/http";
import { currentActor } from "@/server/auth";
import { getCircle, loadState } from "@/server/repo";
import { askAkowe } from "@/server/ai/akowe";
import { transcribe } from "@/server/venice";
import { limit } from "@/server/ratelimit";

export const maxDuration = 60;

const ASR_HINT: Record<string, string | undefined> = { yo: "yo", ha: "ha", ig: "ig", en: "en", pcm: undefined };

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const c = await getCircle(id);
  if (!c) throw new HttpError(404, "This circle does not exist.");
  const actor = await currentActor(id);
  if (!actor && !c.demo) throw new HttpError(401, "Open your personal link to talk to Akọ̀wé.");
  const { state, events } = await loadState(id);
  const speakerId = actor && actor.role !== "guarantor" ? actor.subject : null;
  const speaker = state.members.find((m) => m.id === speakerId);

  let text = "";
  let transcript: string | undefined;
  let history: { role: "user" | "assistant"; text: string }[] = [];
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size < 800) throw new HttpError(400, "The voice note was empty.");
    if (audio.size > 6_000_000) throw new HttpError(400, "Keep voice notes under a minute.");
    history = JSON.parse(String(form.get("history") ?? "[]"));
    const hint = (form.get("lang") as string | null) ?? speaker?.lang;
    await limit(req, "voice");
    transcript = await transcribe(audio, "note.webm", hint ? ASR_HINT[hint] : undefined);
    if (!transcript) throw new HttpError(422, "Akọ̀wé could not hear words in that note. Try again a bit closer.");
    text = transcript;
  } else {
    const body = await req.json();
    text = String(body.text ?? "").trim();
    history = Array.isArray(body.history) ? body.history : [];
    if (!text) throw new HttpError(400, "Say or type something.");
    await limit(req, "akowe");
  }
  history = history.filter((h) => (h.role === "user" || h.role === "assistant") && typeof h.text === "string").slice(-8);
  const out = await askAkowe({ state, events, speakerId, now: new Date().toISOString() }, history, text);
  return { transcript, ...out };
});
