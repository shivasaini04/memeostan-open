import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "One law a day. Obey or rebel? The rules in one minute.",
};

const RULES: [string, string[]][] = [
  ["The game", [
    "A random person rules the internet and makes one law a day.",
    "Everyone votes: obey or rebel. One tap, once a day, and your vote is final.",
    "You see how the vote is going after you vote.",
  ]],
  ["The throne", [
    "If more people rebel than obey, the ruler is out. A tie, or fewer than 3 votes, and the ruler stays.",
    "The next ruler is picked at random from everyone who voted that day. Obey or rebel, the chance is the same.",
    "A new ruler's first day runs on a law from the palace, so nobody can vote them out yet.",
    "Every ruler must write a law for the next day. No law, and they fall asleep and lose the throne.",
    "There is no term limit. A ruler stays until they fall.",
  ]],
  ["Memes", [
    "After voting you can post a meme to defend your side, and upvote others. This is for fun: it does not change the vote.",
    "Memes marked OFFICIAL come from the game's own characters, who never vote.",
  ]],
  ["Good to know", [
    "The day ends at 00:00 UTC, which is 5:30 AM in India. Come back after that to see if you are the ruler.",
    "No sign-up. This browser remembers you, so come back in the same one. Clearing cookies makes you a new player.",
    "Up to 5 votes a day can come from one network. No slurs.",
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
        <Link className="btn" href="/">Obey or rebel?</Link>
      </main>
    </>
  );
}
