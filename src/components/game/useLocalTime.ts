import { useEffect, useState } from "react";

/** "5:30 AM tomorrow" on the reader's own clock, which only the browser knows. */
export function useLocalTime(t: number) {
  const [text, setText] = useState("midnight UTC");
  useEffect(() => {
    const at = new Date(t);
    const time = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setText(`${time} ${at.toDateString() === new Date().toDateString() ? "today" : "tomorrow"}`);
  }, [t]);
  return text;
}
