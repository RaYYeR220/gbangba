import { handle } from "@/server/http";
import { restoreHistory } from "@/server/repo";
import { DEMO_ID } from "@/server/demo/people";

export const POST = handle(async () => {
  await restoreHistory(DEMO_ID);
  return { ok: true };
});
