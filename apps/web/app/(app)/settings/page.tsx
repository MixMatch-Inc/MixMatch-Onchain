import { redirect } from "next/navigation";
import { get, getCities, getMe, getSession } from "@/lib/api";
import { SettingsView } from "@/components/SettingsView";
export const metadata = { title: "Settings & privacy" };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect("/auth?next=/settings");
  const session = await getSession();
  const [cities, sessions, blocks, prefs, decisions] = await Promise.all([getCities(), get<any[]>("/v1/auth/sessions"), me.profile ? get<any[]>("/v1/me/blocks") : Promise.resolve([]), me.profile ? get<any[]>("/v1/me/notification-preferences") : Promise.resolve([]), me.profile ? get<any[]>("/v1/me/decisions") : Promise.resolve([])]);
  return <SettingsView email={me.account.email} profile={me.profile} cities={cities} sessions={sessions} blocks={blocks} prefs={prefs} decisions={decisions} recentAuth={!!session.recentAuth} />;
}
