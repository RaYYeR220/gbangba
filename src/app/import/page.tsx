import type { Metadata } from "next";
import { ImportChat } from "./ImportChat";

export const metadata: Metadata = { title: "Bring your old ajo chat · Gbangba" };

export default function ImportPage() {
  return <ImportChat />;
}
