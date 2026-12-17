"use client";

import { strangers, tally } from "@/lib/game/score";
import type { GameState, NewsItem } from "@/lib/game/types";
import { shareLaw } from "./client";
import ShareButton from "./ShareButton";
import { useLocalTime } from "./useLocalTime";

type MyLaw = NonNullable<GameState["myLaw"]>;
const nth = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;

/** Where the law stands now. The ranking is the one that decides the throne. */
function standing({ judged, obey, place }: MyLaw): string {
  if (judged < 3) return `It needs ${3 - judged} more ${judged === 2 ? "verdict" : "verdicts"} to get in line for the throne.`;
  if (place) return `Your law is ${place === 1 ? "first" : nth(place)} in line for the throne.`;
  return obey ? "" : "Nobody would obey it yet, so it is not in line for the throne.";
}

export const LawStatus = ({ law }: { law: MyLaw }) => (
  <>
    <p className="count">
      {law.judged ? `${strangers(law.judged)} judged it: ${tally(law)}. ` : "No stranger has judged it yet. It goes to the front of everyone’s stack. "}
      {standing(law)}
    </p>
    {law.reactions.length > 0 && <p className="small">{law.reactions.map((r) => `${r.emoji} ${r.name}`).join(" · ")}</p>}
  </>
);

/** How strangers take the viewer's own law. Game keeps it fresh. */
export default function YourLaw({ state, law, onOpen }: { state: GameState; law: MyLaw; onOpen: (law: NewsItem["law"]) => void }) {
  const when = useLocalTime(state.nextLawAt);
  return (
    <section className="card green yourlaw" aria-labelledby="your-law">
      <p><span className="label">Your law</span><br /><strong id="your-law">{law.text}</strong></p>
      {law.hidden ? (
        <p>It was taken down after reports, so it cannot win.</p>
      ) : (
        <>
          <LawStatus law={law} />
          {law.place && <p className="small">Come back after {when} to see if it wins.</p>}
          <div className="row">
            <button className="btn plain" onClick={() => onOpen({ id: law.id, text: law.text, mine: true })}>Replies ({law.replies})</button>
            <ShareButton what={shareLaw({ ...law, mine: true })}>Share your law</ShareButton>
          </div>
        </>
      )}
    </section>
  );
}
