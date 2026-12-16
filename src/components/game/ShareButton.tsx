"use client";

import { useState } from "react";
import type { MemeView } from "@/lib/game/types";
import { share } from "./client";

export default function ShareButton({ meme, className = "btn" }: { meme: MemeView; className?: string }) {
  const [result, setResult] = useState<{ copied: boolean; url: string } | null>(null);

  return (
    <>
      <button type="button" className={className} onClick={async () => setResult(await share(meme))}>Share</button>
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
