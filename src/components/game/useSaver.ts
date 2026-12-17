import { useCallback, useEffect, useRef, useState } from "react";
import type { LawView, Side } from "@/lib/game/types";
import { ApiError, post } from "./client";

const RETRY_MS = 4000;

/**
 * Saves judgments behind the screen's back, so a tap never waits. What did not get
 * through is kept and sent again; what the server refuses is dropped with its reason.
 */
export function useSaver(onSaved: (law: LawView) => void) {
  const waiting = useRef(new Map<string, Side>());
  const [unsaved, setUnsaved] = useState(0);
  const [refused, setRefused] = useState("");

  const send = useCallback(async (lawId: string, side: Side) => {
    try {
      const { law } = await post<{ law: LawView | null }>("/api/game/judge", { lawId, side });
      waiting.current.delete(lawId);
      if (law) onSaved(law);
    } catch (err) {
      const { status, message } = err as ApiError;
      if (status === 0 || status >= 500) waiting.current.set(lawId, side);
      else {
        waiting.current.delete(lawId);
        // Already judged, or gone since: nothing the citizen can do about it.
        if (status !== 409 && status !== 404) setRefused(message);
      }
    }
    setUnsaved(waiting.current.size);
  }, [onSaved]);

  const save = useCallback((lawId: string, side: Side) => {
    setRefused("");
    void send(lawId, side);
  }, [send]);

  useEffect(() => {
    if (!unsaved) return;
    const again = () => void Promise.all([...waiting.current].map(([id, side]) => send(id, side)));
    const timer = setInterval(again, RETRY_MS);
    window.addEventListener("online", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", again);
    };
  }, [unsaved, send]);

  return { save, note: unsaved ? "Not saved yet. Trying again…" : refused };
}
