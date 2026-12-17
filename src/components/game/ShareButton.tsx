"use client";

import { useState } from "react";
import type { GameState, MemeView } from "@/lib/game/types";
import { share } from "./client";

/** Shares a meme, or today's law when given the whole state. */
export default function ShareButton({ what, className = "btn" }: { what: MemeView | GameState; className?: string }) {
  const [result, setResult] = useState<{ copied: boolean; url: string } | null>(null);

  return (
    <>
      <button type="button" className={className} onClick={async () => setResult(await share(what))}>Share</button>
      {result?.copied && <p className="share-note" role="status">Link copied</p>}
      {result && !result.copied && (
        <label className="share-note">
          Copy this link
          <input readOnly value={result.url} onFocus={e => e.target.select()} />
        </label>
      )}
    </>
  );
}
