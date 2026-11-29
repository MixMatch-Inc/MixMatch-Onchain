import { Shell, type ShellUser } from "@/components/Shell";
import { getMe } from "@/lib/api";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  const user: ShellUser | null = me ? { handle: me.profile?.handle ?? null, name: me.profile?.name ?? me.account.email, seed: me.profile?.seed ?? 3, isStaff: me.account.isStaff, suspended: me.profile?.suspended } : null;
  return <Shell user={user}>{children}</Shell>;
}
