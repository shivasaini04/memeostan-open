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

/** A law in the stack: a citizen's rival law, or one from the palace. */
export interface LawView {
  id: string;
  text: string;
  name: string; // "Palace" for palace laws
  face: string | null; // null = palace
  palace: boolean;
  mine: boolean;
  side: Side | null; // how the viewer judged it
  // Real counts. The screen shows them only after the viewer has judged.
  judged: number;
  obey: number;
  replies: number;
  top: ReplyView | null; // the newest reply
  reaction: Reaction | null; // what the viewer sent its writer
}

export interface ReplyView {
  id: string;
  name: string;
  face: string;
  text: string;
  mine: boolean;
}

/** Something that happened to the viewer's law, or under a law they replied to. */
export interface NewsItem {
  id: string;
  kind: "verdict" | "reaction" | "reply";
  law: { id: string; text: string; mine: boolean };
  side?: Side; // verdict: never says whose
  who?: { name: string; face: string }; // reaction, reply
  emoji?: Reaction;
  text?: string; // reply
}
export interface News {
  now: number; // the cursor for the next call
  items: NewsItem[]; // oldest first
  fresh: LawView[]; // laws just written by others that few have judged, newest first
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
  me: {
    name: string;
    face: string;
    isRuler: boolean;
    vote: Side | null;
    judged: number; // laws judged today, counted up to 3
  } | null;
  // Percentages. Only for those who voted, or who wrote the law.
  split: { obey: number; rebel: number; total: number | null } | null; // total from 20 votes up
  // The rival law the viewer wrote today.
  myLaw: {
    id: string;
    text: string;
    judged: number;
    obey: number;
    replies: number;
    reactions: { name: string; emoji: Reaction }[]; // the latest few
    place: number | null; // 1 = would take the throne if it were free now; null = not in line
    hidden: boolean; // taken down after reports
  } | null;
  nextLaw: string | null; // tomorrow's law, shown only to the ruler who wrote it
  yesterday: string | null; // how yesterday ended, for returning visitors
  history: string[]; // the last changes on the throne, latest first, max 3
}

/** What a citizen has done so far. */
export interface CitizenRecord {
  days: number; // since their first action, 1 on that day
  laws: number;
  reigns: number;
}

// HTTP API (JSON). Errors: { error: string } with 4xx.
//   GET  /api/game                      -> GameState
//   POST /api/game/vote    {side}       -> { state }        obey|rebel on today's law, once a day, final
//   POST /api/game/law     {text}       -> { state }        ruler only, sets TOMORROW's law
//   POST /api/game/rival   {text}       -> { state }        a citizen's own law, one a day, after voting
//   GET  /api/game/stack?skip=id,id     -> { laws: LawView[] }   the next few to judge; empty = all judged
//   POST /api/game/judge   {lawId,side} -> { law: LawView }   once per law, final
//   POST /api/game/react   {lawId,emoji} -> { ok: true }    to the writer of a citizen's law, changeable
//   GET  /api/game/news?since=now       -> News            asked every few seconds
//   GET  /api/game/reply?law=id         -> { replies: ReplyView[] }
//   POST /api/game/reply   {lawId,text} -> { replies }
//   POST /api/game/report  {kind,id}    -> { ok: true }     kind: law | reply | today (id = the day)
//   GET  /api/game/me                   -> CitizenRecord
//   POST /api/game/me      {face} | {newName:true} -> { state }
//   POST /api/game/share   {lawId?}     -> { ok: true }     counts a share of a rival law, or of today's
//   GET  /api/meme/[id]/image           -> image bytes of a meme from before the stack
//   POST /api/admin        header x-admin-key, ops are in the README
