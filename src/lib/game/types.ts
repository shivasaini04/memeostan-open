// Shared contract between the engine, the API and the screen.

export type Side = "obey" | "rebel";

export const REACTIONS = ["😂", "👑", "🍅"] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Law {
  day: string; // UTC YYYY-MM-DD the law is in force
  text: string; // one line
  by: string | null; // ruler name, null = the palace
  face: string | null; // the ruler's face
  mine: boolean; // written by the viewer, so no vote
}

export const TITLES = ["Citizen", "Troublemaker", "Orator", "Minister"] as const;
export type Title = (typeof TITLES)[number] | "Heir to the throne" | "Ruler";

export interface Person {
  name: string;
  face: string;
  title: Title; // by today's points
}

export type Seat = "a" | "b";

/** What one side says about a law. The other side has to beat it. */
export interface LineView {
  text: string;
  by: { name: string; face: string } | null; // the ruler who wrote it; null = the palace
}

/** A comeback that met the viewer's in a duel. */
export interface Met {
  duel: string;
  who: Person | null; // null = the palace jester
  text: string;
}

/** The viewer's own comeback. */
export interface ComebackView {
  id: string;
  text: string;
  wins: number;
  losses: number;
  at: number;
  helped: number; // duels the viewer judged since: with HELP of them it goes to the front
  duel: string | null; // a pair with it, to share
  won: Met | null; // the latest it beat
  lost: Met | null; // the latest that beat it
}
export const HELP = 3;
export const RANK_FROM = 5; // verdicts

export interface LawView {
  id: string; // "law" = the day's own
  law: string;
  lines: Record<Side, LineView>; // what each side says
  mine: (ComebackView & { side: Side }) | null;
}

/** One of two comebacks to the same line. */
export interface Option {
  text: string;
  // Only once the viewer has picked, or wrote one of the two.
  told: { who: Person | null; wins: number; losses: number } | null; // who: null = the palace jester
}

/** "Which comeback is funnier?" */
export interface DuelView {
  kind: "duel";
  id: string;
  law: string;
  line: LineView;
  side: Side; // of those who wrote the comebacks
  a: Option;
  b: Option;
  mine: Seat | null;
  pick: Seat | null;
  score: { judged: number; forA: number } | null; // of these two against each other
  reaction: Reaction | null; // what the viewer sent to the one they picked
}

/** A live argument between two citizens on different sides of today's law. */
export interface FightView {
  kind: "fight";
  id: string;
  v: number; // grows with every change, so that a late answer never replaces a newer one
  law: string;
  a: Person; // a asked for it and begins
  b: Person;
  aSide: Side; // b has the other one
  lines: { by: Seat; text: string }[]; // in turns, at most 3 each
  turn: Seat;
  status: "asked" | "open" | "over";
  end: "full" | "silence" | "conceded" | "left" | "declined" | null; // declined: b had no time
  mine: Seat | null; // the viewer's seat
  typing: boolean; // the other one is
  endsAt: number; // when it ends if nobody writes
  // Only for the two of them and for those who have judged it. null = judge first.
  score: { judged: number; forA: number; winner: Seat | null } | null;
  pick: Seat | null;
  reaction: Reaction | null;
}

export type Card = DuelView | FightView;

/** Someone on the other side who is here now. */
export type Live =
  | { kind: "offer"; to: string; who: Person; side: Side } // the viewer may ask them
  | { kind: "asked"; id: string; who: Person; side: Side } // they ask the viewer
  | { kind: "open"; id: string };

/** Something that happened to the viewer's comebacks and arguments. */
export interface NewsItem {
  id: string;
  kind: "win" | "loss" | "reaction" | "judging" | "result" | "note"; // note: made by the screen itself
  about: string; // the comeback or the argument
  who: Person | null; // the other one; null = the palace jester
  duel?: string; // of a win or a loss: to look at it
  text?: string; // the other comeback, or the note
  emoji?: Reaction;
  result?: { won: boolean; votes: number; judged: number }; // of an argument: votes for the winner
}
export interface News {
  now: number; // the cursor for the next call
  items: NewsItem[]; // oldest first
  fresh: boolean; // there are new comebacks at the front of the queue
  live: Live | null;
  judging: boolean; // somebody else is judging right now
}

export interface Rank { place: number; side: Side; comeback: string } // "3rd funniest rebel"

export interface GameState {
  now: number;
  nextLawAt: number; // next UTC midnight: voting ends, the new law starts
  law: Law;
  ruler: {
    name: string;
    face: string;
    day: number; // 1 on the first day of their rule
    atStake: boolean; // today's law is theirs, so rebels can throw them out
    mustWrite: boolean; // no law for tomorrow yet: without one they lose the throne tonight
  } | null; // null = empty throne
  me: (Person & {
    isRuler: boolean;
    vote: Side | null;
    points: number; // today: one for each duel won, half against the jester
    up: { points: number; title: Title } | null; // what so many more points bring
    rank: Rank | null; // from 5 verdicts on one comeback
  }) | null;
  // Percentages. Only for those who voted, or who wrote the law.
  split: { obey: number; rebel: number; total: number | null } | null; // total from 20 votes up
  first: boolean; // the viewer's vote is the only one so far
  laws: LawView[]; // today's law and five side laws
  judging: boolean; // somebody else is judging right now
  fight: FightView | null; // the viewer is in a live argument
  // Who would take the throne tonight. if: what has to happen first.
  heir: { name: string; mine: boolean; if: "rebels win" | "no law" | "empty" } | null;
  nextLaw: string | null; // tomorrow's law, shown only to the ruler who wrote it
  yesterday: string | null; // how yesterday ended, for returning visitors
  history: string[]; // the last changes on the throne, latest first, max 3
}

/** What a citizen has done so far. */
export interface CitizenRecord {
  days: number; // since their first action, 1 on that day
  wins: number; // duels
  reigns: number;
}

// HTTP API (JSON). Errors: { error: string } with 4xx.
//   GET  /api/game                      -> GameState
//   POST /api/game/vote    {side}       -> { state }        obey|rebel on today's law, once a day, final
//   POST /api/game/law     {text,defence?} -> { state }     ruler only, sets TOMORROW's law and the line rebels must beat
//   POST /api/game/comeback {law,side,text} -> { state }    one per law; on today's law the side is your vote
//   GET  /api/game/stack?skip=id,id     -> { cards: Card[] }  the next few to judge; empty = all judged
//   POST /api/game/judge   {id,pick}    -> { card }         a or b; once, final
//   POST /api/game/react   {id,emoji}   -> { ok: true }     to the comeback you picked, or to both who argued
//   GET  /api/game/duel?id=x-y          -> { card: DuelView }
//   GET  /api/game/news?since=now&with= -> News             asked every few seconds; with: whose offer is on the screen
//   POST /api/game/ask     {to}         -> { fight }        asks someone who is here for a live argument
//   POST /api/game/answer  {id,yes}     -> { fight }        yes starts it
//   POST /api/game/say     {id,text}    -> { fight }        the next line
//   POST /api/game/live    {id,typing}  -> { fight }        asked while an argument is on the screen
//   POST /api/game/end     {id,how}     -> { fight }        how: concede | leave | block
//   POST /api/game/report  {kind,id}    -> { ok: true }     kind: comeback | fight | today (id = the day)
//   GET  /api/game/me                   -> CitizenRecord
//   POST /api/game/me      {face} | {newName:true} -> { state }
//   POST /api/game/share   {id?}        -> { ok: true }     counts a share of a duel, or of today's law
//   GET  /api/meme/[id]/image           -> image bytes of a meme from the first version
//   POST /api/admin        header x-admin-key, ops are in the README
//
// Duels are named "x-y" by their two comebacks. Reports on one of them: x is option a, y is b.
