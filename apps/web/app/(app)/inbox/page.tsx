import { redirect } from "next/navigation";
import { get, getMe } from "@/lib/api";
import { InboxView } from "@/components/InboxView";
export const metadata = { title: "Booking inbox" };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect("/auth?next=/inbox");
  if (!me.profile) redirect("/onboarding?next=/inbox");
  const [received, sent] = await Promise.all([get<any[]>("/v1/booking-requests?box=received"), get<any[]>("/v1/booking-requests?box=sent")]);
  return <InboxView received={received} sent={sent} />;
}
