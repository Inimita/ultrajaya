import { requireUser } from "@/lib/auth/session";
import { JournalsView } from "@/features/finance/journals-view";

export default async function FinanceJournalsPage() {
  const user = await requireUser("/finance/journals");

  return (
    <main style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <JournalsView user={user} />
    </main>
  );
}
