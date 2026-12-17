"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { STATE_POLL_MS } from "@/lib/game/timing";
import { HELP, type FightView, type GameState, type Live, type NewsItem, type Side } from "@/lib/game/types";
import Choose from "./Choose";
import { api, buzz, post } from "./client";
import DuelSheet from "./DuelSheet";
import CrownCard from "./CrownCard";
import CitizenSheet from "./CitizenSheet";
import Face from "./Face";
import Fight from "./Fight";
import Judge from "./Judge";
import { Asked, Offer } from "./LiveOffer";
import Notices from "./Notices";
import RulerCard from "./RulerCard";
import TheEnd from "./TheEnd";
import { useNews } from "./useNews";
import VoteCard from "./VoteCard";
import Write from "./Write";
import Yours, { ownOf, Queue } from "./Yours";

/** The one thing in the middle of the screen, once the viewer has voted. */
type View = { at: "write"; law: string; side: Side } | { at: "fight" } | { at: "judge" } | { at: "choose" };

/** On arrival: the live argument they are in, else today's line if they have not answered it, else judging. */
function firstView({ fight, me, laws }: GameState): View {
  if (fight) return { at: "fight" };
  return laws[0].mine ? { at: "judge" } : { at: "write", law: laws[0].id, side: me?.vote ?? "obey" };
}

/** Only which kind of place the visitor came from, for the daily count. Never the address. */
function cameFrom(): "x" | "other" | "direct" {
  try {
    const host = new URL(document.referrer).hostname;
    if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(host)) return "x";
    return host === location.hostname ? "direct" : "other";
  } catch {
    return "direct"; // no referrer
  }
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
    go({ at: "write", law: next.laws[0].id, side: next.me!.vote! });
  };

  const refresh = useCallback(async () => {
    // A poll from before a vote does not know about it, so its answer is dropped.
    const before = writes.current;
    try {
      const next = await api<GameState>(`/api/game?from=${cameFrom()}`);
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
  const showing = useRef(view);
  useEffect(() => {
    showing.current = view;
  });
  useEffect(() => {
    if (playing) setChosen((was) => (was?.day === day ? was : { day, view: firstView(latest.current!) }));
  }, [playing, day]);

  const [fight, setFight] = useState<FightView | null>(initial?.fight ?? null);
  /** The argument as it is now; an answer that was overtaken by a newer one is dropped. */
  const onFight = useCallback((next: FightView) => {
    setFight((was) => (was && was.id === next.id && was.v > next.v ? was : next));
  }, []);
  const before = useRef<{ view: View; top: number } | null>(null); // what the viewer was doing
  const startFight = useCallback((next: FightView) => {
    before.current = showing.current && showing.current.at !== "fight" ? { view: showing.current, top: window.scrollY } : null;
    onFight(next);
    setLive(undefined);
    setChosen({ day: latest.current?.law.day ?? "", view: { at: "fight" } });
    buzz([30, 50, 30]);
    window.scrollTo({ top: 0 });
  }, [onFight]);

  const [notices, setNotices] = useState<NewsItem[]>([]);
  const [fresh, setFresh] = useState(0);
  const [live, setLive] = useState<Live | null | undefined>(undefined); // undefined: not asked yet
  const offered = useRef("");
  const [duel, setDuel] = useState("");
  useNews(!!state?.me, initial?.now ?? 0, offered, (news) => {
    setState((was) => (was && was.judging !== news.judging ? { ...was, judging: news.judging } : was));
    if (news.fresh) setFresh((n) => n + 1);
    if (news.live?.kind === "open" && view && view.at !== "fight") {
      void post<{ fight: FightView }>("/api/game/live", { id: news.live.id }).then((r) => r.fight.status === "open" && startFight(r.fight)).catch(() => {});
    } else setLive(news.live);
    if (!news.items.length) return;
    setNotices((all) => [...all, ...news.items]);
    void refresh();
  });

  const gone = useRef("");
  /** Over before both have written: no winner, and the viewer goes on with what they were doing. */
  const onArgued = (next: FightView, iLeft = false) => {
    if (next.status !== "over" || next.lines.length > 1) return onFight(next);
    if (gone.current === next.id) return; // a late answer
    gone.current = next.id;
    const them = next[next.mine === "a" ? "b" : "a"];
    const text = iLeft ? "You left. No winner." : next.end === "silence" && next.turn === next.mine ? "Time ran out. No winner." : `${them.name} had to go. No winner.`;
    setNotices((all) => [...all, { id: `gone:${next.id}`, kind: "note", about: next.id, who: them, text }]);
    setFight(null);
    const back = before.current ?? { view: firstView({ ...latest.current!, fight: null }), top: 0 };
    setChosen({ day, view: back.view });
    requestAnimationFrame(() => window.scrollTo({ top: back.top, behavior: "instant" }));
  };

  /** Counts a verdict for the viewer's own latest comeback at once; the server does the same. */
  const promoted = useRef(false);
  const onJudged = () => {
    const own = ownOf(latest.current!.laws).find((c) => c.helped < HELP);
    if (!own) return;
    if (own.helped + 1 === HELP) promoted.current = true;
    writes.current++;
    setState((was) => was && { ...was, laws: was.laws.map((l) => (l.mine?.id === own.id ? { ...l, mine: { ...l.mine, helped: l.mine.helped + 1 } } : l)) });
  };
  const unanswered = (state?.laws ?? []).filter((l) => !l.mine); // lines the viewer has not answered
  const choose = () => {
    promoted.current = false;
    if (unanswered[0]?.id === "law") go({ at: "write", law: "law", side: state!.me?.vote ?? "obey" });
    else go({ at: "choose" });
  };
  const onNext = () => {
    if (!promoted.current) return;
    if (unanswered.length) choose();
    promoted.current = false;
  };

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
  const main = view?.at === "write" && view.law === "law";
  const writing = view?.at === "write" ? state?.laws.find((l) => l.id === view.law) : undefined;

  // First the law, then the line to beat; after that it makes room and goes below.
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
            {view?.at === "write" && writing && (
              <>
                {!main && <p className="topic">{writing.law} <strong className={`side ${view.side}`}>You {view.side}.</strong></p>}
                <Write
                  key={`${writing.id} ${view.side}`}
                  law={writing}
                  side={view.side}
                  day={day}
                  onState={(next) => {
                    commit(next);
                    go({ at: "judge" });
                  }}
                />
                <button className="link" onClick={() => go({ at: "judge" })}>Not now. Judge what others said</button>
              </>
            )}
            {view?.at === "fight" && fight && <Fight fight={fight} now={now} onFight={onArgued} onJudge={() => go({ at: "judge" })} />}
            {view?.at === "choose" && unanswered.length > 0 && (
              <>
                <Choose laws={unanswered} onSide={(law, side) => go({ at: "write", law: law.id, side })} />
                <button className="link" onClick={() => go({ at: "judge" })}>Keep judging</button>
              </>
            )}
            {view && (
              // Stays when the viewer looks elsewhere: the next cards are ready, and verdicts still get saved.
              <div className="column judging" hidden={view.at !== "judge"}>
                <Queue {...state} />
                <Judge
                  hidden={view.at !== "judge"}
                  fresh={fresh}
                  onJudged={onJudged}
                  onNext={onNext}
                  end={<TheEnd state={state} onWrite={unanswered.length ? choose : null} />}
                />
                {unanswered.length > 0 && <button className="slim purple" onClick={choose}><strong>{unanswered[0].id === "law" ? "Write your comeback" : "Beat another line"}</strong></button>}
              </div>
            )}
            {view && view.at !== "fight" && <Offer live={live} offered={offered} inPage={view.at === "write"} onOpen={startFight} />}
            {view && view.at !== "fight" && view.at !== "write" && <Yours {...state} onDuel={setDuel} />}
            {!atTop && vote}
            {(!view || view.at === "judge") && <RulerCard {...state} />}
          </>
        )}
      </main>
      {view && view.at !== "fight" && <Asked live={live} onOpen={startFight} />}
      <Notices
        waiting={notices}
        onTake={(taken) => setNotices((all) => all.filter((n) => !taken.includes(n)))}
        onOpen={(id) => (id ? setDuel(id) : document.querySelector(".yours")?.scrollIntoView({ block: "center" }))}
      />
      {duel && <DuelSheet key={duel} id={duel} onClose={() => setDuel("")} />}
      {showMe && me && <CitizenSheet me={me} onState={commit} onClose={() => setShowMe(false)} />}
    </>
  );
}
