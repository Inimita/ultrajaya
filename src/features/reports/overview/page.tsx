"use client";
import { useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Download,
  CircleCheck,
  RefreshCw,
  Clock3,
} from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import { canViewCycle } from "@/lib/auth/permissions";
import { CYCLES, type CycleKey } from "@/shared/cycles";
import { JournalsView } from "@/features/finance/journals-view";
import { CycleTaxJournalPanel } from "@/features/cycles/cycle-tax-journal-panel";
import styles from "@/components/foundation.module.css";
/** Presentation fixtures transcribed from the supplied report reference, not live workflow records. */
const referenceTasks = [
  { task: "Cek stok pesanan", stage: "Pemrosesan Pesanan" },
  { task: "Cocokkan surat jalan dan faktur", stage: "Penagihan" },
  { task: "Tindak lanjuti pembayaran", stage: "Penerimaan Pembayaran" },
];
const statuses = [
  { label: "Selesai", count: 14, icon: CircleCheck },
  { label: "Sedang Berjalan", count: 6, icon: RefreshCw },
  { label: "Belum Dimulai", count: 4, icon: Clock3 },
];
export function ReportsPage({
  user,
  initialTab,
}: {
  user: User;
  initialTab?: string;
}) {
  const allowedCycles = CYCLES.filter((item) => canViewCycle(user, item.key));
  const [mainTab, setMainTab] = useState<"laporan" | "buku-besar">(
    initialTab === "buku-besar" ? "buku-besar" : "laporan",
  );
  const [cycle, setCycle] = useState<CycleKey>(
    () => allowedCycles[0]?.key ?? "pendapatan",
  );
  const [status, setStatus] = useState("Sedang Berjalan");
  const activeCycle = allowedCycles.some((item) => item.key === cycle)
    ? cycle
    : allowedCycles[0]?.key;
  const rows =
    activeCycle === "pendapatan" && status === "Sedang Berjalan"
      ? referenceTasks
      : [];
  function download() {
    const csv =
      "\uFEFFTugas,Tahap,Status\n" +
      rows
        .map((row) =>
          [row.task, row.stage, status]
            .map((value) => '"' + value.replaceAll('"', '""') + '"')
            .join(","),
        )
        .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `laporan-${cycle}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section>
      <header className={styles.banner}>
        <h1>Laporan &amp; Buku Besar</h1>
      </header>
      <div
        className={styles.reportTabs}
        role="tablist"
        aria-label="Pilih jenis laporan"
        style={{ marginBottom: 16 }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === "laporan"}
          onClick={() => setMainTab("laporan")}
        >
          Laporan per Cycle
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === "buku-besar"}
          onClick={() => setMainTab("buku-besar")}
        >
          Buku Besar
        </button>
      </div>

      {mainTab === "buku-besar" ? (
        <JournalsView user={user} />
      ) : allowedCycles.length === 0 || !activeCycle ? (
        <section className={styles.reportDetail}>
          <div className={styles.reportDetailHeader}>
            <h2>Laporan per Cycle</h2>
          </div>
          <p style={{ padding: "12px 0", color: "#475569" }}>
            Akun Anda belum memiliki penugasan siklus aktif untuk melihat laporan jurnal per cycle. Silakan buka tab <strong>Buku Besar</strong> atau <strong>Pajak</strong>.
          </p>
        </section>
      ) : (
        <>
          <div
            className={styles.reportTabs}
            role="tablist"
            aria-label="Siklus laporan"
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              e.preventDefault();
              const index = allowedCycles.findIndex((item) => item.key === activeCycle);
              const next =
                allowedCycles[
                  (index + (e.key === "ArrowRight" ? 1 : allowedCycles.length - 1)) %
                    allowedCycles.length
                ];
              if (!next) return;
              setCycle(next.key);
              document.getElementById(`report-tab-${next.key}`)?.focus();
            }}
          >
            {allowedCycles.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                tabIndex={activeCycle === item.key ? 0 : -1}
                aria-selected={activeCycle === item.key}
                aria-controls="report-panel"
                id={`report-tab-${item.key}`}
                onClick={() => setCycle(item.key)}
              >
                {item.title}
              </button>
            ))}
          </div>
          <div
            id="report-panel"
            role="tabpanel"
            aria-labelledby={`report-tab-${activeCycle}`}
          >
            <div className={styles.reportToolbar}>
              <label htmlFor="report-period">Periode</label>
              <div className={styles.periodControl}>
                <CalendarDays size={25} aria-hidden />
                <select id="report-period" defaultValue="november">
                  <option value="november">1–16 Nov 2026</option>
                </select>
              </div>
              <button
                type="button"
                className={styles.exportButton}
                onClick={download}
              >
                <Download size={26} aria-hidden />
                Ekspor
              </button>
            </div>
            <div className={styles.reportStats}>
              {statuses.map((item) => (
                <button
                  type="button"
                  className={styles.statButton}
                  key={item.label}
                  aria-pressed={status === item.label}
                  onClick={() => setStatus(item.label)}
                >
                  <item.icon aria-hidden />
                  <span>{item.label}</span>
                  <strong>{activeCycle === "pendapatan" ? item.count : "—"}</strong>
                </button>
              ))}
            </div>
            <section className={styles.reportDetail}>
              <div className={styles.reportDetailHeader}>
                <h2>Rincian Tugas</h2>
                <span className={styles.pill}>{status}</span>
              </div>
              <div className={styles.reportTable}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tugas</th>
                      <th scope="col">Tahap</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.task}>
                        <td>{row.task}</td>
                        <td>{row.stage}</td>
                        <td>
                          <span className={styles.pill}>{status}</span>
                        </td>
                        <td>
                          <Link href={`/cycles/${activeCycle}`}>Lihat detail</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!rows.length && <div className={styles.reportEmpty} />}
              </div>
              {rows.length > 0 && (
                <p className={styles.reportFoot}>Menampilkan 3 dari 6 tugas</p>
              )}
            </section>
            <CycleTaxJournalPanel cycle={activeCycle} />
          </div>
        </>
      )}
    </section>
  );
}
