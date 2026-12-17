import type { GameState } from "@/lib/game/types";
import Face from "./Face";

/** Who rules, and the last changes on the throne. */
export default function RulerCard({ ruler, history }: GameState) {
  return (
    <section className="card ruler" aria-labelledby="ruler-title">
      <div className="byline">
        {ruler && <Face face={ruler.face} />}
        <div>
          <h2 id="ruler-title">{ruler ? `Ruler: ${ruler.name}` : "The throne is empty"}</h2>
          {ruler && <p>Day {ruler.day} of their rule</p>}
        </div>
      </div>
      {history.length > 0 && <ul>{history.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    </section>
  );
}
