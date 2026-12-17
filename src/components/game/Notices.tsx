"use client";

import { useEffect, useState } from "react";
import type { NewsItem } from "@/lib/game/types";
import Face from "./Face";

const SHOW_MS = 4500;

/** News from others, or a plain message from the game itself. */
export type Notice = NewsItem | { id: string; kind: "note"; text: string };

const topic = (n: Notice) => (n.kind === "note" ? n.id : `${n.kind} ${n.law.id}`);

/** One line for everything of one kind that came in together. */
function line(group: Notice[]): string {
  const [first] = group;
  const n = group.length;
  if (first.kind === "note") return first.text;
  if (first.kind === "verdict") {
    const obey = group.filter((g) => g.kind === "verdict" && g.side === "obey").length;
    if (n > 1) return `${n} new verdicts on your law: ${obey === n ? "all obey" : obey ? `${obey} obey, ${n - obey} rebel` : "all rebel"}`;
    return obey ? "A stranger would obey your law" : "A stranger rebelled against your law";
  }
  const name = first.who!.name;
  if (first.kind === "reaction") {
    const emojis = [...new Set(group.map((g) => (g.kind === "reaction" ? g.emoji : "")))].join(" ");
    return n > 1 ? `${name} and ${n - 1} more sent ${emojis}` : `${name} sent ${emojis}`;
  }
  if (n > 1) return first.law.mine ? `${n} new replies to your law` : `${n} new replies where you replied`;
  return `${name} ${first.law.mine ? "replied" : "replied after you"}: “${first.text}”`;
}

type Props = { waiting: Notice[]; onTake: (taken: Notice[]) => void; onOpen: (law: NewsItem["law"]) => void };

/** Drops in at the top of the screen, one at a time, wherever the reader has scrolled. */
export default function Notices({ waiting, onTake, onOpen }: Props) {
  const [shown, setShown] = useState<Notice[] | null>(null);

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
          className="notice"
          onClick={() => {
            setShown(null);
            if (first.kind !== "note") onOpen(first.law);
          }}
        >
          {first.kind !== "note" && first.who && <Face face={first.who.face} size={32} />}
          <span>{line(shown)}</span>
        </button>
      )}
    </div>
  );
}
