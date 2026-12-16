import type { GameState } from "@/lib/game/types";
import { DAY_MS, weekStart } from "@/lib/game/time";

/** Who would take the throne if the week ended now. */
export default function RaceCard({ race, now }: { race: GameState["race"]; now: number }) {
  if (!race.length) return null;
  const left = weekStart(now) + 7 * DAY_MS - now;
  const days = Math.floor(left / DAY_MS);
  const hours = Math.floor((left % DAY_MS) / 3_600_000);
  return (
    <section className="card" aria-labelledby="race-title">
      <h2 id="race-title">Race for the throne</h2>
      <ol className="race">
        {race.map(m => (
          <li key={m.id}>
            <a href={`/m/${m.id}`}>
              <span className="race-who"><strong>{m.author}</strong> <span className="small">“{m.caption}”</span></span>
              <strong>▲ {m.votes}</strong>
            </a>
          </li>
        ))}
      </ol>
      <p className="small">The crown is decided Monday 00:00 UTC, in {days ? `${days}d ` : ""}{hours}h.</p>
    </section>
  );
}
