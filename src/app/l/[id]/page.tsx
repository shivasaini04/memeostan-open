// /l/[id]: one law from the stack, to judge, reply to and share.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getLaw } from "@/lib/game/rivals";
import { getState } from "@/lib/game/store";
import Invite from "../../Invite";
import { SITE_URL } from "../../share";
import styles from "../../share.module.css";
import LawPage from "./LawPage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadLaw = cache(async (id: string) => {
  const uid = (await cookies()).get("mm_uid")?.value;
  return getLaw(id, uid && /^[a-f0-9]{32}$/.test(uid) ? uid : null);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const law = await loadLaw(id);
  if (!law) return { title: "No such law · Memeostan", robots: { index: false } };
  const title = `“${law.text}” Obey or rebel?`;
  const description = `${law.palace ? "The palace" : law.name} wants this law in Memeostan. One tap, no sign-up.`;
  const url = `/l/${law.id}`;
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
  const law = await loadLaw((await params).id);
  if (!law) notFound();
  const today = await getState(null);

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">Memeostan</a>
        <p className="tagline">One law a day. Obey or rebel?</p>
      </header>
      <main className="page column">
        <LawPage law={law} />
        <Invite law={today.law.text} />
      </main>
    </>
  );
}
