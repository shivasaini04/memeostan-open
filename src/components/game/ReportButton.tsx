"use client";

import { useEffect, useState } from "react";
import { post } from "./client";

type Props = { kind: "comeback" | "fight" | "today"; id: string; onReported?: () => void };

/** Two taps, so a slip of the thumb reports nothing. */
export default function ReportButton({ kind, id, onReported }: Props) {
  const [step, setStep] = useState<"idle" | "sure" | "done">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (step !== "sure") return;
    const timer = setTimeout(() => setStep("idle"), 5000);
    return () => clearTimeout(timer);
  }, [step]);

  async function tap() {
    if (step === "idle") return setStep("sure");
    setStep("done");
    try {
      await post("/api/game/report", { kind, id });
      onReported?.();
    } catch (err) {
      setError((err as Error).message);
      setStep("idle");
    }
  }

  if (step === "done") return <span className="report" role="status">Reported</span>;
  return (
    <button type="button" className={`report ${step}`} title={error || undefined} onClick={() => void tap()}>
      {step === "sure" ? "Tap again to report" : error ? "Could not report" : "Report"}
    </button>
  );
}
