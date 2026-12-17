"use client";

import { useEffect, useState } from "react";
import { FACES } from "@/lib/game/faces";
import type { CitizenRecord, GameState } from "@/lib/game/types";
import { api, post } from "./client";
import Face from "./Face";
import Sheet from "./Sheet";

type Props = { me: NonNullable<GameState["me"]>; onState: (s: GameState) => void; onClose: () => void };

/** Who the viewer is in Memeostan: name, face and what they have done. */
export default function CitizenSheet({ me, onState, onClose }: Props) {
  const [record, setRecord] = useState<CitizenRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<CitizenRecord>("/api/game/me").then(setRecord).catch((err: Error) => setError(err.message));
  }, []);

  async function change(data: { face: string } | { newName: true }) {
    setBusy(true);
    setError("");
    try {
      onState((await post("/api/game/me", data)).state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="You, in Memeostan" onClose={onClose}>
      <div className="byline">
        <Face face={me.face} size={72} />
        <p role="status"><span className="citizen-name">{me.name}</span><br />{me.title}</p>
        <button className="btn plain" disabled={busy} onClick={() => void change({ newName: true })}>New name</button>
      </div>
      <p className="small">Nobody here knows who you are in real life.</p>
      <div className="faces" role="group" aria-label="Your face">
        {FACES.map((face) => (
          <button key={face} aria-label={face} aria-pressed={me.face === face} disabled={busy} onClick={() => void change({ face })}>
            <Face face={face} size={64} />
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <dl className="record">
        {([["Days here", record?.days], ["Arguments won", record?.wins], ["Times you ruled", record?.reigns]] as const).map(([label, n]) => (
          <div key={label}><dd>{n ?? "–"}</dd><dt>{label}</dt></div>
        ))}
      </dl>
    </Sheet>
  );
}
