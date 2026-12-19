import { handle } from "@/server/http";
import { seedDemo } from "@/server/demo/seed";

export const maxDuration = 60;

export const POST = handle(async () => ({ cast: await seedDemo() }));
