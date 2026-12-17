"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Card, Seat } from "@/lib/game/types";
import { api } from "./client";
import DuelCard from "./DuelCard";
import FightCard from "./FightCard";
import { useSaver } from "./useSaver";

const LOW = 3; // fetch more when this few cards are left

type Props = {
  hidden: boolean; // the viewer is doing something else
  fresh: number; // changes when something new is at the front of the queue
  onJudged: () => void;
  onNext: () => void;
  end: React.ReactNode; // what to do when everything is judged
};

/** What others said, one card at a time. */
export default function Judge({ hidden, fresh, onJudged, onNext, end: atEnd }: Props) {
  const [cards, setCards] = useState<Card[]>([]);
  const [end, setEnd] = useState(false);
  const [failed, setFailed] = useState(false);
  const [judged, setJudged] = useState(0);
  const held = useRef<Card[]>([]);
  const done = useRef<string[]>([]);
  const loading = useRef(false);
  useEffect(() => {
    held.current = cards;
  });

  const change = useCallback((id: string, to: Partial<Card>) => {
    setCards((all) => all.map((c) => (c.id === id ? ({ ...c, ...to } as Card) : c)));
  }, []);
  const { save, note } = useSaver(useCallback((card: Card) => {
    // Only what the verdict brought: the viewer may have reacted in the meantime.
    const { reaction: _, ...told } = card;
    change(card.id, told);
  }, [change]));

  /** Adds cards, or with `renew` replaces all but the one on the screen. */
  const load = useCallback(async (renew: boolean) => {
    if (loading.current) return;
    loading.current = true;
    const keep = renew ? held.current.slice(0, 1) : held.current;
    try {
      // In the order they were shown, so that the same line does not come back too soon.
      const last = done.current.slice(-20);
      const skip = [...last.filter((id) => !keep.some((c) => c.id === id)), ...keep.map((c) => c.id)];
      const { cards: more } = await api<{ cards: Card[] }>(`/api/game/stack?skip=${skip.join(",")}`);
      setCards((all) => {
        const stay = renew ? all.slice(0, 1) : all;
        return [...stay, ...more.filter((c) => !done.current.includes(c.id) && !stay.some((x) => x.id === c.id))];
      });
      setEnd(!more.length);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      loading.current = false;
    }
  }, []);

  useEffect(() => {
    if (cards.length <= LOW && !end && !failed) void load(false);
  }, [cards.length, end, failed, load]);
  useEffect(() => {
    if (fresh) void load(true);
  }, [fresh, load]);
  // At the end, or after a failed load, look again now and then.
  useEffect(() => {
    if (!end && !failed) return;
    const again = setInterval(() => document.visibilityState === "visible" && void load(false), failed ? 4000 : 30_000);
    return () => clearInterval(again);
  }, [end, failed, load]);

  // Who comes back from writing wants the next pair, not the one they have judged.
  useEffect(() => {
    if (hidden) setCards((all) => (all[0]?.pick ? all.slice(1) : all));
  }, [hidden]);

  const section = useRef<HTMLElement>(null);
  const card = cards[0];
  const current = card?.id;
  useEffect(() => {
    if (current && judged) section.current?.scrollIntoView({ block: "start" });
  }, [current, judged]);

  function pick(seat: Seat) {
    done.current.push(card.id);
    save(card.id, seat);
    change(card.id, { pick: seat });
    onJudged();
  }
  function next() {
    setJudged((n) => n + 1);
    setCards((all) => all.slice(1));
    onNext();
  }
  function reported() {
    done.current.push(card.id);
    next();
  }

  const common = { focus: judged > 0, onPick: pick, onNext: next, onReported: reported };
  return (
    <section ref={section} className="column stack" aria-label="Judge">
      {card?.kind === "duel" ? (
        <DuelCard key={card.id} duel={card} anywhere {...common} onChange={(to) => change(card.id, to)} />
      ) : card ? (
        <FightCard key={card.id} fight={card} {...common} onChange={(to) => change(card.id, to)} />
      ) : failed ? (
        <div className="card"><p role="alert">The next comebacks did not load. Trying again…</p></div>
      ) : end ? (
        atEnd
      ) : (
        <div className="card"><p role="status">Fetching comebacks…</p></div>
      )}
      {note && <p className="note" role="status">{note}</p>}
    </section>
  );
}
