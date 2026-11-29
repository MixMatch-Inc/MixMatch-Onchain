"use client";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { Modal } from "./Modal";
import { useToast } from "./Toast";

export const REASONS = [{ id: "spam", l: "Spam" }, { id: "scam", l: "Scam or fraud" }, { id: "harassment", l: "Harassment" }, { id: "impersonation", l: "Impersonation" }, { id: "inappropriate", l: "Inappropriate content" }, { id: "other", l: "Something else" }];

/** Report dialog for any supported target. The server verifies the reporter may see the target; the UI only collects the reason. */
export function ReportModal({ open, onClose, targetType, targetId, title }: { open: boolean; onClose: () => void; targetType: "user" | "post" | "message" | "gig" | "booking"; targetId: string; title: string }) {
  const [reason, setReason] = useState("spam"); const [details, setDetails] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const toast = useToast();
  async function send() {
    setBusy(true); setErr("");
    const r = await api("POST", "/v1/reports", { targetType, targetId, reason, details });
    setBusy(false);
    if (r.ok) { onClose(); toast("Report sent. Our team will review it."); } else setErr(errMsg(r));
  }
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <fieldset className="fieldset"><legend>What's wrong?</legend>{REASONS.map((r) => <label key={r.id} className="check" style={{ margin: "8px 0" }}><input type="radio" name={`reason-${targetId}`} checked={reason === r.id} onChange={() => setReason(r.id)} /><span>{r.l}</span></label>)}</fieldset>
      <label htmlFor={`details-${targetId}`}>Details (optional)</label><textarea id={`details-${targetId}`} className="field" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
      {err && <p role="alert" className="err">{err}</p>}
      <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send report"}</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}
