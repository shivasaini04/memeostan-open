"use client";

import { useEffect, useRef } from "react";

/** A panel over the page, from the bottom on a phone. Escape or a tap outside closes it. */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === dialog.current && onClose()}
    >
      <div className="sheet-body">
        <div className="row spread">
          <h2 id="sheet-title">{title}</h2>
          <button type="button" className="btn plain" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
