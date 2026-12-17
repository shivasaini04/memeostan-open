"use client";

import { useEffect, useState } from "react";
import type { Side, TopicView } from "@/lib/game/types";
import { api } from "./client";

type Props = { onStart: (topic: TopicView, side: Side) => void };
const SIDES = ["obey", "rebel"] as const;

/** Today's topics. One tap on a side leads straight to someone on the other one. */
export default function Pick({ onStart }: Props) {
  const [topics, setTopics] = useState<TopicView[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ topics: TopicView[] }>("/api/game/topics").then((r) => setTopics(r.topics)).catch((err: Error) => setError(err.message));
  }, []);

  return (
    <section className="card pick" aria-labelledby="pick-title">
      <h2 id="pick-title">Pick a fight</h2>
      {error ? <p className="error" role="alert">{error}</p> : !topics && <p role="status">Fetching topics…</p>}
      <ul>
        {topics?.map((topic) => (
          <li key={topic.id}>
            <p><strong>{topic.law}</strong></p>
            <div className="sides">
              {SIDES.map((side) => {
                const waiting = topic.waiting[side === "obey" ? "rebel" : "obey"];
                return (
                  <button key={side} className={`choice small-choice ${side}`} disabled={!!topic.side && topic.side !== side} onClick={() => onStart(topic, side)}>
                    {side}
                    {waiting > 0 && topic.side !== (side === "obey" ? "rebel" : "obey") && <span>{waiting} {side === "obey" ? "rebel" : "loyalist"}{waiting > 1 && "s"} waiting</span>}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
