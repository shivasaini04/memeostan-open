import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "Pick a side, beat one line, win the throne. The rules in one minute.",
};

const RULES: [string, string[]][] = [
  ["The game", [
    "Pick a side on today’s silly law: obey or rebel. One tap, and your vote is final. Nobody checks if you obey.",
    "The other side has one line. Beat it with one comeback of up to 100 characters. Everybody on your side gets the same line that day, so it is a fair fight.",
    "Then judge: two comebacks to the same line, and you tap the funnier one. Only then you see who wrote them.",
    "While others are judging too, judge 3 and your own latest comeback goes to the front of the queue. When nobody is here, it waits for the next citizens, so check back.",
    "You see which comeback beat yours and which one you beat, but never who the judges were. Tap it to look at that duel again.",
    "New comebacks come first. When you have seen them all, that is it until somebody writes another one.",
    "There are five side laws a day as well. One comeback for each.",
  ]],
  ["Get funnier", [
    "Every duel your comeback wins is a point today. Against the palace jester it is half a point.",
    "3 points make you a Troublemaker, 10 an Orator, 25 a Minister.",
    "After 5 verdicts your best comeback is ranked. 9 wins out of 10 rank above 3 out of 3, because they prove more.",
  ]],
  ["Win the throne", [
    "If more people rebel than obey, the ruler is out and the funniest rebel rules. A tie, or fewer than 3 votes, and the ruler stays.",
    "The ruler writes tomorrow’s law every day, with a line to defend it if they like. No law, and they fall asleep and lose the throne. Then the funniest of all voters takes it, rebel or not. The same goes for an empty throne.",
    "If nobody has a ranked comeback, a random voter rules. A new ruler starts under a law from the palace, so nobody can vote them out on the first day.",
  ]],
  ["Who is the palace jester?", [
    "The jester is not a person. The jokes were written by the makers of the game, so that there is always something to judge, also when few people are here.",
    "When you have judged, the name “Palace jester” is always on them. The jester is never ranked, never votes and never rules, and stays out once 6 citizens have answered a line.",
    "The palace also writes the laws and the lines when no citizen did. Everyone else you meet is a real visitor.",
  ]],
  ["Argue live", [
    "Sometimes a citizen from the other side is here at the same moment. If you both like, you argue for three lines each, and others judge it. It brings no points, only honour.",
    "If nobody writes for 60 seconds, it ends. Once both have written, “I give up, you win” ends it at once. If somebody has to go before that, nobody wins.",
  ]],
  ["Be nice, be silly", [
    "Everything you write is public, next to your Memeostan name. There are no private messages.",
    "No politics, religion, real people or groups. No slurs, links, handles or phone numbers.",
    "Don’t want to meet someone again? Tap “Don’t match me with them” after an argument.",
    "See something bad? Tap Report. What 3 different people report is hidden.",
  ]],
  ["Good to know", [
    "The day ends at 00:00 UTC, which is 5:30 AM in India. Come back after that to see who rules.",
    "No sign-up. This browser remembers you, so come back in the same one. Clearing cookies makes you a new citizen.",
    "Tap your face to change it or to get a new name.",
    "Up to 200 people can vote from one network, so a college fits. If it is full, mobile data works.",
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
