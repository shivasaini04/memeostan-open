"use client";

import { useEffect, useState } from "react";
import type { NewsItem } from "@/lib/game/types";
import Face from "./Face";

const SHOW_MS = 4500;

const topic = (n: NewsItem) => (n.kind === "reaction" ? `reaction ${n.fight}` : n.id);

/** One line for each piece of news; reactions to one argument that came in together share one. */
function line(group: NewsItem[]): string {
  const [{ kind, who, text, result, title }] = group;
  const now = title ? ` ${title === "Heir to the throne" ? "You are next in line for the throne." : title === "Ruler" ? "" : `You are ${/^[AO]/.test(title) ? "an" : "a"} ${title}.`}` : "";
  if (kind === "answer") return `${who.name} answered you: “${text}”`;
  if (kind === "judging") return `The country is judging your argument with ${who.name}.`;
  if (kind === "conceded") return `${who.name} says: you win this one!${now}`;
  if (kind === "left") return `${who.name} left the argument.`;
  if (kind === "result") {
    const count = `${result!.votes} of ${result!.judged} judges`;
    return result!.won ? `You won: ${count}.${now}` : `${who.name} won: ${count}.`;
  }
  const emojis = [...new Set(group.map((g) => g.emoji))].join(" ");
  return group.length > 1 ? `${who.name} and ${group.length - 1} more sent ${emojis}` : `${who.name} sent ${emojis}`;
}

type Props = { waiting: NewsItem[]; onTake: (taken: NewsItem[]) => void; onOpen: (news: NewsItem) => void };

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
    const timer = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const first = shown?.[0];
  return (
    <div className="notices" role="status">
      {first && (
        <button
          key={first.id}
          className={`notice ${first.result?.won || first.kind === "conceded" ? "good" : ""}`}
          onClick={() => {
            setShown(null);
            onOpen(first);
          }}
        >
          <Face face={first.who.face} size={32} />
          <span>{line(shown)}</span>
        </button>
      )}
    </div>
  );
}
