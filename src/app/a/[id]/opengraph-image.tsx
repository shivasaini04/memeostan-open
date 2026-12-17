// Preview of one argument: the topic and both opening lines. Never who is ahead.

import { notFound } from "next/navigation";
import { getFight } from "@/lib/game/judging";
import { fightImage } from "../../LawImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "Two citizens of Memeostan argue. Who won?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const fight = await getFight((await params).id, null);
  if (!fight) notFound();
  return fightImage(fight, 300); // short cache: it can be taken down
}
