import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How to play Memeostan",
  description: "Pick a side, argue with a stranger, win the throne. The rules in one minute.",
};

const RULES: [string, string[]][] = [
  ["The game", [
    "Pick a side on today’s silly law: obey or rebel. One tap, and your vote is final. Nobody checks if you obey.",
    "Argue with someone who picked the other side, three lines each. If they are away, they can answer later the same day, and a notice brings you back.",
    "The country decides who won. While you wait, judge other people’s arguments: read, then tap the winner.",
    "Want more? Pick another fight. There are five side topics a day, and you choose your side on each.",
  ]],
  ["Win an argument", [
    "It ends after three lines each, or after 30 minutes of silence if both of you have spoken. Then at least 3 judges and a majority decide.",
    "“You win this one” gives the other the win at once. You can also just leave: then nobody wins.",
    "Wins count for the day, one for each person you beat. 1 win makes you a Troublemaker, 2 an Orator, 4 a Minister. The rebel with the most is heir to the throne.",
  ]],
  ["Win the throne", [
    "If more people rebel than obey, the ruler is out. A tie, or fewer than 3 votes, and the ruler stays.",
    "Then the rebel who won the most arguments that day rules. On a tie, the one with the larger share of the judges, then whoever got there first.",
    "The ruler writes tomorrow’s law every day. No law, and they fall asleep and lose the throne. Then the best arguer of all voters takes it, rebel or not. The same goes for an empty throne.",
    "If none of them won an argument, a random voter rules. A new ruler starts under a law from the palace, so nobody can vote them out on the first day.",
  ]],
  ["Be nice, be silly", [
    "Everything you write is public, next to your Memeostan name. There are no private messages.",
    "No politics, religion, real people or groups. No slurs, links, handles or phone numbers.",
    "Don’t want to meet someone again? Tap “Don’t match me with them”.",
    "See something bad? Tap Report. What 3 different people report is hidden.",
    "Everyone you meet is a real visitor. There are no bots.",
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
