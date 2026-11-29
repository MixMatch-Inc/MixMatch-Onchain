"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseMusicLink, type Drop } from "@mixmatch/contracts";
import { api, errMsg } from "@/lib/client";
import { GenArt } from "./GenArt";
import { DemoTag } from "./ui";
import { SaveDrop } from "./Interactive";
import { MusicLink } from "./MusicLink";
import { Modal } from "./Modal";
import { ReportModal } from "./Report";
import { useToast } from "./Toast";

const KINDS = [{ id: "track", l: "Track" }, { id: "album", l: "Album" }, { id: "playlist", l: "Playlist" }, { id: "artist", l: "Artist" }, { id: "note", l: "Just a thought" }];

/** Create/edit form shared by the composer and the edit dialog. Validates the link client-side for instant feedback; the server re-validates everything. */
export function PostForm({ initial, onSubmit, submitLabel, onCancel }: { initial?: Partial<Drop>; onSubmit: (b: any) => Promise<string | null>; submitLabel: string; onCancel?: () => void }) {
  const [kind, setKind] = useState(initial?.kind ?? "track"); const [title, setTitle] = useState(initial?.title ?? ""); const [artist, setArtist] = useState(initial?.artist ?? "");
  const [note, setNote] = useState(initial?.note ?? ""); const [link, setLink] = useState(initial?.url ?? "");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const linkErr = link.trim() && !parseMusicLink(link).ok ? "Use a link from Spotify, Apple Music, YouTube, SoundCloud, Audiomack, Boomplay, Bandcamp, TIDAL or Deezer (https only)." : "";
  async function go(e: React.FormEvent) {
    e.preventDefault(); if (busy || linkErr) return; setBusy(true); setErr("");
    const m = await onSubmit({ kind, title, artist, note, link });
    setBusy(false); if (m) setErr(m); else if (!initial) { setTitle(""); setArtist(""); setNote(""); setLink(""); }
  }
  const id = initial?.id ?? "new";
  return (
    <form onSubmit={go} className="formgrid">
      <div className="two">
        <div><label htmlFor={`k-${id}`}>What are you sharing?</label><select id={`k-${id}`} className="field" value={kind} onChange={(e) => setKind(e.target.value as any)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.l}</option>)}</select></div>
        {kind !== "note" && <div><label htmlFor={`t-${id}`}>Title</label><input id={`t-${id}`} className="field" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
      </div>
      {kind !== "note" && <><label htmlFor={`a-${id}`}>Artist</label><input id={`a-${id}`} className="field" maxLength={120} value={artist} onChange={(e) => setArtist(e.target.value)} />
        <label htmlFor={`l-${id}`}>Listening link (optional)</label><input id={`l-${id}`} className="field" type="url" inputMode="url" maxLength={500} placeholder="https://open.spotify.com/…" value={link} onChange={(e) => setLink(e.target.value)} aria-invalid={!!linkErr} aria-describedby={`lh-${id}`} />
        <p id={`lh-${id}`} className="help" style={{ color: linkErr ? "var(--ember)" : undefined }}>{linkErr || "We link out to the service; MixMatch doesn't host or play the audio."}</p></>}
      <label htmlFor={`n-${id}`}>{kind === "note" ? "What's on your mind?" : "Why does it matter?"}</label>
      <textarea id={`n-${id}`} className="field" required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="help" aria-live="polite">{note.length}/500</p>
      {err && <p role="alert" className="err">{err}</p>}
      <div className="row"><button className="btn btn-primary" disabled={busy || !!linkErr}>{busy ? "Saving…" : submitLabel}</button>{onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

export function PostCard({ post, signedIn, showCircle = false, onChanged }: { post: Drop; signedIn: boolean; showCircle?: boolean; onChanged?: (p: Drop | null) => void }) {
  const [editing, setEditing] = useState(false); const [reporting, setReporting] = useState(false); const [confirmDel, setConfirmDel] = useState(false);
  const toast = useToast(); const router = useRouter();
  const edit = async (b: any) => { const r = await api("PATCH", `/v1/posts/${post.id}`, b); if (!r.ok) return errMsg(r); setEditing(false); onChanged?.(r.data); toast("Post updated"); return null; };
  const del = async () => { const r = await api("DELETE", `/v1/posts/${post.id}`); if (r.ok) { setConfirmDel(false); onChanged?.(null); toast("Post deleted"); router.refresh(); } else toast(errMsg(r), "err"); };
  return (
    <article className="drow" aria-label={post.title || "Post"}>
      <div className="cover"><GenArt seed={(post.title || post.note).length * 17 + post.artist.length} /></div>
      <div>
        {(post.title || post.artist) && <h3>{post.title}{post.artist && <span style={{ color: "var(--mute)", fontWeight: 500 }}> · {post.artist}</span>}</h3>}
        <p className="note" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{post.note}</p>
        <div className="row wrapx" style={{ marginTop: 8, gap: 10 }}>
          <MusicLink url={post.url} providerName={post.providerName} />
          <small style={{ color: "var(--mute)" }}><DemoTag show={post.demo} /> <Link href={`/u/${post.by}`} style={{ color: "var(--bone)", fontWeight: 700 }}>@{post.by}</Link>{showCircle && post.circleName && <> in <Link href={`/circles/${post.circle}`} style={{ color: "var(--bone)", fontWeight: 700 }}>{post.circleName}</Link></>} · <Link href={`/posts/${post.id}`} style={{ color: "inherit", textDecoration: "underline" }}>{post.ago === "now" ? "just now" : `${post.ago} ago`}</Link>{post.edited && " · edited"}</small>
        </div>
        <div className="row wrapx" style={{ marginTop: 6 }}>
          {post.mine ? <><button className="btn btn-quiet btn-sm" onClick={() => setEditing(true)}>Edit</button><button className="btn btn-quiet btn-sm" onClick={() => setConfirmDel(true)}>Delete</button></>
            : signedIn && !post.demo && <button className="btn btn-quiet btn-sm" onClick={() => setReporting(true)}>Report</button>}
        </div>
      </div>
      <SaveDrop id={post.id} base={post.saves} saved={!!post.saved} signedIn={signedIn} />
      <Modal open={editing} onClose={() => setEditing(false)} title="Edit post"><PostForm initial={post} submitLabel="Save changes" onSubmit={edit} onCancel={() => setEditing(false)} /></Modal>
      <Modal open={confirmDel} onClose={() => setConfirmDel(false)} title="Delete this post?"><p style={{ color: "var(--dim)", margin: "10px 0" }}>It will disappear for everyone, including from Mix Drops and saved lists. This can't be undone.</p><div className="row"><button className="btn btn-danger" onClick={del}>Delete post</button><button className="btn btn-ghost" onClick={() => setConfirmDel(false)}>Cancel</button></div></Modal>
      <ReportModal open={reporting} onClose={() => setReporting(false)} targetType="post" targetId={post.id} title="Report this post" />
    </article>
  );
}
