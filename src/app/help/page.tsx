import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "The rules of the meme country, in one minute.",
};

const RULES: [string, string[]][] = [
  ["Play", [
    "There is one decree every day.",
    "The feed shows today's memes and starts fresh with each new decree.",
    "Post a meme and pick a side: Obey or Rebel. Add a cartoon, your own photo, or just words.",
    "Upvote memes you like, in the feed or on a meme's own page. You cannot upvote your own.",
  ]],
  ["The ruler", [
    "The most upvoted meme of the week makes its author the ruler. Race for the throne shows who leads.",
    "The ruler can write tomorrow's decree, once each day.",
    "If there is no decree from a ruler, the palace picks one.",
  ]],
  ["Loyalists vs Rebels", [
    "An upvote gives that meme's side 1 point. So does your first meme of a reign.",
    "Loyal points protect the ruler, rebel points pull the ruler down. When rebels lead by enough, the ruler falls.",
    "The rebel with the top meme rules until the week ends.",
  ]],
  ["Good to know", [
    "No sign-up. This browser remembers you; clearing cookies makes you a new player.",
    "A new day starts at 5:30 AM India time (00:00 UTC). A new week starts on Monday.",
    "You can post 5 memes every 10 minutes. No slurs.",
    "Memes marked OFFICIAL are from the game, a few new ones each day. They do not count in the bar and never take the throne.",
  ]],
];

export default function Help() {
  return (
    <>
      <header className="top">
        <p className="brand">Memeostan</p>
        <Link className="help-link" href="/">Back to the game</Link>
      </header>
      <main className="page help">
        <h1>How to play</h1>
        {RULES.map(([title, rules]) => (
          <section className="card" key={title}>
            <h2>{title}</h2>
            <ul>
              {rules.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </section>
        ))}
        <Link className="btn" href="/">Start playing</Link>
      </main>
    </>
  );
}
