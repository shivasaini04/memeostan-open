"use client";

import { useEffect, useState } from "react";
import type { NewsItem } from "@/lib/game/types";
import { ouch } from "@/lib/game/score";
import Face from "./Face";

const SHOW_MS = 4500;
const READ_MS = 7500; // with a comeback to read

const topic = (n: NewsItem) => (n.kind === "win" || n.kind === "loss" ? `duels ${n.about}` : n.kind === "reaction" ? `reaction ${n.about}` : n.id);

const JESTER = "the palace jester";
/** The headline of some verdicts that came in together: the latest win, else the latest loss. */
const headline = (group: NewsItem[]) => group.findLast((g) => g.kind === "win") ?? group.at(-1)!;

/** One notice for each piece of news; what came in together about one comeback shares one. */
function line(group: NewsItem[]): React.ReactNode {
  const [{ kind, result, text }] = group;
  const name = group[0].who?.name ?? JESTER;
  if (kind === "win" || kind === "loss") {
    const top = headline(group);
    const other = top.who?.name ?? JESTER;
    const wins = group.filter((g) => g.kind === "win").length;
    const losses = group.length - wins;
    const tally = [wins && `${wins} ${wins === 1 ? "win" : "wins"}`, losses && `${losses} ${losses === 1 ? "loss" : "losses"}`].filter(Boolean).join(", ");
    return (
      <>
        {top.kind === "win" ? `You beat ${other}!` : `Lost to ${other}:`} <q>{top.text}</q>{" "}
        {group.length > 1 ? `Just now: ${tally}.` : top.kind === "loss" && ouch(top.duel!)}
      </>
    );
  }
  if (kind === "note") return text;
  if (kind === "judging") return `The country is judging your argument with ${name}.`;
  if (kind === "result") return result!.won ? `You won the argument: ${result!.votes} of ${result!.judged} judges!` : `${name} won the argument: ${result!.votes} of ${result!.judged} judges.`;
  const emojis = [...new Set(group.map((g) => g.emoji))].join(" ");
  return group.length > 1 ? `${name} and ${group.length - 1} more sent ${emojis}` : `${name} sent ${emojis}`;
}

type Props = { waiting: NewsItem[]; onTake: (taken: NewsItem[]) => void; onOpen: (duel: string | null) => void };

/** Drops in at the top of the screen, one at a time, wherever the reader has scrolled. */
export default function Notices({ waiting, onTake, onOpen }: Props) {
  const [shown, setShown] = useState<NewsItem[] | null>(null);

  useEffect(() => {
    if (shown || !waiting.length) return;
    const group = waiting.filter((n) => topic(n) === topic(waiting[0]));
    setShown(group);
    onTake(group);
  }, [shown, waiting, onTake]);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), shown[0].duel ? READ_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const first = shown?.[0];
  return (
    <div className="notices" role="status">
      {first && (
        <button
          key={first.id}
          className={`notice ${first.result?.won || shown.some((n) => n.kind === "win") ? "good" : ""}`}
          onClick={() => {
            setShown(null);
            if (first.kind !== "note") onOpen(first.duel ? headline(shown).duel! : null);
          }}
        >
          <Face face={headline(shown).who?.face ?? null} size={32} />
          <span>{line(shown)}</span>
        </button>
      )}
    </div>
  );
}
