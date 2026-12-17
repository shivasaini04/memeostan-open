// /c/[x-y]: two comebacks to one line, to judge and share.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getDuel } from "@/lib/game/comebacks";
import { getState } from "@/lib/game/store";
import Invite from "../../Invite";
import { SITE_URL } from "../../share";
import styles from "../../share.module.css";
import DuelPage from "./DuelPage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadDuel = cache(async (id: string) => {
  const uid = (await cookies()).get("mm_uid")?.value;
  return getDuel(id, uid && /^[a-f0-9]{32}$/.test(uid) ? uid : null);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const duel = await loadDuel((await params).id);
  if (!duel) return { title: "No such comeback · Memeostan", robots: { index: false } };
  const title = `“${duel.line.text}” Which comeback is funnier?`;
  const description = `“${duel.a.text}” or “${duel.b.text}”? One tap, no sign-up.`;
  const url = `/c/${duel.id}`;
  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", siteName: "Memeostan", title, description, url },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function Page({ params }: Props) {
  const duel = await loadDuel((await params).id);
  if (!duel) notFound();
  const { law } = await getState(null);

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">Memeostan</a>
        <p className="tagline">Tap the funnier one.</p>
      </header>
      <main className="page column">
        <DuelPage duel={duel} />
        <Invite law={law.text} />
      </main>
    </>
  );
}
