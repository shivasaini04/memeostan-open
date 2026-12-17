"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIVE_POLL_MS } from "@/lib/game/timing";
import type { FightView } from "@/lib/game/types";
import Bubbles, { sideOf } from "./Bubbles";
import { ApiError, buzz, post, shareFight } from "./client";
import ReportButton from "./ReportButton";
import ShareButton from "./ShareButton";
import SureButton from "./SureButton";
import Who from "./Who";

type Props = {
  id: string;
  fight: FightView | undefined; // as the page knows it
  onFight: (fight: FightView) => void;
  onJudge: () => void;
  onPick: () => void;
};

/** How it stands, once it is over. */
export function outcome({ end, score, mine }: FightView, them: string): { title: string; text: string } {
  const won = score?.winner === mine;
  if (end === "conceded") {
    return won
      ? { title: "You win this one", text: `${them} said so. That is a win for you.` }
      : { title: "How gracious", text: `You gave ${them} the win. The country bows to you.` };
  }
  if (end === "left") return { title: "It ended here", text: "No winner, no hard feelings." };
  if (end === "day") return { title: "Nobody answered", text: "The day ended first." };
  const { judged, forA, winner } = score!;
  if (!winner) return { title: "The country is judging", text: judged ? `${judged} of at least 3 judges so far.` : "It takes 3 judges. You get a notice." };
  const votes = winner === "a" ? forA : judged - forA;
  return won
    ? { title: "You won", text: `${votes} of ${judged} judges picked you.` }
    : { title: `${them} won`, text: `${votes} of ${judged} judges. Win the next one.` };
}

/** One of the viewer's own arguments, live while both are there. */
export default function Fight({ id, fight, onFight, onJudge, onPick }: Props) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState("");
  const [error, setError] = useState("");
  const [gone, setGone] = useState("");
  const typedAt = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const over = fight?.status === "over";

  const tell = useRef(onFight);
  useEffect(() => {
    tell.current = onFight;
  });
  const ask = useCallback(async () => {
    try {
      tell.current((await post<{ fight: FightView }>("/api/game/live", { id, typing: Date.now() - typedAt.current < 2500 })).fight);
      setGone("");
    } catch (err) {
      const { status, message } = err as ApiError;
      if (status === 404 || status === 403) setGone(message);
    }
  }, [id]);

  useEffect(() => {
    if (over && fight) return;
    let asking = false;
    const tick = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      await ask();
      asking = false;
    };
    void tick();
    const timer = setInterval(tick, LIVE_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ask, over, !fight]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest line and the box in view.
  const count = fight?.lines.length ?? 0;
  useEffect(() => {
    if (count) bottom.current?.scrollIntoView({ block: "nearest" });
  }, [count, over]);

  if (gone) {
    return (
      <section className="card">
        <p role="alert"><strong>{gone}</strong></p>
        <button className="next" onClick={onJudge}>Judge an argument</button>
      </section>
    );
  }
  if (!fight?.mine) return <section className="card"><p role="status">Opening the argument…</p></section>;

  const me = fight.mine;
  const seat = me === "a" ? "b" : "a";
  const them = me === "a" ? fight.b : fight.a;
  const said = fight.lines.filter((l) => l.by === me).length;
  const myTurn = fight.status === "open" && fight.turn === me;
  const shown = sending ? { ...fight, lines: [...fight.lines, { by: me, text: sending }] } : fight;

  async function act(run: () => Promise<{ fight: FightView }>) {
    setError("");
    try {
      onFight((await run()).fight);
      return true;
    } catch (err) {
      setError((err as Error).message);
      void ask();
      return false;
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const line = text;
    setSending(line); // on the screen at once
    setText("");
    typedAt.current = 0;
    if (!(await act(() => post("/api/game/say", { id, text: line })))) setText(line);
    setSending("");
  }
  const finish = (how: "concede" | "leave" | "block") => {
    if (how === "concede") buzz([20, 40, 20]);
    void act(() => post("/api/game/end", { id, how }));
  };

  const end = over ? outcome(fight, them?.name ?? "") : null;
  const won = over && fight.score?.winner === me;
  return (
    <section className="card fight" aria-label={them ? `Your argument with ${them.name}` : "Your opening line"}>
      <h2 className="topic">{fight.law}</h2>
      {them && (
        <div className="byline">
          <Who person={them} side={sideOf(fight, seat)} />
          {!over && <span className={fight.here ? "presence here" : "presence"}>{fight.here ? "Here now" : "Away"}</span>}
        </div>
      )}
      <Bubbles fight={shown} right={me} />
      <div ref={bottom} className="box">
        {end ? (
          <>
            <div role="status" className={won ? "outcome won" : "outcome"}>
              <p className="verdict">{end.title}</p>
              <p>{end.text}</p>
            </div>
            <button className="next" onClick={onJudge}>Judge an argument</button>
            <div className="row">
              <button className="btn plain" onClick={onPick}>Pick another fight</button>
              {(fight.end === "full" || fight.end === "silence" || fight.end === "conceded") && <ShareButton what={shareFight(fight)} className="btn plain" />}
            </div>
          </>
        ) : myTurn && !sending ? (
          <form onSubmit={submit}>
            <textarea
              required
              autoFocus={said > 0 && fight.here}
              rows={2}
              maxLength={140}
              value={text}
              aria-label={`Answer ${them!.name}`}
              placeholder={`Answer ${them!.name}`}
              onChange={(e) => {
                typedAt.current = Date.now();
                setText(e.target.value.replace(/\n/g, " "));
              }}
            />
            <button className="btn" disabled={!text.trim()}>{said === 2 ? "Send your last line" : `Send line ${said + 1} of 3`}</button>
          </form>
        ) : (
          <>
            <p role="status" className="wait">
              {!them
                ? `The next ${fight.aSide === "obey" ? "rebel" : "loyalist"} will answer you. You get a notice here.`
                : fight.typing
                  ? `${them.name} is typing…`
                  : fight.here
                    ? `${them.name} is thinking…`
                    : `${them.name} is away and can answer later today. You get a notice here.`}
            </p>
            {!(them && fight.here) && <button className="next" onClick={onJudge}>Judge others meanwhile</button>}
            {them && fight.here && <button className="btn plain" onClick={onJudge}>Judge others meanwhile</button>}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {!over && (
          <div className="row spread">
            {them ? (
              <SureButton className="btn plain" sure={`Tap again: ${them.name} wins`} onSure={() => finish("concede")}>You win this one</SureButton>
            ) : (
              <SureButton className="link" sure="Tap again to take it back" onSure={() => finish("leave")}>Take it back</SureButton>
            )}
            <span className="small">Everyone can read this.</span>
          </div>
        )}
        {them && fight.end !== "left" && (
          <details>
            <summary>Leave or report</summary>
            <div className="row">
              {!over && <SureButton className="link" sure="Tap again to leave" onSure={() => finish("leave")}>Leave</SureButton>}
              <SureButton className="link" sure="Tap again: never again" onSure={() => finish("block")}>Don’t match me with them</SureButton>
              <ReportButton kind="fight" id={id} />
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
