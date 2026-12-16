// Shared contract between the engine, the API and the screen. Change only by the orchestrator.

export type LawKind = "ban_word" | "require_word" | "max_words" | "no_letter";

export interface Law {
  day: string; // UTC YYYY-MM-DD the law is in force
  kind: LawKind;
  value: string; // word, letter, or number as string
  text: string; // human sentence, e.g. 'Every meme must mention "potato".'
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
  verdict: "COMPLIED" | "GUILTY";
  law: string; // text of the law it was judged under
  lawKind: LawKind;
  lawValue: string;
  official: boolean; // a starter character, not a real player
  mine: boolean;
  voted: boolean;
}

export interface GameState {
  now: number;
  nextLawAt: number; // next UTC midnight
  me: { name: string; isRuler: boolean; streak: number } | null;
  reign: Reign | null; // null = empty throne
  law: Law;
  nextLaw: Law | null; // set only if the ruler already decreed it
  revolution: { strength: number; upvotesNeeded: number; upvotesSoFar: number } | null; // strength 100..0; null when no ruler
  memes: MemeView[]; // newest first, max 50
}

// HTTP API (JSON). Errors: { error: string } with 4xx. Writes return the fresh GameState.
//   GET  /api/game                      -> GameState
//   POST /api/game/post    multipart: caption, image? -> { state: GameState, meme: MemeView }
//   POST /api/game/upvote  {memeId}     -> { state: GameState }
//   POST /api/game/decree  {kind,value} -> { state: GameState }   ruler only, sets TOMORROW's law
//   POST /api/game/share   {memeId}     -> { ok: true }          counts a share
//   GET  /api/meme/[id]/image           -> image bytes
//   POST /api/admin        header x-admin-key, {op:"delete",memeId} | {op:"crown"}  (crown = caller's cookie becomes ruler)
//                                         | multipart op=seed, name, caption, image -> { meme: MemeView }
//                                         | {op:"stats"} -> { days: DayStats[] } (see stats.ts)
