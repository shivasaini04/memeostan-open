"use client";

import { useEffect, useState } from "react";
import { LIVE_POLL_MS } from "@/lib/game/timing";
import type { FightView, Live } from "@/lib/game/types";
import { post } from "./client";
import Face from "./Face";

type Props = { live: Live | null; onOpen: (fight: FightView) => void };

const does = { obey: "obeys", rebel: "rebels" };

/** Somebody on the other side is here right now. A bonus, never something to wait for. */
export function Offer({ live, onOpen }: Props) {
  const [asked, setAsked] = useState<FightView | null>(null);
  const [note, setNote] = useState("");
  const id = asked?.id;

  useEffect(() => {
    if (!id) return;
    const timer = setInterval(async () => {
      try {
        const { fight } = await post<{ fight: FightView }>("/api/game/live", { id });
        if (fight.status === "asked") return;
        setAsked(null);
        if (fight.status === "open") onOpen(fight);
        else setNote(`${fight.b.name} has no time right now.`);
      } catch {
        setAsked(null);
      }
    }, LIVE_POLL_MS);
    return () => clearInterval(timer);
  }, [id, onOpen]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 5000);
    return () => clearTimeout(timer);
  }, [note]);

  async function ask(to: string) {
    try {
      const { fight } = await post<{ fight: FightView }>("/api/game/ask", { to });
      if (fight.status === "open") onOpen(fight);
      else setAsked(fight);
    } catch (err) {
      setNote((err as Error).message);
    }
  }

  if (note || asked) return <p className="slim offer" role="status">{note || `Asking ${asked!.b.name}… Go on, we tell you.`}</p>;
  if (live?.kind !== "offer") return null;
  return (
    <button className="slim offer" onClick={() => void ask(live.to)}>
      <Face face={live.who.face} size={36} />
      <span><strong>{live.who.name}</strong> is here and {does[live.side]}. <strong>Argue live, 3 lines each?</strong></span>
    </button>
  );
}

/** Somebody asks the viewer. It floats, so that nothing moves under a thumb. */
export function Asked({ live, onOpen }: Props) {
  const [closed, setClosed] = useState("");
  if (live?.kind !== "asked" || live.id === closed) return null;
  const answer = async (yes: boolean) => {
    setClosed(live.id);
    try {
      const { fight } = await post<{ fight: FightView }>("/api/game/answer", { id: live.id, yes });
      if (yes) onOpen(fight);
    } catch {} // too late: they moved on
  };
  return (
    <div className="asked" role="alertdialog" aria-label="Live argument">
      <div className="byline">
        <Face face={live.who.face} size={44} />
        <p><strong>{live.who.name}</strong> is here and {does[live.side]}. Argue live, 3 lines each?</p>
      </div>
      <div className="row">
        <button className="btn yellow" onClick={() => void answer(true)}>Yes, now</button>
        <button className="btn plain" onClick={() => void answer(false)}>Not now</button>
      </div>
    </div>
  );
}
