"use client";

import { useState } from "react";
import { share } from "./client";

type Props = { what: Parameters<typeof share>[0]; className?: string; children?: React.ReactNode };

export default function ShareButton({ what, className = "btn", children = "Share" }: Props) {
  const [result, setResult] = useState<{ copied: boolean; url: string } | null>(null);

  return (
    <>
      <button type="button" className={className} onClick={async () => setResult(await share(what))}>{children}</button>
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
