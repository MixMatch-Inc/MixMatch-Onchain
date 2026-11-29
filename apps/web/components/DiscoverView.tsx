"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { compat as score, type Artist, type City, type Compat, type Drop, type Person, type Role } from "@mixmatch/contracts";
import { useDraft } from "@/lib/me";
import { Avatar, Chip, CompatRing, DemoTag, cityName } from "./ui";
import { GenArt } from "./GenArt";
import { FollowButton } from "./Interactive";
import { PostCard } from "./PostCard";

const ROLES: { id: Role | "all"; label: string }[] = [{ id: "all", label: "Everyone" }, { id: "dj", label: "DJs" }, { id: "producer", label: "Producers" }, { id: "vocalist", label: "Vocalists" }, { id: "songwriter", label: "Writers" }, { id: "promoter", label: "Promoters" }];
interface Row { person: Person; compat: Compat | null }

export function DiscoverView({ mode, rows, drops, artists, cities, viewer, following }: { mode: "ranked" | "public"; rows: Row[]; drops: Drop[]; artists: Artist[]; cities: City[]; viewer: string | null; following: string[] }) {
  const draft = useDraft(artists);
  const [tab, setTab] = useState<"people" | "music">("people");
  const [city, setCity] = useState("all");
  const [role, setRole] = useState<Role | "all">("all");
  const signedIn = !!viewer;

  const ranked = useMemo(() => {
    const base = mode === "public" && draft ? rows.map((r) => ({ ...r, compat: score(draft, r.person, artists) })).sort((a, b) => (b.compat?.score ?? 0) - (a.compat?.score ?? 0)) : rows;
    return base.filter(({ person: p }) => (city === "all" || p.city === city) && (role === "all" || p.roles.includes(role)));
  }, [rows, draft, artists, mode, city, role]);
  const [top, ...rest] = ranked;
  const personalised = mode === "ranked" || !!draft;

  return (
    <>
      <div className="phead">
        <span className="eyebrow">Discover</span>
        <h1>People and music, with reasons.</h1>
        <p>{mode === "ranked" ? "Ranked against your Soundprint." : draft ? "Ranked against your draft Soundprint. Create an account to save it." : <>Browse who's here. <Link href="/onboarding" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Build your Soundprint →</Link> to rank by taste.</>}</p>
      </div>
      <div className="tabs" role="tablist" aria-label="Discover">
        <button role="tab" aria-selected={tab === "people"} onClick={() => setTab("people")}>People</button>
        <button role="tab" aria-selected={tab === "music"} onClick={() => setTab("music")}>Music drops</button>
      </div>

      {tab === "people" && <>
        <div className="filters">
          <div><div className="label" id="fc">City</div><div className="scroll-x" role="group" aria-labelledby="fc">
            {[{ slug: "all", name: "All Nigeria" }, ...cities].map((c) => <button key={c.slug} className="toggle" aria-pressed={city === c.slug} onClick={() => setCity(c.slug)}>{c.name}</button>)}</div></div>
          <div><div className="label" id="fr">Role</div><div className="scroll-x" role="group" aria-labelledby="fr">
            {ROLES.map((r) => <button key={r.id} className="toggle" aria-pressed={role === r.id} onClick={() => setRole(r.id)}>{r.label}</button>)}</div></div>
        </div>
        {!top && <div className="empty"><b>{rows.length === 0 ? "No one's here yet." : "No one matches those filters yet."}</b><p>{rows.length === 0 ? "MixMatch is opening city by city. Build your Soundprint and join a Circle to be among the first." : <>Try All Nigeria, or <Link href="/circles" style={{ color: "var(--lagoon)" }}>browse Circles</Link>.</>}</p></div>}
        {top && <article className="top-match" aria-label={personalised ? "Top match" : "Featured"}>
          <div className="art-wrap"><GenArt seed={top.person.seed} label={`${top.person.name} artwork`} /></div>
          <div className="body">
            <span className="eyebrow">{personalised ? "Closest to you right now" : "On MixMatch"} <DemoTag show={top.person.demo} /></span>
            <h2>{top.person.name}</h2>
            <p className="handle">@{top.person.handle} · {cityName(top.person.city)} · {top.person.roles.join(", ")}</p>
            {top.person.bio && <p style={{ color: "var(--dim)" }}>{top.person.bio}</p>}
            {top.compat && <div className="chips">{top.compat.reasons.map((r) => <Chip key={r}>{r}</Chip>)}</div>}
            <div className="row" style={{ marginTop: 6 }}>{top.compat && <CompatRing score={top.compat.score} size={60} />}
              {top.person.handle !== viewer && <FollowButton handle={top.person.handle} following={following.includes(top.person.handle)} signedIn={signedIn} small ghost={false} />}
              <Link className="btn btn-ghost btn-sm" href={`/u/${top.person.handle}`}>View profile</Link></div>
          </div>
        </article>}
        <div className="plist">
          {rest.map(({ person: p, compat: c }) => (
            <div className="prow" key={p.handle}>
              <Link href={`/u/${p.handle}`} aria-label={`${p.name}'s profile`}><Avatar p={p} size={56} /></Link>
              <div className="meta">
                <Link href={`/u/${p.handle}`} className="name">{p.name}</Link> <DemoTag show={p.demo} />
                <div className="sub">@{p.handle} · {cityName(p.city)} · {p.roles.join(", ")}</div>
                {c && <div className="chips">{c.reasons.slice(0, 2).map((r) => <Chip key={r}>{r}</Chip>)}</div>}
              </div>
              <div className="acts">{p.handle !== viewer && <span className="hide-sm"><FollowButton handle={p.handle} following={following.includes(p.handle)} signedIn={signedIn} small /></span>}{c && <CompatRing score={c.score} />}</div>
            </div>))}
        </div>
      </>}

      {tab === "music" && <div style={{ marginTop: 12 }}>
        {drops.length === 0 && <div className="empty"><b>No drops yet.</b><p>Drops appear here when Circle members share tracks. Join a Circle to see them first.</p></div>}
        {drops.map((d) => <PostCard key={d.id} post={d} signedIn={signedIn} showCircle />)}
      </div>}
    </>
  );
}
