"use client";

import { useCallback, useEffect, useState } from "react";
import type { GameState, MemeView } from "@/lib/game/types";
import { api } from "./client";
import RulerCard from "./RulerCard";
import NewsCard from "./NewsCard";
import RaceCard from "./RaceCard";
import LawCard from "./LawCard";
import DecreeForm from "./DecreeForm";
import PostBox from "./PostBox";
import VerdictCard from "./VerdictCard";
import Feed from "./Feed";

const POLL_MS = 20_000;

export default function Game({ initial }: { initial: GameState | null }) {
  const [state, setState] = useState(initial);
  const [loadError, setLoadError] = useState("");
  const [verdict, setVerdict] = useState<{ meme: MemeView; moved: boolean } | null>(null);
  // Starts at server time so the first client render matches the HTML.
  const [now, setNow] = useState(initial?.now ?? 0);
  const [skew, setSkew] = useState(0);

  // A slow poll must never overwrite the newer answer of a write.
  const apply = useCallback((next: GameState) => {
    setSkew(next.now - Date.now());
    setState(prev => (prev && next.now < prev.now ? prev : next));
  }, []);

  const refresh = useCallback(async () => {
    try {
      apply(await api<GameState>("/api/game"));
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
        {me ? (
          <p className="who">
            <span className="who-name">{me.name}</span>
            {me.streak > 0 && <span> · {me.streak}-day streak</span>}
          </p>
        ) : (
          <p className="who">Best meme takes the throne</p>
        )}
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
                <RulerCard state={state} now={now} />
                <LawCard state={state} now={now} />
                {me?.isRuler && <DecreeForm nextLaw={state.nextLaw} rulerName={state.reign?.rulerName ?? ""} onState={apply} />}
                <PostBox
                  onPosted={(next, meme, moved) => {
                    apply(next);
                    setVerdict({ meme, moved });
                  }}
                />
                {verdict && <VerdictCard key={verdict.meme.id} {...verdict} />}
                <RaceCard race={state.race} now={now} />
                <NewsCard news={state.news} />
              </div>
              <Feed memes={state.memes} now={now} today={state.law.text} onState={apply} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
