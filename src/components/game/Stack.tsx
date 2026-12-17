"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState, LawView, Side } from "@/lib/game/types";
import { api } from "./client";
import LawCard from "./LawCard";
import Replies from "./Replies";
import Sheet from "./Sheet";
import { useSaver } from "./useSaver";
import WriteLaw from "./WriteLaw";
import YourLaw from "./YourLaw";

const LOW = 4; // fetch more when this few cards are left
const SHOW_MS = 1600; // how long a result stays before the next card
const OFFER_AFTER = 3;

type Props = { state: GameState; justVoted: boolean; onState: (s: GameState) => void };

/** Strangers' laws, one card at a time, and the citizen's own. */
export default function Stack({ state, justVoted, onState }: Props) {
  const me = state.me!;
  const [cards, setCards] = useState<LawView[]>([]);
  const [end, setEnd] = useState(false);
  const [failed, setFailed] = useState(false);
  const [judged, setJudged] = useState(0);
  const [writing, setWriting] = useState<"no" | "offered" | "open" | "skipped">("no");
  const [replying, setReplying] = useState(false);
  const { save, note } = useSaver();
  const seen = useRef(new Set<string>());
  const loading = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [byKeyboard, setByKeyboard] = useState(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const skip = [...seen.current].slice(-50).join(",");
      const { laws } = await api<{ laws: LawView[] }>(`/api/game/stack?skip=${skip}`);
      const fresh = laws.filter((l) => !seen.current.has(l.id));
      fresh.forEach((l) => seen.current.add(l.id));
      setCards((all) => [...all, ...fresh]);
      setEnd(!fresh.length);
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

  useEffect(() => () => clearTimeout(timer.current), []);

  const canWrite = !me.isRuler && !state.myLaw;

  function next(keyboard = byKeyboard) {
    clearTimeout(timer.current);
    setByKeyboard(keyboard);
    setReplying(false);
    setCards((all) => all.slice(1));
    if (canWrite && writing === "no" && judged >= OFFER_AFTER) setWriting("offered");
  }

  function judge(side: Side, keyboard: boolean) {
    const [law] = cards;
    save(law.id, side);
    setJudged((n) => n + 1);
    setByKeyboard(keyboard);
    setCards(([first, ...rest]) => [{ ...first, side, judged: first.judged + 1, obey: first.obey + (side === "obey" ? 1 : 0) }, ...rest]);
    clearTimeout(timer.current);
  }

  const card = cards[0];
  const offered = canWrite && writing === "offered";

  // The next card comes by itself, unless the reader stops it or prefers stillness.
  const shown = card?.side ? card.id : null;
  useEffect(() => {
    if (!shown || replying || byKeyboard || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timer.current = setTimeout(() => nextRef.current(), SHOW_MS);
    return () => clearTimeout(timer.current);
  }, [shown, replying, byKeyboard]);
  // On a short screen, bring each new card into view; not while they write their law below.
  const section = useRef<HTMLElement>(null);
  const current = card?.id;
  const follow = (justVoted || judged > 0) && writing !== "open";
  useEffect(() => {
    if (current && follow) section.current?.scrollIntoView({ block: "nearest" });
  }, [current, follow]);

  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });

  const form = <WriteLaw me={me} focus={byKeyboard || writing === "open"} onState={onState} onSkip={() => setWriting("skipped")} />;
  return (
    <>
      <section ref={section} className="column stack" aria-label="Laws to judge">
        {offered ? (
          form
        ) : card ? (
          <LawCard key={card.id} law={card} focus={byKeyboard && judged > 0} onJudge={judge} onReported={() => next()}>
            <button className="btn plain" onClick={() => setReplying(true)}>Replies ({card.replies})</button>
            <button className="btn grow" autoFocus={byKeyboard} onClick={(e) => next(e.detail === 0)}>Next</button>
          </LawCard>
        ) : failed ? (
          <div className="card"><p role="alert">The next laws did not load. Trying again…</p></div>
        ) : end ? (
          <div className="card"><p role="status"><strong>You have judged every law.</strong> Come back later for new ones.</p></div>
        ) : (
          <div className="card"><p role="status">Fetching laws…</p></div>
        )}
        {note && <p className="note" role="status">{note}</p>}
      </section>
      {replying && card && (
        <Sheet title="Replies" onClose={() => setReplying(false)}>
          <p><strong>{card.text}</strong></p>
          <Replies lawId={card.id} onCount={(replies) => setCards(([first, ...rest]) => [{ ...first, replies }, ...rest])} />
        </Sheet>
      )}
      {state.myLaw && <YourLaw law={state.myLaw} face={me.face} />}
      {canWrite && !offered && (writing === "open" ? form : (
        <button className="btn plain" onClick={() => setWriting("open")}>Want the throne? Write your law</button>
      ))}
    </>
  );
}
