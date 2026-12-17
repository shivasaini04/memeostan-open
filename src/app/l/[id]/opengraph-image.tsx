// Preview of one law from the stack.

import { notFound } from "next/navigation";
import { getLaw } from "@/lib/game/rivals";
import { lawImage } from "../../LawImage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const alt = "A law for Memeostan. Obey or rebel?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const law = await getLaw((await params).id, null);
  if (!law) notFound();
  // Short cache: the law can be taken down.
  return lawImage(law.palace ? "A LAW FROM THE PALACE" : "A CITIZEN WANTS THIS LAW", law.text, 300);
}
