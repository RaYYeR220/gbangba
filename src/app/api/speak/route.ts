import { handle, HttpError } from "@/server/http";
import { speak } from "@/server/venice";
import { limit } from "@/server/ratelimit";

export const maxDuration = 60;

export const POST = handle(async (req: Request) => {
  const { text } = await req.json();
  if (typeof text !== "string" || !text.trim()) throw new HttpError(400, "Nothing to read out.");
  await limit(req, "speak");
  const audio = await speak(text.trim().slice(0, 900));
  return new Response(audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
});
