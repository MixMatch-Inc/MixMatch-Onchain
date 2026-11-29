"use client";
import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { api, errMsg } from "@/lib/client";
import { useToast } from "./Toast";

/** Sends signed-out visitors to sign in, then back to where they were. */
export function useGate(signedIn: boolean) {
  const router = useRouter(); const path = usePathname();
  return (): boolean => { if (!signedIn) { router.push(`/auth?next=${encodeURIComponent(path)}`); return false; } return true; };
}

/** Optimistic toggle backed by PUT/DELETE; rolls back and explains on failure. */
function useToggle(initial: boolean, signedIn: boolean, url: string) {
  const [on, setOn] = useState(initial); const [busy, setBusy] = useState(false);
  const toast = useToast(); const gate = useGate(signedIn);
  const toggle = async () => {
    if (!gate() || busy) return;
    const next = !on; setOn(next); setBusy(true);
    const r = await api(next ? "PUT" : "DELETE", url);
    setBusy(false);
    if (!r.ok) { setOn(!next); toast(errMsg(r), "err"); return false; }
    return next;
  };
  return { on, busy, toggle };
}

export function JoinButton({ slug, name, joined, signedIn }: { slug: string; name: string; joined: boolean; signedIn: boolean }) {
  const { on, busy, toggle } = useToggle(joined, signedIn, `/v1/circles/${slug}/membership`); const toast = useToast(); const router = useRouter();
  return <button className="btn btn-primary btn-sm" aria-pressed={on} disabled={busy} onClick={async () => { const r = await toggle(); if (r !== undefined) { toast(r ? `You joined ${name}` : `You left ${name}`); router.refresh(); } }}>{on ? "Joined ✓" : "Join Circle"}</button>;
}
export function SaveDrop({ id, base, saved, signedIn }: { id: string; base: number; saved: boolean; signedIn: boolean }) {
  const { on, busy, toggle } = useToggle(saved, signedIn, `/v1/drops/${id}/save`);
  const count = base + (on === saved ? 0 : on ? 1 : -1);
  return <button className="save num" aria-pressed={on} disabled={busy} onClick={() => toggle()}>{on ? "Saved" : "Save"} · {count}</button>;
}
export function FollowButton({ handle, following, signedIn, small = false, ghost = true }: { handle: string; following: boolean; signedIn: boolean; small?: boolean; ghost?: boolean }) {
  const { on, busy, toggle } = useToggle(following, signedIn, `/v1/people/${handle}/follow`);
  return <button className={`btn ${ghost && !on ? "btn-ghost" : on ? "" : "btn-primary"} ${small ? "btn-sm" : ""}`} aria-pressed={on} disabled={busy} onClick={() => toggle()}>{on ? "Following" : "Follow"}</button>;
}
