// Shared contract between the engine, the API and the screen. Change only by the orchestrator.

export type Side = "LOYAL" | "REBEL";

export interface Law {
  day: string; // UTC YYYY-MM-DD the decree is in force
  text: string; // the decree itself, one line
  by: string | null; // ruler name, null = set by the palace
}

export interface Reign {
  id: string;
  rulerName: string;
  startedAt: number;
  endsAt: number; // next Monday 00:00 UTC
  flagMemeId: string | null; // the winning meme; founding: the ruler's latest picture
  via: "election" | "revolution" | "founding";
}

export interface MemeView {
  id: string;
  author: string;
  caption: string;
  imageUrl: string | null; // /api/meme/<id>/image
  createdAt: number;
  upvotes: number;
  side: Side; // chosen by the poster
  law: string; // the decree it answered
  official: boolean; // a starter character, not a real player
  mine: boolean;
  voted: boolean;
  weakens: boolean; // an upvote on it pulls the current ruler down
}

export interface GameState {
  now: number;
  nextLawAt: number; // next UTC midnight
  me: { name: string; isRuler: boolean; streak: number } | null;
  reign: Reign | null; // null = empty throne
  law: Law;
  nextLaw: Law | null; // set only if the ruler already decreed it
  // Points on each side: one per upvote, and one for each player's first meme. Official
  // and the ruler's own memes excluded: this reign's, or today's when the throne is
  // empty. The ruler falls when rebel - loyal >= needed.
  sides: { loyal: number; rebel: number; needed: number };
  news: string[]; // up to 3 headlines of real events, latest first
  memes: MemeView[]; // today (UTC) only, newest first, max 50
  race: { id: string; author: string; caption: string; votes: number }[]; // this week's top 3 for the crown
}

// HTTP API (JSON). Errors: { error: string } with 4xx. Writes return the fresh GameState.
//   GET  /api/game                      -> GameState
//   POST /api/game/post    multipart: caption, side (loyal|rebel), image? -> { state, meme, moved: boolean (it scored a point) }
//   POST /api/game/upvote  {memeId}     -> { state: GameState }
//   POST /api/game/decree  {text}       -> { state: GameState }   ruler only, sets TOMORROW's decree
//   POST /api/game/share   {memeId}     -> { ok: true }          counts a share
//   GET  /api/meme/[id]/image           -> image bytes
//   POST /api/admin        header x-admin-key, {op:"delete",memeId} | {op:"crown"}  (crown = caller's cookie becomes ruler)
//                                         | multipart op=seed, name, caption, side?, image -> { meme: MemeView }
//                                         | {op:"stats"} -> { days: DayStats[] } (see stats.ts)
