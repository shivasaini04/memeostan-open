"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState } from "@/lib/game/types";
import { api } from "./client";
import CrownCard from "./CrownCard";
import Feed from "./Feed";
import PostBox from "./PostBox";
import RulerCard from "./RulerCard";
import VoteCard from "./VoteCard";

const POLL_MS = 20_000;

export default function Game({ initial }: { initial: GameState | null }) {
  const [state, setState] = useState(initial);
  const [loadError, setLoadError] = useState("");
  // Starts at server time so the first client render matches the HTML.
  const [now, setNow] = useState(initial?.now ?? 0);
  const [skew, setSkew] = useState(0);

  const writes = useRef(0);

  const apply = useCallback((next: GameState) => {
    setSkew(next.now - Date.now());
    setState(prev => (prev && next.now < prev.now ? prev : next));
  }, []);

  const commit = useCallback((next: GameState) => {
    writes.current++;
    apply(next);
  }, [apply]);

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

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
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

  return (
    <>
      <header className="top">
        <p className="brand">Memeostan</p>
        {me && <p className="who">{me.name}</p>}
        <a className="help-link" href="/help">Help</a>
      </header>

      <main className="page">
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
            <div className="columns">
              <div className="column">
                {me?.isRuler ? (
                  <CrownCard key={state.law.day} state={state} onState={commit} />
                ) : (
                  state.yesterday && <p className="card yesterday"><span><strong>Yesterday:</strong> {state.yesterday}</span></p>
                )}
                <VoteCard state={state} now={now} onState={commit} />
                {me && (me.vote ?? (me.wroteLaw && "obey")) && <PostBox side={me.vote ?? "obey"} onPosted={commit} />}
                <RulerCard {...state} />
              </div>
              <Feed memes={state.memes} now={now} today={state.law.text} onState={commit} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
