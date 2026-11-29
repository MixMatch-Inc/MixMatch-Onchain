"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/client";

export function AuthForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [cool, setCool] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (cool <= 0) return; const t = setTimeout(() => setCool(cool - 1), 1000); return () => clearTimeout(t); }, [cool]);
  useEffect(() => { if (step === "code") codeRef.current?.focus(); }, [step]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault(); if (busy) return; setBusy(true); setErr("");
    const r = await api("POST", "/v1/auth/request-code", { email: email.trim(), consent });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    setStep("code"); setCool(30); setCode("");
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr("");
    const r = await api("POST", "/v1/auth/verify", { email: email.trim(), code: code.trim() });
    if (!r.ok) { setBusy(false); setErr(errMsg(r)); return; }
    const me = await api("GET", "/v1/me");
    router.replace(me.data?.profile ? next : `/onboarding?next=${encodeURIComponent(next)}`);
    router.refresh();
  }

  if (step === "email") return (
    <form onSubmit={send} noValidate={false} className="auth-card">
      <label htmlFor="email">Email</label>
      <input id="email" className="field" type="email" required autoComplete="email" inputMode="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="email-help" />
      <p id="email-help" className="help">We'll email you a 6-digit code. No password to remember.</p>
      <label className="check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required /><span>I'm 18 or over and I accept the <a href="/legal/terms">Terms</a> and <a href="/legal/privacy">Privacy Policy</a>.</span></label>
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn btn-primary" disabled={busy || !consent || !email}>{busy ? "Sending…" : "Email me a code"}</button>
    </form>
  );
  return (
    <form onSubmit={verify} className="auth-card">
      <p className="help" style={{ marginTop: 0 }}>We sent a 6-digit code to <b>{email}</b>. It works once and expires in 10 minutes.</p>
      <label htmlFor="code">6-digit code</label>
      <input id="code" ref={codeRef} className="field code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      {err && <p role="alert" className="err">{err}</p>}
      <button className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Verify and continue"}</button>
      <div className="row wrapx" style={{ marginTop: 14 }}>
        <button type="button" className="btn btn-ghost btn-sm" disabled={cool > 0 || busy} onClick={() => send()}>{cool > 0 ? `Resend in ${cool}s` : "Resend code"}</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setStep("email"); setErr(""); }}>Use a different email</button>
      </div>
    </form>
  );
}
