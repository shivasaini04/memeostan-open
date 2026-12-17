"use client";

import { useEffect, useRef, useState } from "react";

type Props = { className: string; sure: string; onSure: () => void; children: React.ReactNode };

const GUARD_MS = 450;

/** Two taps, not a double tap, so a slip of the thumb ends nothing. */
export default function SureButton({ className, sure, onSure, children }: Props) {
  const [asked, setAsked] = useState(false);
  const askedAt = useRef(0);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(false), 5000);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <button type="button" className={className} onClick={() => {
        if (!asked) {
          askedAt.current = performance.now();
          setAsked(true);
        } else if (performance.now() - askedAt.current > GUARD_MS) onSure();
      }}>
      {asked ? sure : children}
    </button>
  );
}
