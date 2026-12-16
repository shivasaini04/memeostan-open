import type { GameState } from "@/lib/game/types";

function countdown(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

export default function LawCard({ state, now }: { state: GameState; now: number }) {
  const { law, nextLawAt } = state;
  return (
    <section className="card yellow" aria-labelledby="law-title">
      <p className="label">Today’s law</p>
      <h1 id="law-title" className="law">{law.text}</h1>
      <p><strong>Obey it, or break it and get arrested. You can share either one.</strong></p>
      <p>
        {law.by
          ? `Decreed by ${law.by}`
          : state.reign
            ? "Set by the palace"
            : "Set by the palace until a ruler takes over"}
      </p>
      <p className="small">
        Next law in <time className="clock">{countdown(nextLawAt - now)}</time>
      </p>
    </section>
  );
}
