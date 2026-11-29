import Link from "next/link";
import { naira } from "@mixmatch/contracts";
import { Avatar, CompatRing, DemoTag, cityName } from "./ui";
import { GenArt } from "./GenArt";
import { PostCard } from "./PostCard";
import { JoinButton } from "./Interactive";

const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" });

export function DropView({ edition, history }: { edition: any; history: { weekStart: string; count: number; personalised: boolean }[] }) {
  const items: any[] = edition.items;
  return (
    <>
      <div className="phead"><span className="eyebrow">Mix Drop · Fridays 6pm WAT</span><h1>Week of {fmt(edition.weekStart)}.</h1>
        <p>{edition.personalised ? "Picked from your Soundprint and the Circles you're in. Every item says why it's here." : "A starter drop: you haven't got much community activity yet. Join a couple of Circles and your next drop will be built around them."}</p></div>
      <div className="cols" style={{ marginTop: 0 }}>
        <div>
          {items.length === 0 && <div className="empty"><b>Nothing from this week is available any more.</b><p>Items disappear if they're deleted or hidden.</p></div>}
          {items.map((it, i) => (
            <section key={i} className="dropitem" aria-label={it.type}>
              <p className="why"><span className="eyebrow">{it.type === "track" ? "Listen" : it.type === "person" ? "Meet" : it.type === "circle" ? "Join" : it.type === "gig" ? "Opportunity" : "Explore"}</span> {it.reason}</p>
              {it.type === "track" && <PostCard post={it.post} signedIn showCircle />}
              {it.type === "person" && <div className="row card"><Avatar p={it.person} size={56} /><div className="grow"><Link href={`/u/${it.person.handle}`} style={{ fontWeight: 800, fontSize: 18 }}>{it.person.name}</Link> <DemoTag show={it.person.demo} /><br /><small style={{ color: "var(--mute)" }}>@{it.person.handle} · {cityName(it.person.city)} · {it.person.roles.join(", ")}</small></div><CompatRing score={it.score} /></div>}
              {it.type === "circle" && <div className="row card"><span className="avatar" style={{ width: 56, height: 56, borderRadius: 14 }}><GenArt seed={it.circle.seed} /></span><div className="grow"><Link href={`/circles/${it.circle.slug}`} style={{ fontWeight: 800, fontSize: 18 }}>{it.circle.name}</Link><br /><small style={{ color: "var(--mute)" }}>{it.circle.blurb}</small></div><JoinButton slug={it.circle.slug} name={it.circle.name} joined={!!it.circle.joined} signedIn /></div>}
              {it.type === "gig" && <Link href="/opportunities" className="card" style={{ display: "block", border: "1.5px dashed var(--gold)" }}><span className="eyebrow" style={{ color: "var(--gold)" }}>{it.gig.kind} · {cityName(it.gig.city)} · {it.gig.date}</span><div style={{ font: "800 22px var(--display)", margin: "6px 0" }}>{it.gig.title}</div><b className="num" style={{ color: "var(--gold)" }}>{naira(it.gig.feeMin)} – {naira(it.gig.feeMax)}</b></Link>}
              {it.type === "artist" && <div className="card"><b style={{ fontSize: 18 }}>{it.name}</b></div>}
            </section>))}
        </div>
        <aside className="side"><div><h2>Earlier drops</h2>
          {history.length <= 1 ? <p style={{ color: "var(--mute)" }}>Your past drops will be kept here.</p> : history.map((h) => <Link key={h.weekStart} href={`/drop/${h.weekStart}`} className="list-row" aria-current={h.weekStart === edition.weekStart ? "page" : undefined} style={{ color: "inherit" }}><span>{fmt(h.weekStart)}{!h.personalised && <small style={{ color: "var(--mute)" }}> · starter</small>}</span><span className="num" style={{ color: "var(--mute)" }}>{h.count} picks</span></Link>)}</div>
          <div><h2>Next drop</h2><p style={{ color: "var(--dim)" }}>Every Friday at 6pm West Africa Time. We'll notify you.</p></div></aside>
      </div>
    </>
  );
}
