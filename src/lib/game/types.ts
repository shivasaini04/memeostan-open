// Shared contract between the engine, the API and the screen.

export type Side = "obey" | "rebel";

export interface Law {
  day: string; // UTC YYYY-MM-DD the law is in force
  text: string; // one line
  by: string | null; // ruler name, null = the palace
}

export interface MemeView {
  id: string;
  author: string;
  caption: string;
  imageUrl: string | null; // /api/meme/<id>/image
  createdAt: number;
  upvotes: number;
  side: Side; // its author's vote
  law: string; // the law it answered
  official: boolean; // a starter character, not a real player
  mine: boolean;
  voted: boolean; // the viewer upvoted it
}

export interface GameState {
  now: number;
  nextLawAt: number; // next UTC midnight: voting ends, the new law starts
  law: Law;
  ruler: {
    name: string;
    day: number; // 1 on the first day of their rule
    atStake: boolean; // today's law is theirs, so rebels can throw them out
    mustWrite: boolean; // no law for tomorrow yet: without one they lose the throne tonight
  } | null; // null = empty throne
  me: {
    name: string;
    isRuler: boolean;
    wroteLaw: boolean; // today's law is the viewer's own, so no vote
    vote: Side | null;
    inDraw: boolean; // voted, and the throne is empty or its ruler can fall tonight
  } | null;
  // Percentages. Only for those who voted, or who wrote the law.
  split: { obey: number; rebel: number; total: number | null } | null; // total from 20 votes up
  nextLaw: string | null; // tomorrow's law, shown only to the ruler who wrote it
  yesterday: string | null; // how yesterday ended, for returning visitors
  history: string[]; // the last changes on the throne, latest first, max 3
  memes: MemeView[]; // today (UTC) only, newest first, max 50
}

// HTTP API (JSON). Errors: { error: string } with 4xx. Writes return the fresh GameState.
//   GET  /api/game                      -> GameState
//   POST /api/game/vote    {side}       -> { state }        obey|rebel, once a day, final
//   POST /api/game/law     {text}       -> { state }        ruler only, sets TOMORROW's law
//   POST /api/game/post    multipart: caption, image? -> { state, meme }   after voting; the side is the vote
//   POST /api/game/upvote  {memeId}     -> { state }
//   POST /api/game/share   {memeId?}    -> { ok: true }     counts a share of a meme, or of today's law
//   GET  /api/meme/[id]/image           -> image bytes
//   POST /api/admin        header x-admin-key, {op:"delete",memeId} | {op:"crown"}  (crown = caller's cookie becomes ruler)
//                                         | multipart op=seed, name, caption, side?, image -> { meme: MemeView }
//                                         | {op:"stats"} -> { days: DayStats[] } (see stats.ts)
