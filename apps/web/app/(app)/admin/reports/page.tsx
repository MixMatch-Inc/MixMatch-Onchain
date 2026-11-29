import { notFound, redirect } from "next/navigation";
import { get, getMe } from "@/lib/api";
import { AdminConsole, MfaGate } from "@/components/AdminConsole";
export const metadata = { title: "Moderation" };

export default async function Page() {
  const me = await getMe();
  if (!me) redirect("/auth?next=/admin/reports");
  if (!me.account.isStaff) notFound(); // the existence of the console is not revealed to members
  const mfa = await get<{ required: boolean; enrolled: boolean; pendingEnrollment: boolean; verified: boolean }>("/v1/staff/mfa");
  if (mfa.required && !mfa.verified) return <MfaGate enrolled={mfa.enrolled} />;
  const [open, appeals, ops] = await Promise.all([get<any[]>("/v1/admin/reports?status=open"), get<any[]>("/v1/admin/appeals?status=open"), get<any>("/v1/admin/ops")]);
  return <AdminConsole initialReports={open} initialAppeals={appeals} ops={ops} />;
}
