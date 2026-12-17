"use client";

import { useEffect, useState } from "react";
import type { NewsItem } from "@/lib/game/types";
import Face from "./Face";

const SHOW_MS = 4500;

const topic = (n: NewsItem) => (n.kind === "win" || n.kind === "loss" ? `duels ${n.about}` : n.kind === "reaction" ? `reaction ${n.about}` : n.id);

const JESTER = "the palace jester";
/** One line for each piece of news; what came in together about one comeback shares one. */
function line(group: NewsItem[]): string {
  const [{ kind, result }] = group;
  const name = group[0].who?.name ?? JESTER;
  if (kind === "win" || kind === "loss") {
    const wins = group.filter((g) => g.kind === "win").length;
    const losses = group.length - wins;
    if (!losses) return `Your comeback beat ${name}’s${wins > 1 ? ` and won ${wins - 1} more` : ""}!`;
    if (!wins) return losses > 1 ? `Your comeback lost ${losses} duels.` : `${name[0].toUpperCase()}${name.slice(1)}’s comeback beat yours.`;
    return `Your comeback: ${wins} ${wins === 1 ? "win" : "wins"}, ${losses} ${losses === 1 ? "loss" : "losses"} just now.`;
  }
  if (kind === "judging") return `The country is judging your argument with ${name}.`;
  if (kind === "result") return result!.won ? `You won the argument: ${result!.votes} of ${result!.judged} judges!` : `${name} won the argument: ${result!.votes} of ${result!.judged} judges.`;
  const emojis = [...new Set(group.map((g) => g.emoji))].join(" ");
  return group.length > 1 ? `${name} and ${group.length - 1} more sent ${emojis}` : `${name} sent ${emojis}`;
}

type Props = { waiting: NewsItem[]; onTake: (taken: NewsItem[]) => void; onOpen: () => void };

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
          className={`notice ${first.result?.won || shown.some((n) => n.kind === "win") ? "good" : ""}`}
          onClick={() => {
            setShown(null);
            onOpen();
          }}
        >
          <Face face={first.who?.face ?? null} size={32} />
          <span>{line(shown)}</span>
        </button>
      )}
    </div>
  );
}
