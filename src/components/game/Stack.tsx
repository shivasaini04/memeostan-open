"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState, LawView, NewsItem, Side } from "@/lib/game/types";
import { api } from "./client";
import LawCard from "./LawCard";
import { QuickReply, Reactions } from "./Talk";
import { useLocalTime } from "./useLocalTime";
import { useSaver } from "./useSaver";
import WriteLaw from "./WriteLaw";
import YourLaw from "./YourLaw";

const LOW = 4; // fetch more when this few cards are left
const OFFER_AFTER = 3;

type Props = {
  state: GameState;
  justVoted: boolean;
  fresh: LawView[]; // just written by others
  onState: (s: GameState) => void;
  onOpen: (law: NewsItem["law"]) => void;
  onPosted: () => void;
};

/** Strangers' laws, one card at a time, and the citizen's own. */
export default function Stack({ state, justVoted, fresh, onState, onOpen, onPosted }: Props) {
  const me = state.me!;
  const [cards, setCards] = useState<LawView[]>([]);
  const [end, setEnd] = useState(false);
  const [failed, setFailed] = useState(false);
  const [judged, setJudged] = useState(0);
  const [writing, setWriting] = useState(false);
  const seen = useRef(new Set<string>());
  const loading = useRef(false);

  const change = useCallback((id: string, to: Partial<LawView>) => {
    setCards((all) => all.map((law) => (law.id === id ? { ...law, ...to } : law)));
  }, []);
  // Others may have judged it since it was fetched; the saved count is the true one.
  const { save, note } = useSaver(useCallback(({ id, judged, obey, replies, top }: LawView) => change(id, { judged, obey, replies, top }), [change]));

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const skip = [...seen.current].slice(-50).join(",");
      const { laws } = await api<{ laws: LawView[] }>(`/api/game/stack?skip=${skip}`);
      const more = laws.filter((l) => !seen.current.has(l.id));
      more.forEach((l) => seen.current.add(l.id));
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

  // A new law needs its first judges now: it comes right after the card on the screen.
  useEffect(() => {
    const more = fresh.filter((l) => !seen.current.has(l.id));
    if (!more.length) return;
    more.forEach((l) => seen.current.add(l.id));
    setCards(([first, ...rest]) => (first ? [first, ...more, ...rest] : more));
  }, [fresh]);

  function judge(side: Side) {
    const [law] = cards;
    save(law.id, side);
    setJudged((n) => n + 1);
    change(law.id, { side, judged: law.judged + 1, obey: law.obey + (side === "obey" ? 1 : 0) });
  }

  const card = cards[0];
  const canWrite = !me.isRuler && !state.myLaw && (Math.max(judged, me.judged) >= OFFER_AFTER || (end && !card));

  // On a short screen, bring each new card into view.
  const section = useRef<HTMLElement>(null);
  const current = card?.id;
  const follow = justVoted || judged > 0;
  useEffect(() => {
    if (current && follow) section.current?.scrollIntoView({ block: "nearest" });
  }, [current, follow]);

  function posted(next: GameState) {
    setWriting(false);
    onState(next);
    onPosted();
    section.current?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <section ref={section} className="column stack" aria-label="Laws to judge">
        {card ? (
          <LawCard key={card.id} law={card} anywhere focus={judged > 0} onJudge={judge} onNext={() => setCards((all) => all.slice(1))} onReported={() => setCards((all) => all.slice(1))}>
            <Reactions law={card} onChange={(to) => change(card.id, to)} />
            <QuickReply law={card} onChange={(to) => change(card.id, to)} onAll={() => onOpen({ id: card.id, text: card.text, mine: false })} />
          </LawCard>
        ) : failed ? (
          <div className="card"><p role="alert">The next laws did not load. Trying again…</p></div>
        ) : end ? (
          <End state={state} />
        ) : (
          <div className="card"><p role="status">Fetching laws…</p></div>
        )}
        {note && <p className="note" role="status">{note}</p>}
      </section>
      {canWrite && (writing ? <WriteLaw me={me} onState={posted} onSkip={() => setWriting(false)} /> : (
        <button className="slim purple" onClick={() => setWriting(true)}><strong>Want the throne?</strong> Write your law</button>
      ))}
      {state.myLaw && <YourLaw state={state} law={state.myLaw} onOpen={onOpen} />}
    </>
  );
}

/** Nothing left to judge: what there is to do, or to come back for. */
function End({ state: { me, myLaw, ruler, nextLawAt } }: { state: GameState }) {
  const when = useLocalTime(nextLawAt);
  return (
    <div className="card">
      <p role="status"><strong>You have judged every law.</strong> New ones appear here as people write them.</p>
      <p>
        {me!.isRuler
          ? `Come back after ${when} to see if you still rule.`
          : !myLaw
            ? "Think you can do better? Write a law that beats them."
            : `Come back after ${when} to see ${ruler ? `if ${ruler.name} fell, and who rules` : "who takes the throne"}.`}
      </p>
    </div>
  );
}
