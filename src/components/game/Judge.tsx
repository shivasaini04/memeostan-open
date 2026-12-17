"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FightView, Seat } from "@/lib/game/types";
import { api } from "./client";
import JudgeCard from "./JudgeCard";
import { useSaver } from "./useSaver";

const LOW = 3; // fetch more when this few cards are left

/** Arguments of others, one card at a time. `fresh` are those that just ended. */
export default function Judge({ fresh, onPick }: { fresh: FightView[]; onPick: () => void }) {
  const [cards, setCards] = useState<FightView[]>([]);
  const [end, setEnd] = useState(false);
  const [failed, setFailed] = useState(false);
  const [judged, setJudged] = useState(0);
  const seen = useRef(new Set<string>());
  const loading = useRef(false);

  const change = useCallback((id: string, to: Partial<FightView>) => {
    setCards((all) => all.map((f) => (f.id === id ? { ...f, ...to } : f)));
  }, []);
  const { save, note } = useSaver(useCallback(({ id, score }: FightView) => change(id, { score }), [change]));

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const { fights } = await api<{ fights: FightView[] }>(`/api/game/stack?skip=${[...seen.current].slice(-50).join(",")}`);
      const more = fights.filter((f) => !seen.current.has(f.id));
      more.forEach((f) => seen.current.add(f.id));
      setCards((all) => [...all, ...more]);
      setEnd(!more.length);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    if (cards.length <= LOW && !end && !failed) void load();
  }, [cards.length, end, failed, load]);
  // At the end, or after a failed load, look again now and then.
  useEffect(() => {
    if (!end && !failed) return;
    const again = setInterval(() => document.visibilityState === "visible" && void load(), failed ? 4000 : 30_000);
    return () => clearInterval(again);
  }, [end, failed, load]);

  // Two people wait for this verdict: it comes right after the card on the screen.
  useEffect(() => {
    const more = fresh.filter((f) => !seen.current.has(f.id));
    if (!more.length) return;
    more.forEach((f) => seen.current.add(f.id));
    setCards(([first, ...rest]) => (first ? [first, ...more, ...rest] : more));
  }, [fresh]);

  const section = useRef<HTMLElement>(null);
  const card = cards[0];
  const current = card?.id;
  useEffect(() => {
    if (current && judged) section.current?.scrollIntoView({ block: "start" });
  }, [current, judged]);

  function judge(pick: Seat) {
    save(card.id, pick);
    change(card.id, { pick });
  }
  function next() {
    setJudged((n) => n + 1);
    setCards((all) => all.slice(1));
  }

  return (
    <section ref={section} className="column stack" aria-label="Arguments to judge">
      {card ? (
        <JudgeCard key={card.id} fight={card} anywhere focus={judged > 0} onPick={judge} onNext={next} onReported={next} onChange={(to) => change(card.id, to)} />
      ) : failed ? (
        <div className="card"><p role="alert">The next argument did not load. Trying again…</p></div>
      ) : end ? (
        <div className="card">
          <p role="status"><strong>You have judged every argument.</strong> New ones appear here as they end.</p>
          <button className="next" onClick={onPick}>Pick a fight</button>
        </div>
      ) : (
        <div className="card"><p role="status">Fetching arguments…</p></div>
      )}
      {card && <button className="slim purple" onClick={onPick}><strong>Pick another fight</strong></button>}
      {note && <p className="note" role="status">{note}</p>}
    </section>
  );
}
