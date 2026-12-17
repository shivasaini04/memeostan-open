import { useCallback, useEffect, useRef, useState } from "react";
import type { FightView, Seat } from "@/lib/game/types";
import { ApiError, post } from "./client";

const RETRY_MS = 4000;

/**
 * Saves verdicts behind the screen's back, so a tap never waits. What did not get
 * through is kept and sent again; what the server refuses is dropped with its reason.
 */
export function useSaver(onSaved: (fight: FightView) => void) {
  const waiting = useRef(new Map<string, Seat>());
  const [unsaved, setUnsaved] = useState(0);
  const [refused, setRefused] = useState("");

  const send = useCallback(async (id: string, pick: Seat) => {
    try {
      const { fight } = await post<{ fight: FightView }>("/api/game/judge", { id, pick });
      waiting.current.delete(id);
      onSaved(fight);
    } catch (err) {
      const { status, message } = err as ApiError;
      if (status === 0 || status >= 500) waiting.current.set(id, pick);
      else {
        waiting.current.delete(id);
        setRefused(message);
      }
    }
    setUnsaved(waiting.current.size);
  }, [onSaved]);

  const save = useCallback((id: string, pick: Seat) => {
    setRefused("");
    void send(id, pick);
  }, [send]);

  useEffect(() => {
    if (!unsaved) return;
    const again = () => void Promise.all([...waiting.current].map(([id, pick]) => send(id, pick)));
    const timer = setInterval(again, RETRY_MS);
    window.addEventListener("online", again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", again);
    };
  }, [unsaved, send]);

  return { save, note: unsaved ? "Not saved yet. Trying again…" : refused };
}
