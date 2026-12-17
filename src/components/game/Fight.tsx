"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIVE_POLL_MS } from "@/lib/game/timing";
import type { FightView } from "@/lib/game/types";
import Bubbles, { sideOf } from "./Bubbles";
import { buzz, post } from "./client";
import ReportButton from "./ReportButton";
import SureButton from "./SureButton";
import Who from "./Who";

type Props = { fight: FightView; now: number; onFight: (fight: FightView, left?: boolean) => void; onJudge: () => void };

/** How it stands, once it is over and both have written. Without that there is no winner, and the game goes on. */
function outcome({ end }: FightView, them: string, won: boolean): { title: string; text: string } {
  if (end === "conceded") {
    return won
      ? { title: "You win!", text: `${them} gave up. Enjoy it.` }
      : { title: "How gracious", text: `${them} wins. The country bows to you.` };
  }
  if (end === "left") return { title: "It ended here", text: "No winner, no hard feelings." };
  return { title: "The country judges this one", text: `${end === "silence" ? "It went quiet, so it ends here. " : ""}You get a notice with the winner.` };
}

/** The viewer's live argument. */
export default function Fight({ fight, now, onFight, onJudge }: Props) {
  const { id } = fight;
  const [text, setText] = useState("");
  const [sending, setSending] = useState("");
  const [error, setError] = useState("");
  const typedAt = useRef(0);
  const leaving = useRef(false); // by the viewer, whichever answer tells first
  const bottom = useRef<HTMLDivElement>(null);
  const over = fight.status === "over";

  const tell = useRef(onFight);
  useEffect(() => {
    tell.current = onFight;
  });
  const ask = useCallback(async () => {
    try {
      tell.current((await post<{ fight: FightView }>("/api/game/live", { id, typing: Date.now() - typedAt.current < 2500 })).fight, leaving.current);
    } catch {} // the next round asks again
  }, [id]);

  useEffect(() => {
    if (over) return;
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
  }, [ask, over]);

  // Keep the newest line and the box in view.
  const count = fight.lines.length;
  useEffect(() => {
    if (count) bottom.current?.scrollIntoView({ block: "nearest" });
  }, [count, over]);

  const me = fight.mine!;
  const seat = me === "a" ? "b" : "a";
  const them = fight[seat];
  const said = fight.lines.filter((l) => l.by === me).length;
  const myTurn = fight.status === "open" && fight.turn === me;
  const shown = sending ? { ...fight, lines: [...fight.lines, { by: me, text: sending }] } : fight;

  async function act(run: () => Promise<{ fight: FightView }>) {
    setError("");
    try {
      onFight((await run()).fight, leaving.current);
      return true;
    } catch (err) {
      leaving.current = false;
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
    leaving.current = true;
    void act(() => post("/api/game/end", { id, how }));
  };

  const won = over && fight.score?.winner === me;
  const end = over ? outcome(fight, them.name, won) : null;
  const left = Math.max(0, Math.ceil((fight.endsAt - now) / 1000));
  return (
    <section className="card fight" aria-label={`Your argument with ${them.name}`}>
      <p className="label">Live argument</p>
      <h2 className="topic">{fight.law}</h2>
      <Who person={them} side={sideOf(fight, seat)} />
      <Bubbles fight={shown} right={me} />
      <div ref={bottom} className="box">
        {end ? (
          <>
            <div role="status" className={won ? "outcome won" : "outcome"}>
              <p className="verdict">{end.title}</p>
              <p>{end.text}</p>
            </div>
            <button className="next" onClick={onJudge}>Back to the comebacks</button>
          </>
        ) : myTurn && !sending ? (
          <form onSubmit={submit}>
            <textarea
              required
              autoFocus
              rows={2}
              maxLength={140}
              value={text}
              aria-label={count ? `Answer ${them.name}` : "Your opening line"}
              placeholder={count ? `Answer ${them.name}` : `You begin. Tell ${them.name} why.`}
              onChange={(e) => {
                typedAt.current = Date.now();
                setText(e.target.value.replace(/\n/g, " "));
              }}
            />
            <button className="btn" disabled={!text.trim()}>{said === 2 ? "Send your last line" : `Send line ${said + 1} of 3`}</button>
          </form>
        ) : (
          <p role="status" className="wait">{fight.typing ? `${them.name} is typing…` : `${them.name} is thinking…`}</p>
        )}
        {!over && left <= 30 && <p className="small" role="timer">It ends in {left} s if nobody writes.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!over && (
          <div className="row spread">
            {/* Nobody can win before both have written. */}
            {count > 1 && <SureButton className="btn plain" sure={`Sure? ${them.name} wins`} onSure={() => finish("concede")}>I give up, you win</SureButton>}
            <span className="small">Everyone can read this.</span>
          </div>
        )}
        {fight.end !== "left" && (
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
