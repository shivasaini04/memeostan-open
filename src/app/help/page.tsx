import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "One law a day. Obey or rebel? The rules in one minute.",
};

const RULES: [string, string[]][] = [
  ["The game", [
    "Memeostan is a country where nobody knows who you are in real life.",
    "The ruler makes one law a day. Everyone votes: obey or rebel. One tap, and your vote is final.",
    "It's a vote. Nobody checks if you obey.",
    "After voting, judge other people's laws the same way, one card at a time. You see what others made of each one.",
  ]],
  ["Win the throne", [
    "After voting you can write one law a day: the one you would make. It goes to the front of everyone's stack, and you hear what they think while you play.",
    "If more people rebel than obey, the ruler is out. A tie, or fewer than 3 votes, and the ruler stays.",
    "Then the best liked law of the day becomes the new law, and its writer the new ruler. It needs at least 3 judgments. Being liked by many counts for more than being liked by a few.",
    "If no law is good enough, a random voter takes the throne and starts with a law from the palace.",
    "The ruler writes tomorrow's law every day. No law, and they fall asleep and lose the throne.",
  ]],
  ["Laws and replies", [
    "Keep it silly. No politics, religion, real people or groups. No slurs.",
    "Laws marked Palace come from the game itself. They can never win.",
    "Send the writer 😂, 👑 or 🍅: they see your Memeostan name. Your Obey or Rebel stays anonymous.",
    "Replies are public. There are no private messages.",
    "See something bad? Tap Report. What 3 different people report is hidden.",
  ]],
  ["Good to know", [
    "The day ends at 00:00 UTC, which is 5:30 AM in India. Come back after that to see who rules.",
    "No sign-up. This browser remembers you, so come back in the same one. Clearing cookies makes you a new citizen.",
    "Tap your face to change it or to get a new name.",
    "Up to 30 people can vote from one network.",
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
