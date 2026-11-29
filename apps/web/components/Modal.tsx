"use client";
import { useEffect, useRef } from "react";

/** Native <dialog>: focus trap, Esc to close and inert background come from the platform. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    // Clicking the backdrop is a pointer convenience only; keyboard users close with Escape or the Close button, so no key handler is needed.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog ref={ref} aria-labelledby="modal-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <h2 id="modal-title" style={{ fontSize: 28 }}>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>✕</button>
      </div>
      {open && children}
    </dialog>
  );
}
