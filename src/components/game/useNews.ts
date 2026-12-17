import { useEffect, useRef } from "react";
import { NEWS_POLL_MS } from "@/lib/game/timing";
import type { News } from "@/lib/game/types";
import { api } from "./client";

const KEY = "memeostan-news"; // up to when this browser has seen the news

const read = () => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0; // storage is blocked
  }
};

/** Asks every few seconds, while the page is visible, what happened since the last time, and whether whoever is `offered` is still free. */
export function useNews(on: boolean, start: number, offered: React.RefObject<string>, tell: (news: News) => void) {
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  });

  const since = useRef(start);
  useEffect(() => {
    if (!on) return;
    since.current = read() || since.current;
    const shown = new Set<string>();
    let asking = false;
    const ask = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      try {
        const news = await api<News>(`/api/game/news?since=${since.current}&with=${offered.current}`);
        since.current = news.now;
        try {
          localStorage.setItem(KEY, String(news.now));
        } catch {}
        // Answers overlap a little, so some of it may be known.
        const items = news.items.filter((item) => !shown.has(item.id));
        items.forEach((item) => shown.add(item.id));
        latest.current({ ...news, items });
      } catch {
        // The next round asks again for the same time.
      } finally {
        asking = false;
      }
    };
    void ask();
    const timer = setInterval(ask, NEWS_POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [on, offered]);
}
