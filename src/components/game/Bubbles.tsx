import type { FightView, Seat, Side } from "@/lib/game/types";

export const sideOf = ({ aSide }: FightView, seat: Seat): Side => (seat === "a" ? aSide : aSide === "obey" ? "rebel" : "obey");

/** The lines as a chat. The viewer, or else the one who opened, is on the right or left as given. */
export default function Bubbles({ fight, right }: { fight: FightView; right: Seat }) {
  return (
    <ol className="bubbles">
      {fight.lines.map((line, i) => (
        <li key={i} className={`bubble ${sideOf(fight, line.by)} ${line.by === right ? "right" : ""}`}>
          <span className="sr">{(line.by === "a" ? fight.a : fight.b)?.name}: </span>
          {line.text}
        </li>
      ))}
    </ol>
  );
}
