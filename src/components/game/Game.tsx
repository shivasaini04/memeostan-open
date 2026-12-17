"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STATE_POLL_MS } from "@/lib/game/timing";
import type { FightView, GameState, NewsItem, Side } from "@/lib/game/types";
import { api } from "./client";
import CrownCard from "./CrownCard";
import CitizenSheet from "./CitizenSheet";
import Face from "./Face";
import Fight from "./Fight";
import Judge from "./Judge";
import Mine from "./Mine";
import Notices from "./Notices";
import Pick from "./Pick";
import RulerCard from "./RulerCard";
import Start from "./Start";
import { useNews } from "./useNews";
import VoteCard from "./VoteCard";

/** The one thing in the middle of the screen, once the viewer has voted. */
type View = { at: "start"; topic: string; law?: string; side: Side } | { at: "fight"; id: string } | { at: "judge" } | { at: "pick" };

/** On arrival: answer whoever waits for it, else take a side on today's law, else judge. */
function firstView({ fights, me, law }: GameState): View {
  const turn = fights.find((f) => f.status === "open" && f.turn === f.mine);
  if (turn) return { at: "fight", id: turn.id };
  if (!fights.length && (me?.vote || law.mine)) return { at: "start", topic: "law", side: me?.vote ?? "obey" };
  return { at: "judge" };
}

export default function Game({ initial }: { initial: GameState | null }) {
  const [state, setState] = useState(initial);
  const [loadError, setLoadError] = useState("");
  // Starts at server time so the first client render matches the HTML.
  const [now, setNow] = useState(initial?.now ?? 0);
  const [skew, setSkew] = useState(0);
  const [showMe, setShowMe] = useState(false);

  const writes = useRef(0);

  const apply = useCallback((next: GameState) => {
    setSkew(next.now - Date.now());
    setState(prev => (prev && next.now < prev.now ? prev : next));
  }, []);

  const commit = useCallback((next: GameState) => {
    writes.current++;
    apply(next);
  }, [apply]);

  const voted = (next: GameState) => {
    commit(next);
    go({ at: "start", topic: "law", side: next.me!.vote! });
  };

  const refresh = useCallback(async () => {
    // A poll from before a vote does not know about it, so its answer is dropped.
    const before = writes.current;
    try {
      const next = await api<GameState>("/api/game");
      if (before === writes.current) apply(next);
      setLoadError("");
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [apply]);

  const [chosen, setChosen] = useState<{ day: string; view: View } | null>(null);
  const day = state?.law.day ?? "";
  const go = (view: View) => {
    setChosen({ day, view });
    // A ruler has the crown above it.
    const crown = document.querySelector<HTMLElement>(".crown");
    window.scrollTo({ top: crown ? crown.offsetTop + crown.offsetHeight + 10 : 0 });
  };
  // What is on the screen only changes when the viewer moves on, or with a new day.
  const playing = !!state?.split;
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const view = !playing ? null : chosen?.day === day ? chosen.view : firstView(state);
  useEffect(() => {
    if (playing) setChosen((was) => (was?.day === day ? was : { day, view: firstView(latest.current!) }));
  }, [playing, day]);

  const seen = useRef(new Map<string, FightView>()); // as they were last on the screen
  /** An argument as it is now; an answer that was overtaken by a newer one is dropped. */
  const onFight = useCallback((fight: FightView) => {
    writes.current++;
    seen.current.set(fight.id, fight);
    const was = latest.current?.fights.find((f) => f.id === fight.id);
    if (fight.status === "over" && was && was.status !== "over") void refresh(); // it may have brought a title
    setState((was) => {
      if (!was) return was;
      const before = was.fights.find((f) => f.id === fight.id);
      if (before && before.v > fight.v) return was;
      return { ...was, fights: before ? was.fights.map((f) => (f === before ? fight : f)) : [fight, ...was.fights] };
    });
  }, [refresh]);

  /** Today's arguments open here, older ones on their own page. */
  const open = ({ fight, kind }: NewsItem) => {
    if (playing && state.fights.some((f) => f.id === fight)) go({ at: "fight", id: fight });
    else if (kind !== "left") window.location.assign(`/a/${fight}`);
  };

  const [notices, setNotices] = useState<NewsItem[]>([]);
  const [fresh, setFresh] = useState<FightView[]>([]);
  useNews(!!state?.me, initial?.now ?? 0, (news) => {
    if (news.fresh.length) setFresh(news.fresh);
    if (!news.items.length) return;
    // What happens in the argument on the screen is seen there.
    const here = view?.at === "fight" ? view.id : "";
    const known = ({ fight, kind, text }: NewsItem) => {
      if (kind === "reaction" || kind === "result") return false;
      const last = seen.current.get(fight);
      return fight === here || (kind === "answer" ? !!last?.lines.some((l) => l.text === text) : last?.status === "over");
    };
    setNotices((all) => [...all, ...news.items.filter((item) => !known(item))]);
    void refresh();
  });

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    poll();
    const timer = setInterval(poll, STATE_POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh]);

  useEffect(() => {
    const tick = () => setNow(Date.now() + skew);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [skew]);

  // Fetch the new law as soon as the countdown ends.
  const due = !!state && now >= state.nextLawAt;
  useEffect(() => {
    if (due) void refresh();
  }, [due, refresh]);

  const me = state?.me;
  const main = view?.at === "start" && view.topic === "law";

  // First the law, then who argues about it; after that it makes room and goes below.
  const atTop = !view || main;
  const vote = state && <VoteCard key="vote" state={state} now={now} reveal={main} onState={voted} />;

  return (
    <>
      <header className="top">
        <p className="brand">Memeostan</p>
        {me && (
          <button className="who" onClick={() => setShowMe(true)} aria-label={`You are ${me.name}. Change your face or name`}>
            <span>{me.name}{(me.vote || me.isRuler) && <><br /><em>{me.title}</em></>}</span>
            <Face face={me.face} size={40} />
          </button>
        )}
        <a className="help-link" href="/help">Help</a>
      </header>

      <main className="page column">
        {!state ? (
          <section className="card">
            {loadError ? (
              <>
                <p className="error" role="alert">{loadError}</p>
                <button className="btn" onClick={() => void refresh()}>Try again</button>
              </>
            ) : (
              <p role="status">Loading the nation…</p>
            )}
          </section>
        ) : (
          <>
            {loadError && <p className="error" role="alert">{loadError} Showing the last news we got.</p>}
            {me?.isRuler ? (
              <CrownCard key={`crown ${state.law.day}`} state={state} onState={commit} />
            ) : (
              state.yesterday && !state.split && (
                <p className="card yesterday"><span><strong>Yesterday:</strong> {state.yesterday}</span></p>
              )
            )}
            {atTop && vote}
            {view?.at === "start" && (
              <>
                {!main && <p className="topic side-topic">{view.law} <strong className={`side ${view.side}`}>You {view.side}.</strong></p>}
                <Start
                  key={`${view.topic} ${view.side}`}
                  topic={view.topic}
                  side={view.side}
                  onFight={(fight) => {
                    onFight(fight);
                    go({ at: "fight", id: fight.id });
                  }}
                />
                <button className="link" onClick={() => go({ at: "judge" })}>Not now. Judge other people’s arguments</button>
              </>
            )}
            {view?.at === "fight" && (
              <Fight key={view.id} id={view.id} fight={state.fights.find((f) => f.id === view.id)} onFight={onFight} onJudge={() => go({ at: "judge" })} onPick={() => go({ at: "pick" })} />
            )}
            {/* Stays when the viewer looks elsewhere: the next cards are ready, and verdicts still get saved. */}
            {view && <div hidden={view.at !== "judge"}><Judge fresh={fresh} onPick={() => go({ at: "pick" })} /></div>}
            {view?.at === "pick" && <Pick onStart={({ id, law }, side) => go({ at: "start", topic: id, law, side })} />}
            {view && view.at !== "start" && (
              <>
                {view.at === "pick" && <button className="link" onClick={() => go({ at: "judge" })}>Judge other people’s arguments</button>}
                <Mine state={state} except={view.at === "fight" ? view.id : undefined} onOpen={(id) => go({ at: "fight", id })} />
              </>
            )}
            {!atTop && vote}
            {(!view || view.at === "judge") && <RulerCard {...state} />}
          </>
        )}
      </main>
      <Notices waiting={notices} onTake={(taken) => setNotices((all) => all.filter((n) => !taken.includes(n)))} onOpen={open} />
      {showMe && me && <CitizenSheet me={me} onState={commit} onClose={() => setShowMe(false)} />}
    </>
  );
}
