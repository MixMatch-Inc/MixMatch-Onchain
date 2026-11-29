import { redirect } from "next/navigation";
import { get, getMe } from "@/lib/api";
import { ConversationList } from "@/components/Messaging";
export const metadata = { title: "Messages" };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect("/auth?next=/messages");
  if (!me.profile) redirect("/onboarding?next=/messages");
  return <ConversationList initial={await get<any[]>("/v1/conversations")} />;
}
