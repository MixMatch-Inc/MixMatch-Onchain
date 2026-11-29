import Link from "next/link";
import { notFound } from "next/navigation";
import { NotFound, getCircle, getSession } from "@/lib/api";
import { GenArt } from "@/components/GenArt";
import { Avatar, cityName } from "@/components/ui";
import { JoinButton } from "@/components/Interactive";
import { CircleFeed } from "@/components/CircleFeed";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; try { return { title: (await getCircle(slug)).circle.name }; } catch { return { title: "Circle" }; } }

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let data; try { data = await getCircle(slug); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
  const session = await getSession();
  const signedIn = session.authenticated && !!session.handle;
  const { circle: c, drops, nextCursor, members, lead, locked, canPost } = data;
  return (
    <>
      <div className="cover-band">
        <GenArt seed={c.seed} />
        <div className="in">
          <span className="eyebrow">{cityName(c.city)} · {c.sound} · Circle{c.visibility === "members" ? " · Members only" : ""}</span>
          <h1>{c.name}</h1>
          <p style={{ maxWidth: "56ch" }}>{c.blurb}</p>
          <div className="row wrapx"><JoinButton slug={c.slug} name={c.name} joined={!!c.joined} signedIn={signedIn} /><span className="num" style={{ fontWeight: 700 }}>{c.members.toLocaleString("en-NG")} {c.members === 1 ? "member" : "members"}</span></div>
        </div>
      </div>
      <div className="cols">
        {locked ? (
          <section aria-labelledby="locked"><h2 id="locked" style={{ fontSize: 28 }}>Members only</h2>
            <div className="notice" style={{ marginTop: 12 }}><p><b>Posts in this Circle are private to its members.</b> Join to read and share. Joining is open to any signed-in member; there is no approval step yet.</p>
              {!signedIn && <p style={{ marginTop: 10 }}><Link href={`/auth?next=/circles/${c.slug}`} style={{ color: "var(--lagoon)", fontWeight: 700 }}>Sign in</Link> first.</p>}</div></section>
        ) : (
          <CircleFeed slug={c.slug} circleName={c.name} initial={drops} nextCursor={nextCursor} canPost={canPost} signedIn={signedIn} />
        )}
        <aside className="side">
          {c.next && <div><h2>Next up</h2><div className="event"><span className="eyebrow" style={{ color: "var(--gold)" }}>{c.next.when}</span><b>{c.next.title}</b><small style={{ color: "var(--mute)" }}>{c.next.where}</small></div></div>}
          <div><h2>Circle norms</h2><ol className="rules">{c.rules.map((r) => <li key={r}>{r}</li>)}</ol></div>
          {lead && <div><h2>Led by</h2><Link href={`/u/${lead.handle}`} className="mini" style={{ borderTop: 0 }}><Avatar p={lead} size={44} /><div className="grow"><b>{lead.name}</b><small>@{lead.handle}</small></div></Link></div>}
          {members.length > 0 && <div><h2>Members on MixMatch</h2><div className="faces">{members.slice(0, 8).map((m) => <Avatar key={m.handle} p={m} size={40} />)}</div></div>}
        </aside>
      </div>
    </>
  );
}
