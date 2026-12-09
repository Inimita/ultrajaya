
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { canViewCycle } from "@/lib/auth/permissions";
import { CYCLES } from "@/shared/cycles";
import { DashboardPage } from "@/features/dashboard/overview/page";

export default async function Page() {
  const user = await requireUser("/dashboard");

  // Cari siklus pertama yang memang boleh diakses pengguna.
  const firstCycle = CYCLES.find((cycle) =>
    canViewCycle(user, cycle.key),
  );

  if (firstCycle) {
    redirect(firstCycle.path);
  }

  // Jika tidak punya akses cycle:read pada siklus mana pun.
  return <DashboardPage />;
}