// /m/[id] — what a shared link opens: the meme, its verdict, and the way in.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getMeme, getState } from "@/lib/game/store";
import { SITE_URL, clamp } from "../share";
import styles from "./share.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const loadMeme = cache(async (id: string) => getMeme(id));
const loadReign = cache(async () => (await getState(null)).reign);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const meme = await loadMeme(id);
  if (!meme) return { title: "No such meme · Memeostan", robots: { index: false } };

  const verdict = meme.verdict === "GUILTY" ? "Guilty" : "Complied";
  const title = `${verdict}: “${clamp(meme.caption, 60)}”`;
  const call = (await loadReign()) ? "Overthrow the ruler" : "Take the throne";
  const description = `${meme.author} posted under the law: ${clamp(meme.law, 100)} Think you can rule better? ${call}.`;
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

  const reign = await loadReign();
  const guilty = meme.verdict === "GUILTY";

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">
          Memeostan
        </a>
        <p className="who">a meme country</p>
      </header>

      <main className={`page column ${styles.page}`}>
        <article className="card">
          <p className="small">
            <strong>{meme.author}</strong>
            {meme.official && <span className="official">official</span>}
          </p>
          <h1 className={styles.caption}>{meme.caption}</h1>
          {meme.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="picture" src={meme.imageUrl} alt={meme.caption} />
          )}
          <p className="small">The law it was judged under: {meme.law}</p>
          <div className="row spread">
            <span className={`tag ${guilty ? "red" : "green"} ${styles.verdict}`}>{meme.verdict}</span>
            <strong>
              {meme.upvotes} {meme.upvotes === 1 ? "upvote" : "upvotes"}
            </strong>
          </div>
        </article>

        <section className="card purple">
          <p>
            {reign
              ? `${reign.rulerName} rules Memeostan and makes the laws. The best meme takes the throne.`
              : "The throne is empty. The most upvoted meme this week takes it."}
          </p>
          <a className={`btn yellow ${styles.button}`} href="/">
            {reign ? "Overthrow the ruler" : "Take the throne"}
          </a>
          <p className="small">No sign-up. Post in ten seconds.</p>
        </section>
      </main>
    </>
  );
}
