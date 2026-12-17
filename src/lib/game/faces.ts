// The pictures a citizen can wear: public/faces/<name>.jpg.

export const FACES = ["frog", "mango", "pigeon", "octopus", "potato", "cactus", "cat", "duck", "badger", "ghost", "snail", "raccoon"];

/** The face a citizen chose, or the one they were born with. */
export function faceOf(uid: string, chosen?: string): string {
  if (chosen && FACES.includes(chosen)) return chosen;
  let n = 0;
  for (const c of uid) n = (n * 31 + c.charCodeAt(0)) % 9973;
  return FACES[n % FACES.length];
}
