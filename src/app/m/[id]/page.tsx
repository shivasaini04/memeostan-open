// /m/[id] — what a shared link opens: the meme, its side, and the way in.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { decreeLabel } from "@/components/game/client";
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
const loadState = cache(async () => getState(null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const meme = await loadMeme(id);
  if (!meme) return { title: "No such meme · Memeostan", robots: { index: false } };

  const title = `${meme.side === "REBEL" ? "Rebel" : "Loyal"}: “${clamp(meme.caption, 60)}”`;
  const call = (await loadState()).reign ? "Overthrow the ruler" : "Take the throne";
  const description = `${meme.author} answered the decree: “${clamp(meme.law, 120)}” Obey or rebel? ${call}.`;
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

  const { reign, law, now } = await loadState();
  const { label: decree, old } = decreeLabel(meme, law.text, now);
  const rebel = meme.side === "REBEL";

  return (
    <>
      <header className="top">
        <a className={`brand ${styles.home}`} href="/">
          Memeostan
        </a>
        <p className="who">a meme country</p>
      </header>

      <main className={`page column ${styles.page}`}>
        <article className={old ? "card old" : "card"}>
          <p className="small">
            <strong>{meme.author}</strong>
            {meme.official && <span className="official">official</span>}
          </p>
          <h1 className={meme.imageUrl ? styles.caption : `words ${rebel ? "red" : "green"}`}>{meme.caption}</h1>
          {meme.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="picture" src={meme.imageUrl} alt={meme.caption} />
          )}
          <p className="small">{decree}: {meme.law}</p>
          <div className="row spread">
            <span className={`tag ${rebel ? "red" : "green"} ${styles.side}`}>{meme.side}</span>
          </div>
          <Upvote meme={meme} />
          <ShareButton meme={meme} className="btn plain" />
        </article>

        <section className="card purple">
          <p>
            {reign
              ? `${reign.rulerName} rules Memeostan and makes the decrees. The best meme takes the throne.`
              : "The throne is empty. The most upvoted meme this week takes it."}
          </p>
          <a className={`btn yellow ${styles.button}`} href="/">
            Post your own
          </a>
          <p className="small">No sign-up. Post in ten seconds.</p>
        </section>
      </main>
    </>
  );
}
