import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { Wordmark } from "@/components/ui";
import { getMe } from "@/lib/api";
import { safeNext } from "@/lib/safe-next";
export const metadata = { title: "Sign in or create account" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const me = await getMe();
  if (me) redirect(me.profile ? next : `/onboarding?next=${encodeURIComponent(next)}`);
  return (
    <div className="ob">
      <header><Wordmark /></header>
      <main style={{ maxWidth: 520 }}>
        <span className="eyebrow">Sign in or create an account</span>
        <h1>One code. You're in.</h1>
        <p className="sub">New here? Entering your email creates your account. Already a member? The same code signs you back in.</p>
        <AuthForm next={next} />
      </main>
    </div>
  );
}
