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
  title: Title; // by the arguments won today
}

export type Seat = "a" | "b"; // a wrote the opening line, b answered it

/** An argument between two citizens who took different sides. */
export interface FightView {
  id: string;
  v: number; // grows with every change, so that a late answer never replaces a newer one
  topic: string; // "law" = the day's law
  law: string;
  a: Person;
  b: Person | null; // null = nobody has answered yet
  aSide: Side; // b has the other one
  lines: { by: Seat; text: string }[]; // in turns, at most 3 each
  turn: Seat;
  status: "waiting" | "open" | "over";
  // full: all lines used. silence: nobody went on, or the day ended. day: the day ended before anyone answered.
  end: "full" | "silence" | "conceded" | "left" | "day" | null;
  mine: Seat | null; // the viewer's seat
  here: boolean; // for the two of them: the other one's screen is on
  typing: boolean;
  // Only for the two of them and for those who have judged it. null = judge first.
  score: { judged: number; forA: number; winner: Seat | null } | null;
  pick: Seat | null; // how the viewer judged it
  reaction: Reaction | null;
  past: boolean; // from an earlier day
}

export interface TopicView {
  id: string;
  law: string;
  side: Side | null; // the viewer's, once they argued about it today
  waiting: { obey: number; rebel: number }; // people of each side the viewer could answer now
}

/** Something that happened in the viewer's arguments. */
export interface NewsItem {
  id: string;
  // answer: a new line. judging: it is over and others judge it. result: there is a winner.
  kind: "answer" | "judging" | "conceded" | "left" | "result" | "reaction";
  fight: string;
  who: Person; // the other one, or who reacted
  text?: string;
  emoji?: Reaction;
  result?: { won: boolean; votes: number; judged: number }; // votes for the winner
  title?: Title; // the viewer's now, with a win
}
export interface News {
  now: number; // the cursor for the next call
  items: NewsItem[]; // oldest first
  fresh: FightView[]; // just ended and in need of judges
}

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
    wins: number; // arguments won today, one per opponent
    up: { wins: number; title: Title } | null; // what so many more wins bring
  }) | null;
  // Percentages. Only for those who voted, or who wrote the law.
  split: { obey: number; rebel: number; total: number | null } | null; // total from 20 votes up
  fights: FightView[]; // the viewer's own today, latest first
  heir: { name: string; wins: number; mine: boolean } | null; // leads the race for the throne
  nextLaw: string | null; // tomorrow's law, shown only to the ruler who wrote it
  yesterday: string | null; // how yesterday ended, for returning visitors
  history: string[]; // the last changes on the throne, latest first, max 3
}

/** What a citizen has done so far. */
export interface CitizenRecord {
  days: number; // since their first action, 1 on that day
  wins: number;
  reigns: number;
}

// HTTP API (JSON). Errors: { error: string } with 4xx.
//   GET  /api/game                      -> GameState
//   POST /api/game/vote    {side}       -> { state }        obey|rebel on today's law, once a day, final
//   POST /api/game/law     {text}       -> { state }        ruler only, sets TOMORROW's law
//   GET  /api/game/topics               -> { topics: TopicView[] }  today's law and five more
//   POST /api/game/match   {topic,side} -> { fight }        a waiting line from the other side, kept for the viewer; or null
//   POST /api/game/say     {text, id} or {text, topic, side} -> { fight }   answers, goes on, or opens
//   POST /api/game/live    {id,typing}  -> { fight }        asked while an argument is on the screen
//   POST /api/game/end     {id,how}     -> { fight }        how: concede | leave | block
//   GET  /api/game/stack?skip=id,id     -> { fights: FightView[] }  the next few to judge; empty = all judged
//   POST /api/game/judge   {id,pick}    -> { fight }        who won, a or b; once, final
//   POST /api/game/react   {id,emoji}   -> { ok: true }     to both of them, changeable
//   GET  /api/game/news?since=now       -> News             asked every few seconds
//   POST /api/game/report  {kind,id}    -> { ok: true }     kind: fight | today (id = the day)
//   GET  /api/game/me                   -> CitizenRecord
//   POST /api/game/me      {face} | {newName:true} -> { state }
//   POST /api/game/share   {id?}        -> { ok: true }     counts a share of an argument, or of today's law
//   GET  /api/meme/[id]/image           -> image bytes of a meme from before the stack
//   POST /api/admin        header x-admin-key, ops are in the README
