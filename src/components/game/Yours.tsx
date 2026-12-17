"use client";

import { funniest } from "@/lib/game/score";
import { HELP, RANK_FROM, type GameState, type LawView } from "@/lib/game/types";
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
export function Queue({ laws, me }: GameState) {
  const [own] = ownOf(laws);
  if (!own) return null;
  const left = HELP - own.helped;
  if (left > 0) {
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
      <span>{own.wins + own.losses ? <><strong>Yours: {tally(own)}.</strong> {rank && `${rank[0].toUpperCase()}${rank.slice(1)} today.`}</> : <><strong>Yours is at the front of the queue.</strong> The next judges see it first.</>}</span>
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

function Item({ own, rank }: { own: Own & { law: LawView }; rank: Parameters<typeof standing>[1] }) {
  const line = own.law.lines[own.side === "obey" ? "rebel" : "obey"].text;
  return (
    <li>
      <p className="small">“{line}”</p>
      <p className={`bubble right ${own.side}`}>{own.text}</p>
      <div className="row spread">
        <p><strong>{own.wins + own.losses ? tally(own) : "No verdicts yet"}</strong><br /><span className="small">{standing(own, rank)}</span></p>
        {own.duel && <ShareButton what={shareDuel(own.duel, line)} className="btn plain" />}
      </div>
    </li>
  );
}

const FIRST = 2; // the latest, and the ranked one first of all
/** The viewer's comebacks with their live score. */
export default function Yours(state: GameState) {
  const rank = state.me?.rank ?? null;
  const all = ownOf(state.laws).sort((x, y) => Number(y.id === rank?.comeback) - Number(x.id === rank?.comeback));
  if (!all.length) return null;
  return (
    <section className="card yours" aria-labelledby="yours-title">
      <h2 id="yours-title">{all.length > 1 ? "Your comebacks" : "Your comeback"}</h2>
      <Progress {...state} />
      <ul>{all.slice(0, FIRST).map((own) => <Item key={own.id} own={own} rank={rank} />)}</ul>
      {all.length > FIRST && (
        <details>
          <summary>Show all {all.length}</summary>
          <ul>{all.slice(FIRST).map((own) => <Item key={own.id} own={own} rank={rank} />)}</ul>
        </details>
      )}
    </section>
  );
}
