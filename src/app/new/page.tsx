import type { Metadata } from "next";
import { NewCircle } from "./NewCircle";

export const metadata: Metadata = { title: "Start an ajo · Gbangba" };

export default async function NewPage({ searchParams }: PageProps<"/new">) {
  const q = await searchParams;
  const pick = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  return <NewCircle preset={{ name: pick("name"), contribution: pick("contribution"), frequency: pick("frequency"), size: pick("size") }} />;
}
