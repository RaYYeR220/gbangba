import type { Metadata } from "next";
import { Board } from "@/components/board/Board";
import { getCircle } from "@/server/repo";
import { ensureDemo } from "@/server/demo/seed";
import { DEMO_ID } from "@/server/demo/people";

export async function generateMetadata({ params }: PageProps<"/c/[id]">): Promise<Metadata> {
  const { id } = await params;
  const c = await getCircle(id).catch(() => null);
  return { title: c ? `${c.name} · Gbangba` : "Gbangba" };
}

export default async function CirclePage({ params }: PageProps<"/c/[id]">) {
  const { id } = await params;
  if (id === DEMO_ID) await ensureDemo();
  return <Board circleId={id} />;
}
