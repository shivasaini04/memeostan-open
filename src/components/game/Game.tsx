"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameState, LawView, NewsItem } from "@/lib/game/types";
import { api } from "./client";
import CrownCard from "./CrownCard";
import CitizenSheet from "./CitizenSheet";
import Face from "./Face";
import Notices, { type Notice } from "./Notices";
import Replies from "./Replies";
import RulerCard from "./RulerCard";
import Sheet from "./Sheet";
import Stack from "./Stack";
import { LawStatus } from "./YourLaw";
import { useNews } from "./useNews";
import VoteCard from "./VoteCard";

const POLL_MS = 30_000; // the votes and the ranking; what concerns the viewer comes through useNews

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

  const [justVoted, setJustVoted] = useState(false);
  const voted = (next: GameState) => {
    setJustVoted(true);
    commit(next);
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

  const [notices, setNotices] = useState<Notice[]>([]);
  const [fresh, setFresh] = useState<LawView[]>([]);
  const [open, setOpen] = useState<NewsItem["law"] | null>(null);
  useNews(!!state?.me, initial?.now ?? 0, (news) => {
    if (news.fresh.length) setFresh(news.fresh);
    if (!news.items.length) return;
    setNotices((all) => [...all, ...news.items]);
    if (news.items.some((item) => item.law.mine)) void refresh();
  });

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
        {me && (
          <button className="who" onClick={() => setShowMe(true)} aria-label={`You are ${me.name}. Change your face or name`}>
            <span>{me.name}</span>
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
            <VoteCard state={state} now={now} onState={voted} />
            {state.split && <Stack key={`stack ${state.law.day}`} state={state} justVoted={justVoted} fresh={fresh} onState={commit} onOpen={setOpen} onPosted={() => setNotices((all) => [{ id: "posted", kind: "note", text: "Your law is out there. It goes to the front of everyone’s stack." }, ...all])} />}
            <RulerCard {...state} />
          </>
        )}
      </main>
      <Notices waiting={notices} onTake={(taken) => setNotices((all) => all.filter((n) => !taken.includes(n)))} onOpen={setOpen} />
      {open && (
        <Sheet title={open.mine ? "Your law" : "Replies"} onClose={() => setOpen(null)}>
          <p><strong>{open.text}</strong></p>
          {open.id === state?.myLaw?.id && <LawStatus law={state.myLaw} />}
          <Replies key={open.id} lawId={open.id} />
        </Sheet>
      )}
      {showMe && me && <CitizenSheet me={me} onState={commit} onClose={() => setShowMe(false)} />}
    </>
  );
}
