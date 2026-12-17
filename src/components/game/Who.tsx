import type { Person, Side } from "@/lib/game/types";
import Face, { Crown } from "./Face";

const does: Record<Side, string> = { obey: "obeys", rebel: "rebels" };

/** Name, title and side, next to the face. The ruler wears a crown. */
export default function Who({ person, side, you, size = 44 }: { person: Person; side?: Side; you?: boolean; size?: number }) {
  return (
    <div className="person">
      <span className="crowned">
        <Face face={person.face} size={size} />
        {person.title === "Ruler" && <Crown />}
      </span>
      <p>
        <strong>{you ? "You" : person.name}</strong>
        <br />
        <span className="small">{person.title}{side && <>, <span className={`side ${side}`}>{you ? side : does[side]}</span></>}</span>
      </p>
    </div>
  );
}
