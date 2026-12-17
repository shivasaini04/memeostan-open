"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LIVE_POLL_MS, PEACE_MS } from "@/lib/game/timing";
import type { FightView, Live } from "@/lib/game/types";
import { post } from "./client";
import Face from "./Face";

type Props = { live: Live | null | undefined; onOpen: (fight: FightView) => void };

const does = { obey: "obeys", rebel: "rebels" };

type Offered = Extract<Live, { kind: "offer" }>;
const GUARD_MS = 500; // a tap meant for what was there before it came
const NOTE_MS = 4000;
let quietUntil = 0; // after "Not now"

/**
 * Somebody on the other side is here right now. A bonus, never something to wait for. It
 * keeps its place until it is answered or they are no longer free, and then says so.
 * `offered` tells the server who is on the screen. Over the page while judging, in it while the viewer writes.
 */
export function Offer({ live, offered, inPage, onOpen }: Props & { offered: React.RefObject<string>; inPage: boolean }) {
  const [held, setHeld] = useState<Offered | null>(null);
  const [asked, setAsked] = useState<FightView | null>(null);
  const [note, setNote] = useState("");
  const since = useRef(0);
  const id = asked?.id;

  const hold = useCallback((next: Offered | null) => {
    if (next && next.to !== offered.current) since.current = performance.now();
    offered.current = next?.to ?? "";
    setHeld(next);
  }, [offered]);

  useEffect(() => () => void (offered.current = ""), [offered]);

  // Each answer of the server is one object, so this runs once for each.
  useEffect(() => {
    if (live === undefined || asked || note) return;
    const gone = (who: string) => {
      hold(null);
      setNote(`${who} is not free any more.`);
    };
    if (live?.kind === "offer") {
      if (held && held.to !== live.to) gone(held.who.name);
      else if (held || performance.now() > quietUntil) hold(live);
    } else if (held && !live) gone(held.who.name);
    else if (held && live?.kind === "asked" && live.who.name === held.who.name) hold(null); // now they ask
    // Only news changes this, not the viewer's own taps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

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
    const timer = setTimeout(() => setNote(""), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  async function ask(to: string) {
    if (performance.now() - since.current < GUARD_MS) return;
    hold(null);
    try {
      const { fight } = await post<{ fight: FightView }>("/api/game/ask", { to });
      if (fight.status === "open") onOpen(fight);
      else setAsked(fight);
    } catch (err) {
      setNote((err as Error).message);
    }
  }
  function notNow() {
    if (performance.now() - since.current < GUARD_MS) return;
    quietUntil = performance.now() + PEACE_MS;
    hold(null);
  }

  const className = inPage ? "offer" : "offer over";
  if (note || asked) return <p className={className} role="status">{note || `Asking ${asked!.b.name}… Go on, we tell you.`}</p>;
  if (!held) return null;
  return (
    <div className={className} role="group" aria-label="Live argument">
      <Face face={held.who.face} size={36} />
      <p><strong>{held.who.name}</strong> is here and {does[held.side]}. Argue live?</p>
      <button className="btn yellow" onClick={() => void ask(held.to)}>Argue</button>
      <button className="btn plain" onClick={notNow}>Not now</button>
    </div>
  );
}

/** Somebody asks the viewer. It floats, so that nothing moves under a thumb. */
export function Asked({ live, onOpen }: Props) {
  const [closed, setClosed] = useState("");
  const since = useRef(0);
  const id = live?.kind === "asked" ? live.id : "";
  useEffect(() => {
    since.current = performance.now();
  }, [id]);
  if (live?.kind !== "asked" || live.id === closed) return null;
  const answer = async (yes: boolean) => {
    if (performance.now() - since.current < GUARD_MS) return;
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
