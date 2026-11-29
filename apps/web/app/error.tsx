"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main style={{ width: "min(560px, 100% - 32px)", margin: "20vh auto", display: "grid", gap: 14 }}>
      <span className="eyebrow">Something went wrong</span>
      <h1 style={{ fontSize: 44 }}>We couldn't load that.</h1>
      <p style={{ color: "var(--dim)" }}>MixMatch is having trouble reaching its servers. Nothing you entered was lost. Try again in a moment.</p>
      <div><button className="btn btn-primary" onClick={reset}>Try again</button> <a className="btn btn-ghost" href="/">Home</a></div>
    </main>
  );
}
