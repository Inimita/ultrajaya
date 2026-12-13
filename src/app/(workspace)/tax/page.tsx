import { requireUser } from "@/lib/auth/session";
import { TaxOverviewPanel } from "@/features/tax/tax-overview-panel";

export default async function TaxPage() {
  await requireUser("/tax");

  return (
    <main style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <TaxOverviewPanel />
    </main>
  );
}
