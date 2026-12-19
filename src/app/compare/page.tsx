import type { Metadata } from "next";
import { Compare } from "./Compare";

export const metadata: Metadata = { title: "Where the money sits · Gbangba" };

export default function ComparePage() {
  return <Compare />;
}
