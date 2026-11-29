"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/client";
import { Modal } from "./Modal";
import { useGate } from "./Interactive";
import { useToast } from "./Toast";

const minDate = () => new Date(Date.now() + 86400_000).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

export function BookingDialog({ handle, name, signedIn }: { handle: string; name: string; signedIn: boolean }) {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [done, setDone] = useState(false);
  const gate = useGate(signedIn); const toast = useToast();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const f = new FormData(e.currentTarget);
    const r = await api("POST", "/v1/booking-requests", { handle, date: f.get("date"), budget: Number(f.get("budget")), message: String(f.get("message")) });
    setBusy(false);
    if (r.ok) { setDone(true); toast("Booking request sent"); } else setErr(errMsg(r));
  }
  return (
    <>
      <button className="btn btn-primary" onClick={() => { if (gate()) { setDone(false); setErr(""); setOpen(true); } }}>Request booking</button>
      <Modal open={open} onClose={() => setOpen(false)} title={done ? "Request sent" : `Book ${name}`}>
        {done ? (<><p style={{ color: "var(--dim)", margin: "10px 0 18px" }}>{name} will see your request in their inbox. Track it in your <a href="/inbox" style={{ color: "var(--lagoon)", fontWeight: 700 }}>booking inbox</a>. MixMatch doesn't handle payment, so agree terms directly once they accept.</p><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button></>) : (
          <form onSubmit={submit}>
            <label htmlFor="date">Event date</label><input id="date" name="date" type="date" min={minDate()} className="field" required />
            <label htmlFor="budget">Budget (₦)</label><input id="budget" name="budget" type="number" min={0} max={100000000} step={1} inputMode="numeric" className="field" required />
            <label htmlFor="message">What's the night?</label><textarea id="message" name="message" className="field" required maxLength={600} placeholder="Venue, set length, crowd size" />
            {err && <p role="alert" className="err">{err}</p>}
            <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send request"}</button><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button></div>
          </form>)}
      </Modal>
    </>
  );
}

const REASONS = [{ id: "spam", l: "Spam" }, { id: "scam", l: "Scam or fraud" }, { id: "harassment", l: "Harassment" }, { id: "impersonation", l: "Impersonation" }, { id: "inappropriate", l: "Inappropriate content" }, { id: "other", l: "Something else" }];

/** Report / block for another member. Blocking hides each of you from the other everywhere. */
export function SafetyMenu({ handle, name }: { handle: string; name: string }) {
  const [menu, setMenu] = useState(false); const [dlg, setDlg] = useState<"report" | "block" | null>(null);
  const [reason, setReason] = useState("spam"); const [details, setDetails] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const ref = useRef<HTMLDivElement>(null); const toast = useToast(); const router = useRouter();
  useEffect(() => { if (!menu) return; const f = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false); const k = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false); document.addEventListener("mousedown", f); document.addEventListener("keydown", k); return () => { document.removeEventListener("mousedown", f); document.removeEventListener("keydown", k); }; }, [menu]);
  async function report() { setBusy(true); setErr(""); const r = await api("POST", "/v1/reports", { targetType: "user", targetId: handle, reason, details }); setBusy(false); if (r.ok) { setDlg(null); toast("Report sent. Our team will review it."); } else setErr(errMsg(r)); }
  async function block() { setBusy(true); setErr(""); const r = await api("PUT", `/v1/people/${handle}/block`); setBusy(false); if (r.ok) { setDlg(null); toast(`You blocked ${name}`); router.push("/discover"); router.refresh(); } else setErr(errMsg(r)); }
  return (
    <div className="acct" ref={ref}>
      <button type="button" className="icon-btn" aria-label={`Report or block ${name}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>
      {menu && <div className="menu" role="menu" style={{ right: "auto", left: 0 }}><button role="menuitem" onClick={() => { setMenu(false); setDlg("report"); }}>Report {name}</button><button role="menuitem" onClick={() => { setMenu(false); setDlg("block"); }}>Block {name}</button></div>}
      <Modal open={dlg === "report"} onClose={() => setDlg(null)} title={`Report ${name}`}>
        <fieldset className="fieldset"><legend>What's wrong?</legend>{REASONS.map((r) => <label key={r.id} className="check" style={{ margin: "8px 0" }}><input type="radio" name="reason" checked={reason === r.id} onChange={() => setReason(r.id)} /><span>{r.l}</span></label>)}</fieldset>
        <label htmlFor="details">Details (optional)</label><textarea id="details" className="field" maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} />
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy} onClick={report}>{busy ? "Sending…" : "Send report"}</button><button className="btn btn-ghost" onClick={() => setDlg(null)}>Cancel</button></div>
      </Modal>
      <Modal open={dlg === "block"} onClose={() => setDlg(null)} title={`Block ${name}?`}>
        <p style={{ color: "var(--dim)", margin: "10px 0" }}>You won't see each other in Discover, Circles or gigs. Follows are removed and pending requests between you are cancelled. You can unblock any time in Settings.</p>
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row" style={{ marginTop: 8 }}><button className="btn btn-danger" disabled={busy} onClick={block}>{busy ? "Blocking…" : "Block"}</button><button className="btn btn-ghost" onClick={() => setDlg(null)}>Cancel</button></div>
      </Modal>
    </div>
  );
}

/** Starts (or reopens) a private conversation. The server decides eligibility; failures are explained, never silent. */
export function MessageButton({ handle, signedIn }: { handle: string; signedIn: boolean }) {
  const gate = useGate(signedIn); const router = useRouter(); const toast = useToast(); const [busy, setBusy] = useState(false);
  async function go() {
    if (!gate() || busy) return; setBusy(true);
    const r = await api("POST", "/v1/conversations", { handle }); setBusy(false);
    if (r.ok) router.push(`/messages/${r.data.id}`); else toast(errMsg(r), "err");
  }
  return <button className="btn btn-ghost" disabled={busy} onClick={go}>{busy ? "Opening…" : "Message"}</button>;
}
