import type { Metadata } from "next";
import { VerifyRecord } from "./VerifyRecord";

export const metadata: Metadata = { title: "Verify the record · Gbangba" };

export default async function VerifyPage({ params }: PageProps<"/c/[id]/verify">) {
  const { id } = await params;
  return <VerifyRecord circleId={id} />;
}
