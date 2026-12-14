import { requireUser } from "@/lib/auth/session";
import { Uc10EvaluasiPanel } from "@/features/cycles/penggajian/uc10-evaluasi-panel";

export default async function EvaluasiPage() {
  await requireUser("/evaluasi");
  return (
    <main style={{ padding: "24px", maxWidth: "1200px", margin: "0 auto" }}>
      <Uc10EvaluasiPanel periode="2026-10" />
    </main>
  );
}
