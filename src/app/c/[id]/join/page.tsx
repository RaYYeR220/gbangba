import { JoinCircle } from "./JoinCircle";

export default async function JoinPage({ params, searchParams }: PageProps<"/c/[id]/join">) {
  const { id } = await params;
  const q = await searchParams;
  return <JoinCircle circleId={id} invite={typeof q.i === "string" ? q.i : ""} />;
}
