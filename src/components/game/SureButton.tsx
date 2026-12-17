"use client";

import { useEffect, useState } from "react";

type Props = { className: string; sure: string; onSure: () => void; children: React.ReactNode };

/** Two taps, so a slip of the thumb ends nothing. */
export default function SureButton({ className, sure, onSure, children }: Props) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setAsked(false), 5000);
    return () => clearTimeout(timer);
  }, [asked]);
  return (
    <button type="button" className={className} onClick={() => (asked ? onSure() : setAsked(true))}>
      {asked ? sure : children}
    </button>
  );
}
