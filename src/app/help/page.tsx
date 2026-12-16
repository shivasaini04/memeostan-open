import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "The rules of the meme country, in one minute.",
};

const RULES: [string, string[]][] = [
  ["Play", [
    "There is one law every day.",
    "Post a meme. The police read the words you type, not the picture.",
    "You are stamped COMPLIED or GUILTY. Breaking the law is allowed, and fun.",
    "Upvote memes you like. You cannot upvote your own.",
  ]],
  ["The ruler", [
    "The most upvoted meme of the week makes its author the ruler.",
    "A new week starts Monday, 5:30 AM India time (00:00 UTC).",
    "The ruler can set tomorrow's law, once each day.",
    "If the ruler sets none, the palace picks one.",
  ]],
  ["Revolution", [
    "Upvotes on GUILTY memes weaken the ruler.",
    "When the throne meter hits zero, the ruler falls.",
    "The rebel with the top guilty meme rules until the week ends.",
  ]],
  ["Good to know", [
    "No sign-up. This browser remembers you; clearing cookies makes you a new player.",
    "A new law starts every day at 5:30 AM India time (00:00 UTC).",
    "You can post 5 memes every 10 minutes. No slurs.",
    "Memes marked OFFICIAL are from the game and can never take the throne.",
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
