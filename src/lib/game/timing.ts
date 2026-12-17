// Every waiting time, in one place. The first three can be set by env.

const fromEnv = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return n > 0 ? n : fallback;
};

/** A live argument ends when nobody has written or typed for this long. */
export const silenceMs = () => fromEnv("MEMEOSTAN_SILENCE_SECONDS", 60) * 1000;
/** How long someone can say yes to a live argument. */
export const askMs = () => fromEnv("MEMEOSTAN_ASK_SECONDS", 25) * 1000;
/** Someone whose screen asked for news this recently is here. */
export const liveMs = () => fromEnv("MEMEOSTAN_LIVE_SECONDS", 15) * 1000;

/** "Is typing" is shown this long after the last key. */
export const TYPING_MS = 4000;
/** Whoever says "not now" is left in peace this long. */
export const PEACE_MS = 10 * 60_000;

/** Whoever picked a comeback this recently is judging right now. */
export const JUDGING_MS = 90_000;

// How often the screen asks.
export const LIVE_POLL_MS = 1500; // an argument that is open on the screen
export const NEWS_POLL_MS = 4000;
export const STATE_POLL_MS = 30_000;
