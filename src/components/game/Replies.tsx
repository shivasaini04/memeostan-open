"use client";

import { useEffect, useState } from "react";
import type { ReplyView } from "@/lib/game/types";
import { api, post } from "./client";
import Face from "./Face";
import ReportButton from "./ReportButton";

/** The public replies under a law, with a box to add one. */
export default function Replies({ lawId, onCount }: { lawId: string; onCount?: (n: number) => void }) {
  const [replies, setReplies] = useState<ReplyView[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ replies: ReplyView[] }>(`/api/game/reply?law=${lawId}`)
      .then((r) => setReplies(r.replies))
      .catch((err: Error) => setError(err.message));
  }, [lawId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { replies } = await post<{ replies: ReplyView[] }>("/api/game/reply", { lawId, text });
      setReplies(replies);
      onCount?.(replies.length);
      setText("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="replies">
      {!replies ? (
        !error && <p role="status">Loading replies…</p>
      ) : replies.length === 0 ? (
        <p>No replies yet.</p>
      ) : (
        <ul>
          {replies.map((r) => (
            <li key={r.id}>
              <Face face={r.face} size={36} />
              <div>
                <p className="small"><strong>{r.mine ? `${r.name} (you)` : r.name}</strong></p>
                <p>{r.text}</p>
              </div>
              {!r.mine && <ReportButton kind="reply" id={r.id} onReported={() => setReplies((all) => all!.filter((x) => x.id !== r.id))} />}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit}>
        <label>
          Reply, for everyone to see
          <input required maxLength={140} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Reply"}</button>
      </form>
    </div>
  );
}
