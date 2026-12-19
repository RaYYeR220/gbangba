import { handle, HttpError, unauthorized } from "@/server/http";
import { currentActor } from "@/server/auth";
import { getCircle, loadState } from "@/server/repo";
import { readReceipt } from "@/server/ai/extract";
import { storeReceiptCheck } from "@/server/actions";
import { limit } from "@/server/ratelimit";
import { sampleReceiptPng, type SampleKind } from "@/server/demo/receipts";
import { sha256Hex } from "@/core/ledger";

export const maxDuration = 60;

/** Read a transfer receipt and check it against the round it pays. Nothing is written to the record here. */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const actor = await currentActor(id);
  if (!actor || actor.role === "guarantor") throw unauthorized();
  const form = await req.formData();
  const round = Number(form.get("round"));
  const sample = form.get("sample") as SampleKind | null;
  let bytes: Uint8Array;
  let mime = "image/png";
  if (sample) {
    const c = await getCircle(id);
    if (!c?.demo) throw new HttpError(400, "Sample receipts exist only in the demo group.");
    bytes = await sampleReceiptPng(id, actor.subject, round, sample);
  } else {
    const file = form.get("image");
    if (!(file instanceof Blob)) throw new HttpError(400, "Attach a screenshot of the receipt.");
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new HttpError(400, "Use a PNG, JPG or WebP screenshot.");
    if (file.size > 4_500_000) throw new HttpError(400, "That image is too large (max 4.5 MB).");
    bytes = new Uint8Array(await file.arrayBuffer());
    mime = file.type;
  }
  await limit(req, "receipt");
  const { state } = await loadState(id);
  const fields = await readReceipt(`data:${mime};base64,${Buffer.from(bytes).toString("base64")}`);
  const { id: checkId, summary } = await storeReceiptCheck(id, actor.subject, round, fields, sha256Hex(bytes), state);
  return { checkId, summary };
});
