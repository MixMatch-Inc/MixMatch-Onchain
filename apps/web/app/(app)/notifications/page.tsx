import { redirect } from "next/navigation";
import { get, getMe } from "@/lib/api";
import { NotificationsView } from "@/components/NotificationsView";
export const metadata = { title: "Notifications" };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect("/auth?next=/notifications");
  if (!me.profile) redirect("/onboarding?next=/notifications");
  const first = await get<{ items: any[]; nextCursor: string | null }>("/v1/me/notifications?limit=20");
  return <NotificationsView initial={first.items} nextCursor={first.nextCursor} />;
}
