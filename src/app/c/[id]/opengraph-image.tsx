// Preview of one duel: the line and both comebacks. Never who wrote them or who is ahead.

import { notFound } from "next/navigation";
import { getDuel } from "@/lib/game/comebacks";
import { duelImage } from "../../LawImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "A line and two comebacks to it. Which is funnier?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const duel = await getDuel((await params).id, null);
  if (!duel) notFound();
  return duelImage(duel, 300); // short cache: it can be taken down
}
