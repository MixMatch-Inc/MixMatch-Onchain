"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Avatar, Wordmark } from "./ui";
import { api } from "@/lib/client";

export interface ShellUser { handle: string | null; name: string; seed: number; isStaff: boolean; suspended?: boolean }

const I = {
  discover: <path d="M12 3a9 9 0 100 18 9 9 0 000-18zm3.5 5.5l-2 5-5 2 2-5 5-2z" />,
  circles: <path d="M8 11a3 3 0 100-6 3 3 0 000 6zm8 0a3 3 0 100-6 3 3 0 000 6zM3 19c0-3 2.5-5 5-5s5 2 5 5M11 19c0-3 2.5-5 5-5s5 2 5 5" />,
  drop: <path d="M12 3c3.5 4.2 6 7 6 10.2A6 6 0 016 13.2C6 10 8.5 7.2 12 3z" />,
  gigs: <path d="M4 8h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4V8zm10 0v10" />,
  me: <path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 3.6-7 8-7s8 3 8 7" />,
};
const items = [
  { href: "/discover", label: "Discover", i: I.discover }, { href: "/circles", label: "Circles", i: I.circles },
  { href: "/drop", label: "Mix Drop", i: I.drop }, { href: "/opportunities", label: "Gigs", i: I.gigs }, { href: "/soundprint", label: "Soundprint", i: I.me },
];
const Icon = ({ d }: { d: React.ReactNode }) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>;

/** Polls the unread counters while the tab is visible. */
function useCounts(enabled: boolean) {
  const [c, set] = useState({ notifications: 0, messages: 0 });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => { if (document.hidden) return; const r = await api("GET", "/v1/me/counts"); if (alive && r.ok) set(r.data); };
    load(); const t = setInterval(load, 30_000); document.addEventListener("visibilitychange", load); window.addEventListener("mm:counts", load);
    return () => { alive = false; clearInterval(t); document.removeEventListener("visibilitychange", load); window.removeEventListener("mm:counts", load); };
  }, [enabled]);
  return c;
}
const Bell = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 17h12l-1.5-2V11a4.5 4.5 0 10-9 0v4L6 17zm4 3h4" /></svg>;
const Mail = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></svg>;
function IconLink({ href, label, count, children }: { href: string; label: string; count: number; children: React.ReactNode }) {
  return <Link href={href} className="bell" aria-label={count ? `${label}, ${count} unread` : label}>{children}{count > 0 && <span className="dot" aria-hidden>{count > 9 ? "9+" : count}</span>}</Link>;
}

function AccountMenu({ user }: { user: ShellUser | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); ref.current?.querySelector("button")?.focus(); return; }
      const list = items(); if (!list.length || !ref.current?.contains(document.activeElement)) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length].focus(); };
      if (e.key === "ArrowDown") go(i + 1); else if (e.key === "ArrowUp") go(i < 0 ? list.length - 1 : i - 1);
      else if (e.key === "Home") go(0); else if (e.key === "End") go(list.length - 1);
    };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!user) return <Link href="/auth" className="btn btn-primary btn-sm">Sign in</Link>;
  const out = async () => { await api("POST", "/v1/auth/logout"); setOpen(false); router.push("/"); router.refresh(); };
  return (
    <div className="acct" ref={ref}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={user.handle ? `Account menu for @${user.handle}` : "Account menu"} onClick={() => setOpen(!open)} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setTimeout(() => ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(), 0); } }}>
        <Avatar p={{ seed: user.seed, name: user.name }} size={32} /><span>{user.handle ? `@${user.handle}` : "Account"}</span>
      </button>
      {open && <div className="menu" role="menu">
        {user.handle && <Link role="menuitem" href="/soundprint" onClick={() => setOpen(false)}>My Soundprint</Link>}
        {user.handle && <Link role="menuitem" href="/inbox" onClick={() => setOpen(false)}>Booking inbox</Link>}
        {user.handle && <Link role="menuitem" href="/drop" onClick={() => setOpen(false)}>Mix Drop history</Link>}
        {user.handle && <Link role="menuitem" href={`/u/${user.handle}`} onClick={() => setOpen(false)}>My public profile</Link>}
        <Link role="menuitem" href="/settings" onClick={() => setOpen(false)}>Settings &amp; privacy</Link>
        {user.isStaff && <Link role="menuitem" href="/admin/reports" onClick={() => setOpen(false)}>Moderation</Link>}
        <button role="menuitem" onClick={out}>Sign out</button>
      </div>}
    </div>
  );
}

export function Shell({ children, user }: { children: React.ReactNode; user: ShellUser | null }) {
  const path = usePathname();
  const cur = (h: string) => (path === h || path.startsWith(h + "/") ? "page" : undefined);
  const counts = useCounts(!!user?.handle);
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="rail" aria-label="Primary">
        <Wordmark />
        {items.map((n) => <Link key={n.href} className="nav" href={n.href} aria-current={cur(n.href)}><Icon d={n.i} />{n.label}</Link>)}
        {user?.handle && <Link className="nav" href="/inbox" aria-current={cur("/inbox")}><Icon d={<path d="M4 8h16v10H4zM9 8V6h6v2" />} />Bookings</Link>}
        {user?.handle && <Link className="nav" href="/messages" aria-current={cur("/messages")}><Icon d={<path d="M4 6h16v12H4zM4 7l8 6 8-6" />} />Messages{counts.messages > 0 && <span className="chip" style={{ marginLeft: "auto", color: "var(--ember)" }}>{counts.messages}</span>}</Link>}
        {user?.handle && <Link className="nav" href="/notifications" aria-current={cur("/notifications")}><Icon d={<path d="M6 17h12l-1.5-2V11a4.5 4.5 0 10-9 0v4L6 17zm4 3h4" />} />Notifications{counts.notifications > 0 && <span className="chip" style={{ marginLeft: "auto", color: "var(--ember)" }}>{counts.notifications}</span>}</Link>}
        <div className="grow" />
        <AccountMenu user={user} />
      </aside>
      <div className="topbar"><Wordmark /><div className="topicons">{user?.handle && <><IconLink href="/messages" label="Messages" count={counts.messages}><Mail /></IconLink><IconLink href="/notifications" label="Notifications" count={counts.notifications}><Bell /></IconLink></>}<AccountMenu user={user} /></div></div>
      <main id="main" className="main">{user?.suspended && <div className="banner" role="alert" style={{ margin: "-20px -16px 20px" }}>Your profile is suspended. <Link href="/settings#appeals">Review the decision and appeal</Link>.</div>}{children}</main>
      <nav className="bottomnav" aria-label="Primary">
        {items.map((n) => <Link key={n.href} href={n.href} aria-current={cur(n.href)}><Icon d={n.i} />{n.label}</Link>)}
      </nav>
    </div>
  );
}
