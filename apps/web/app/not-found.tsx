import Link from "next/link";
export default function NotFound() {
  return (
    <main style={{ width: "min(560px, 100% - 32px)", margin: "20vh auto", display: "grid", gap: 14 }}>
      <span className="eyebrow">404</span><h1 style={{ fontSize: 44 }}>That page isn't here.</h1>
      <p style={{ color: "var(--dim)" }}>It may have moved, been removed, or never existed.</p>
      <div><Link className="btn btn-primary" href="/discover">Go to Discover</Link></div>
    </main>
  );
}
