// /m/[id]: a meme from before the stack. Nobody posts these any more, but links keep working.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getMeme } from "@/lib/game/memes";
import { getState } from "@/lib/game/store";
import Invite from "../../Invite";
import { SITE_URL, clamp } from "../../share";
import styles from "../../share.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadMeme = cache(getMeme);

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

  const { law } = await getState(null);

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">
          Memeostan
        </a>
        <p className="tagline">One law a day. Obey or rebel?</p>
      </header>

      <main className="page column">
        <article className="card">
          <p className="small">
            <strong>{meme.author}</strong>
            {meme.official && <span className="official">official</span>}
          </p>
          <h1 className={meme.imageUrl ? styles.caption : `words ${meme.side}`}>{meme.caption}</h1>
          {meme.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="picture" src={meme.imageUrl} alt={meme.caption} />
          )}
          <p className="small">The law then: {meme.law}</p>
          <div className="row">
            <span className={`tag ${meme.side} ${styles.side}`}>{meme.side}</span>
          </div>
        </article>

        <Invite law={law.text} />
      </main>
    </>
  );
}
