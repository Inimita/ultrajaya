import { requireUser } from "@/lib/auth/session";
import { ReportsPage } from "@/features/reports/overview/page";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireUser("/reports");
  const { tab } = await searchParams;
  return <ReportsPage user={user} initialTab={tab} />;
}
