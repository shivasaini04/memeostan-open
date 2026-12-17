"use client";

import { funniest, ouch } from "@/lib/game/score";
import { HELP, RANK_FROM, type GameState, type LawView, type Met } from "@/lib/game/types";
import { shareDuel } from "./client";
import ShareButton from "./ShareButton";

type Own = NonNullable<LawView["mine"]>;
export const ownOf = (laws: LawView[]) => laws.flatMap((law) => (law.mine ? [{ ...law.mine, law }] : [])).sort((x, y) => y.at - x.at);

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const tally = ({ wins, losses }: Own) => `${count(wins, "win", "wins")}, ${count(losses, "loss", "losses")}`;

function standing(own: Own, rank: NonNullable<GameState["me"]>["rank"]) {
  if (rank?.comeback === own.id) return `${funniest(rank)} today`;
  const left = RANK_FROM - own.wins - own.losses;
  return left > 0 ? `${count(left, "verdict", "verdicts")} until it is ranked` : "";
}

/** Above the card to judge: what judging does for the viewer's own latest comeback. */
export function Queue({ laws, me, judging }: GameState) {
  const [own] = ownOf(laws);
  if (!own) return null;
  const left = HELP - own.helped;
  const judged = own.wins + own.losses > 0;
  // Nobody is there to see the front of the queue, so it is not promised.
  if (!judging && !judged) {
    return (
      <p className="queue done" role="status">
        <span><strong>Yours is in.</strong> Nobody else is judging right now. It gets judged when the next citizens come, so check back later.</span>
      </p>
    );
  }
  if (left > 0 && judging) {
    return (
      <p className="queue" role="status">
        <span>{own.helped ? <><strong>{left} more</strong> and yours goes to the front of the queue</> : <><strong>Judge {left}</strong> and yours goes to the front of the queue</>}</span>
        <span className="dots" aria-hidden="true">{Array.from({ length: HELP }, (_, i) => <i key={i} className={i < own.helped ? "on" : ""} />)}</span>
      </p>
    );
  }
  const rank = me?.rank?.comeback === own.id ? funniest(me.rank) : "";
  return (
    <p className="queue done" role="status">
      <span>{judged ? <><strong>Yours: {tally(own)}.</strong> {rank && `${rank[0].toUpperCase()}${rank.slice(1)} today.`}</> : <><strong>Yours is at the front of the queue.</strong> The next judges see it first.</>}</span>
    </p>
  );
}

/** What the next points bring, and who would rule. */
function Progress({ me, heir, ruler, laws }: GameState) {
  if (!me || me.isRuler) return null;
  const { points, up, title } = me;
  const wins = ownOf(laws).reduce((n, own) => n + own.wins, 0);
  const when = heir && { "rebels win": "If rebels win today", "no law": `If ${ruler?.name} writes no law today`, empty: "At midnight UTC" }[heir.if];
  return (
    <p>
      <strong>{count(points, "point", "points")}.</strong> {up ? `${up.points} more and you are ${/^[AO]/.test(up.title) ? "an" : "a"} ${up.title}.` : `You are a ${title}.`}
      {points < wins && <> Beating the palace jester counts half.</>}
      {heir?.mine && <> {when}, <strong>the throne is yours</strong>.</>}
    </p>
  );
}

/** The latest duel it won or lost, or one that went both ways with different judges; a tap opens it. */
const ENDS = { won: "Beat", lost: "Lost to", both: "Won and lost against" };
const Last = ({ met, how, onDuel }: { met: Met; how: keyof typeof ENDS; onDuel: (id: string) => void }) => (
  <button className={`met ${how === "won" ? "beat" : ""}`} onClick={() => onDuel(met.duel)}>
    <strong>{ENDS[how]} {met.who?.name ?? "the palace jester"}:</strong> <q>{met.text}</q>{how === "lost" && ` ${ouch(met.duel)}`}{how === "both" && " The judges cannot agree."}
  </button>
);

type Duels = { onDuel: (id: string) => void };
function Item({ own, rank, onDuel }: { own: Own & { law: LawView }; rank: Parameters<typeof standing>[1] } & Duels) {
  const line = own.law.lines[own.side === "obey" ? "rebel" : "obey"].text;
  return (
    <li>
      <p className="small">“{line}”</p>
      <p className={`bubble right ${own.side}`}>{own.text}</p>
      <div className="row spread">
        <p><strong>{own.wins + own.losses ? tally(own) : "No verdicts yet"}</strong><br /><span className="small">{standing(own, rank)}</span></p>
        {own.duel && <ShareButton what={shareDuel(own.duel, line)} className="btn plain" />}
      </div>
      {own.won && <Last met={own.won} how={own.won.duel === own.lost?.duel ? "both" : "won"} onDuel={onDuel} />}
      {own.lost && own.lost.duel !== own.won?.duel && <Last met={own.lost} how="lost" onDuel={onDuel} />}
    </li>
  );
}

const FIRST = 2; // the latest, and the ranked one first of all
/** The viewer's comebacks with their live score. */
export default function Yours({ onDuel, ...state }: GameState & Duels) {
  const rank = state.me?.rank ?? null;
  const all = ownOf(state.laws).sort((x, y) => Number(y.id === rank?.comeback) - Number(x.id === rank?.comeback));
  if (!all.length) return null;
  return (
    <section className="card yours" aria-labelledby="yours-title">
      <h2 id="yours-title">{all.length > 1 ? "Your comebacks" : "Your comeback"}</h2>
      <Progress {...state} />
      <ul>{all.slice(0, FIRST).map((own) => <Item key={own.id} own={own} rank={rank} onDuel={onDuel} />)}</ul>
      {all.length > FIRST && (
        <details>
          <summary>Show all {all.length}</summary>
          <ul>{all.slice(FIRST).map((own) => <Item key={own.id} own={own} rank={rank} onDuel={onDuel} />)}</ul>
        </details>
      )}
    </section>
  );
}
