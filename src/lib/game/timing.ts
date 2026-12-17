// Every waiting time of the arguments, in one place. The first three can be set by env.

const fromEnv = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return n > 0 ? n : fallback;
};

/** An argument nobody has added to for this long is over. */
export const silenceMs = () => fromEnv("MEMEOSTAN_SILENCE_MINUTES", 30) * 60_000;
/** Whoever is shown an opening line has it to themselves this long; typing extends it. */
export const holdMs = () => fromEnv("MEMEOSTAN_HOLD_SECONDS", 120) * 1000;
/** Someone whose screen asked for news this recently is here. */
export const liveMs = () => fromEnv("MEMEOSTAN_LIVE_SECONDS", 12) * 1000;

/** "Is typing" is shown this long after the last key. */
export const TYPING_MS = 4000;

// How often the screen asks.
export const LIVE_POLL_MS = 1500; // an argument that is open on the screen
export const NEWS_POLL_MS = 4000;
export const STATE_POLL_MS = 30_000;
