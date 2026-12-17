// /a/[id]: one finished argument, to judge and share.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getFight } from "@/lib/game/judging";
import { getState } from "@/lib/game/store";
import Invite from "../../Invite";
import { SITE_URL } from "../../share";
import styles from "../../share.module.css";
import FightPage from "./FightPage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadFight = cache(async (id: string) => {
  const uid = (await cookies()).get("mm_uid")?.value;
  return getFight(id, uid && /^[a-f0-9]{32}$/.test(uid) ? uid : null);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const fight = await loadFight(id);
  if (!fight) return { title: "No such argument · Memeostan", robots: { index: false } };
  const title = `“${fight.law}” Who won?`;
  const description = `${fight.a.name}: “${fight.lines[0].text}” ${fight.b!.name}: “${fight.lines[1].text}” One tap to judge, no sign-up.`;
  const url = `/a/${fight.id}`;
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
  const fight = await loadFight((await params).id);
  if (!fight) notFound();
  const { law } = await getState(null);

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">Memeostan</a>
        <p className="tagline">Who won? You decide.</p>
      </header>
      <main className="page column">
        <FightPage fight={fight} />
        <Invite law={law.text} />
      </main>
    </>
  );
}
