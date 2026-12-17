import type { LineView, Side } from "@/lib/game/types";
import Face, { Crown } from "./Face";

/** The line to beat, with who said it: the ruler, or the palace. */
export default function Line({ line, side, big }: { line: LineView; side: Side; big?: boolean }) {
  return (
    <figure className={`line ${big ? "big" : ""}`}>
      <figcaption>
        {line.by ? <span className="crowned"><Face face={line.by.face} size={big ? 44 : 36} /><Crown /></span> : <Face face={null} size={big ? 44 : 36} />}
        <span>{line.by ? <><strong>{line.by.name}</strong>, the ruler, says</> : <><strong>The palace</strong> says, for those who {side}</>}</span>
      </figcaption>
      <blockquote className={[...line.text].length > 60 ? "quote long" : "quote"}>“{line.text}”</blockquote>
    </figure>
  );
}
