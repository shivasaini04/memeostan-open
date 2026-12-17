// /m/[id] — what a shared link opens: the meme, its side, and the way in.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { lawLabel } from "@/components/game/client";
import ShareButton from "@/components/game/ShareButton";
import { getMeme, getState } from "@/lib/game/store";
import { SITE_URL, clamp } from "../share";
import styles from "./share.module.css";
import Upvote from "./Upvote";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadMeme = cache(async (id: string) => {
  const uid = (await cookies()).get("mm_uid")?.value;
  return getMeme(id, uid && /^[a-f0-9]{32}$/.test(uid) ? uid : null);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const meme = await loadMeme(id);
  if (!meme) return { title: "No such meme · Memeostan", robots: { index: false } };

  const title = `${meme.side === "rebel" ? "Rebel" : "Obey"}: “${clamp(meme.caption, 60)}”`;
  const description = `${meme.author} on the law: “${clamp(meme.law, 120)}” Obey or rebel?`;
  const url = `/m/${encodeURIComponent(id)}`;

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", siteName: "Memeostan", title, description, url },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharePage({ params }: Props) {
  const { id } = await params;
  const meme = await loadMeme(id);
  if (!meme) notFound();

  const { law, now } = await getState(null);
  const { label, old } = lawLabel(meme, law.text, now);

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">
          Memeostan
        </a>
        <p className="who">One law a day. Obey or rebel?</p>
      </header>

      <main className={`page column ${styles.page}`}>
        <article className={old ? "card old" : "card"}>
          <p className="small">
            <strong>{meme.author}</strong>
            {meme.official && <span className="official">official</span>}
          </p>
          <h1 className={meme.imageUrl ? styles.caption : `words ${meme.side}`}>{meme.caption}</h1>
          {meme.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="picture" src={meme.imageUrl} alt={meme.caption} />
          )}
          <p className="small">{label}: {meme.law}</p>
          <div className="row">
            <span className={`tag ${meme.side} ${styles.side}`}>{meme.side}</span>
          </div>
          <Upvote meme={meme} />
          <ShareButton what={meme} className="btn plain" />
        </article>

        <section className="card purple">
          <p>A random person rules the internet and makes one law a day. If rebels win the vote, the ruler is out, and the next one could be you.</p>
          <h2>Today: {law.text}</h2>
          <a className={`btn yellow ${styles.button}`} href="/">
            Obey or rebel?
          </a>
          <p className="small">One tap. No sign-up.</p>
        </section>
      </main>
    </>
  );
}
