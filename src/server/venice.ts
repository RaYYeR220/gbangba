import "server-only";

const BASE = "https://api.venice.ai/api/v1";

export const MODELS = {
  /** multilingual chat, tools, vision and audio understanding */
  chat: "gemini-3-8-flash",
  /** speech to text with Yoruba, Hausa and Igbo support */
  asr: "elevenlabs/scribe-v2",
  tts: "tts-gemini-3-8-flash",
} as const;

function key() {
  const k = process.env.VENICE_API_KEY;
  if (!k) throw new Error("VENICE_API_KEY is not set");
  return k;
}

export type ChatContent =
  | string
  | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } } | { type: "input_audio"; input_audio: { data: string; format: string } })[];

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: ChatContent | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
  reasoning_details?: unknown;
}

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatOptions {
  model?: string;
  tools?: ToolSpec[];
  maxTokens?: number;
  temperature?: number;
  json?: { name: string; schema: Record<string, unknown> };
  reasoning?: "low" | "medium" | "high";
  timeoutMs?: number;
}

export class AIUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AIUnavailable";
  }
}

export async function chat(messages: ChatMessage[], o: ChatOptions = {}) {
  const body: Record<string, unknown> = {
    model: o.model ?? MODELS.chat,
    messages,
    max_tokens: o.maxTokens ?? 1200,
    temperature: o.temperature ?? 0.3,
    reasoning_effort: o.reasoning ?? "low",
    venice_parameters: { include_venice_system_prompt: false },
  };
  if (o.tools) body.tools = o.tools;
  if (o.json) body.response_format = { type: "json_schema", json_schema: { name: o.json.name, strict: true, schema: o.json.schema } };
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(o.timeoutMs ?? 45_000),
  }).catch((e) => {
    throw new AIUnavailable(e instanceof Error ? e.message : "network error");
  });
  if (!res.ok) throw new AIUnavailable(`model returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as {
    choices: { message: ChatMessage; finish_reason: string }[];
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  const choice = data.choices?.[0];
  if (!choice) throw new AIUnavailable("empty model response");
  return { message: choice.message, finish: choice.finish_reason, usage: data.usage };
}

export async function chatJson<T>(messages: ChatMessage[], o: ChatOptions & { json: NonNullable<ChatOptions["json"]> }): Promise<T> {
  const { message, finish, usage } = await chat(messages, o);
  const text = typeof message.content === "string" ? message.content : "";
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // metadata only: model output can carry members' names and account numbers
    console.error(`[venice] invalid JSON (finish=${finish}, out_tokens=${usage?.completion_tokens}, chars=${cleaned.length})`);
    throw new AIUnavailable(finish === "length" ? "the answer was cut off" : "the model did not return valid JSON");
  }
}

export async function transcribe(audio: Blob, filename: string, language?: string): Promise<string> {
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", MODELS.asr);
  if (language) form.append("language", language);
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}` },
    body: form,
    signal: AbortSignal.timeout(45_000),
  }).catch((e) => {
    throw new AIUnavailable(e instanceof Error ? e.message : "network error");
  });
  if (!res.ok) throw new AIUnavailable(`transcription returned ${res.status}`);
  const data = (await res.json()) as { text?: string };
  return (data.text ?? "").trim();
}

export async function speak(text: string, voice = "Kore"): Promise<ArrayBuffer> {
  const res = await fetch(`${BASE}/audio/speech`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODELS.tts, input: text.slice(0, 900), voice, response_format: "mp3" }),
    signal: AbortSignal.timeout(45_000),
  }).catch((e) => {
    throw new AIUnavailable(e instanceof Error ? e.message : "network error");
  });
  if (!res.ok) throw new AIUnavailable(`speech returned ${res.status}`);
  return res.arrayBuffer();
}
