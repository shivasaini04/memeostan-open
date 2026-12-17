import type { GameState } from "@/lib/game/types";
import Face from "./Face";

/** Who rules, and the last changes on the throne. */
export default function RulerCard({ ruler, heir, history }: GameState) {
  return (
    <section className="card ruler" aria-labelledby="ruler-title">
      <div className="byline">
        {ruler && <Face face={ruler.face} />}
        <div>
          <h2 id="ruler-title">{ruler ? `Ruler: ${ruler.name}` : "The throne is empty"}</h2>
          {ruler && <p>Day {ruler.day} of their rule</p>}
        </div>
      </div>
      {heir && <p>Funniest {heir.if === "rebels win" ? "rebel" : "citizen"} right now: <strong>{heir.mine ? "you" : heir.name}</strong></p>}
      {history.length > 0 && <ul>{history.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    </section>
  );
}
