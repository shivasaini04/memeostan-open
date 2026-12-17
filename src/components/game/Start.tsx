"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FightView, Side } from "@/lib/game/types";
import { ApiError, post } from "./client";
import ReportButton from "./ReportButton";
import Who from "./Who";

type Props = { topic: string; side: Side; onFight: (fight: FightView) => void };

const HOLD_AGAIN_MS = 20_000;

/** A stranger's opening line from the other side, and a box to answer it. Or the viewer opens. */
export default function Start({ topic, side, onFight }: Props) {
  const [them, setThem] = useState<FightView | null>();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const held = useRef(0);

  const find = useCallback(async () => {
    try {
      const { fight } = await post<{ fight: FightView | null }>("/api/game/match", { topic, side });
      held.current = Date.now();
      setThem(fight);
    } catch (err) {
      setError((err as Error).message);
      setThem(null);
    }
  }, [topic, side]);
  useEffect(() => void find(), [find]);

  function type(value: string) {
    setText(value);
    // While they type, nobody else is shown this line.
    if (them && Date.now() - held.current > HOLD_AGAIN_MS) {
      held.current = Date.now();
      void post("/api/game/live", { id: them.id, typing: true }).catch(() => {});
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onFight((await post<{ fight: FightView }>("/api/game/say", them ? { id: them.id, text } : { topic, side, text })).fight);
    } catch (err) {
      const { status, message } = err as ApiError;
      if (them && (status === 404 || status === 409)) {
        await find(); // gone: the text stays, the next stranger comes
        setError(`${message} Your text is still here.`);
      } else setError(message);
      setBusy(false);
    }
  }

  if (them === undefined) return <section className="card"><p role="status">Looking for someone who disagrees…</p></section>;
  const ruler = them?.a.title === "Ruler";
  return (
    <section className={`card start ${ruler ? "purple" : ""}`} aria-label="Your argument">
      {them ? (
        <>
          {ruler && <p className="label">The ruler defends this law</p>}
          <div className="byline">
            <Who person={them.a} side={them.aSide} />
            <ReportButton kind="fight" id={them.id} onReported={() => void find()} />
          </div>
          <blockquote className={[...them.lines[0].text].length > 70 ? "quote long" : "quote"}>“{them.lines[0].text}”</blockquote>
        </>
      ) : (
        <h2>Say why you {side}. <span className="soft">The next {side === "obey" ? "rebel" : "loyalist"} will answer you.</span></h2>
      )}
      <form onSubmit={submit}>
        <textarea
          required
          rows={2}
          maxLength={140}
          value={text}
          aria-label={them ? "Answer them" : "Say why"}
          placeholder={them ? "Answer them" : side === "obey" ? "I obey, because…" : "I rebel, because…"}
          onChange={(e) => type(e.target.value.replace(/\n/g, " "))}
        />
        <button className={ruler ? "btn yellow" : "btn"} disabled={busy || !text.trim()}>{busy ? "Sending…" : them ? "Answer" : "Say it"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="small">Everyone can read this. Keep it silly: no politics, religion, groups or real people.</p>
    </section>
  );
}
