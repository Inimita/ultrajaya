"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/penggajian/penggajian.module.css";

type CycleType = "pendapatan" | "pengeluaran" | "produksi" | "penggajian";

interface CycleTaxJournalState {
  taxSummary: Array<{ label: string; value: string }>;
  journalRows: Array<{
    id: string;
    date: string;
    description: string;
    amount: string;
    status: string;
  }>;
  error: string | null;
}

export function CycleTaxJournalPanel({ cycle }: { cycle: CycleType }) {
  const [state, setState] = useState<CycleTaxJournalState>({
    taxSummary: [],
    journalRows: [],
    error: null,
  });
  const [loading, setLoading] = useState(true);

  const fetchCycleData = useCallback(async (): Promise<CycleTaxJournalState> => {
    try {
      if (cycle === "pendapatan") {
        const [taxRes, invRes] = await Promise.allSettled([
          fetch("/api/backend/perpajakan/ppn-keluaran/laporan?tahun_periode=2026", {
            cache: "no-store",
          }),
          fetch("/api/backend/revenue/invoices?limit=10", { cache: "no-store" }),
        ]);

        const taxSummary: CycleTaxJournalState["taxSummary"] = [];
        if (taxRes.status === "fulfilled" && taxRes.value.ok) {
          const json = await taxRes.value.json();
          const r = json.data?.ringkasan;
          if (r) {
            taxSummary.push(
              { label: "DPP Komersial", value: formatRupiahFull(Number(r.total_dpp_komersial ?? 0)) },
              { label: "DPP Nilai Lain (11/12)", value: formatRupiahFull(Number(r.total_dpp_nilai_lain ?? 0)) },
              { label: "Neto PPN Keluaran (12%)", value: formatRupiahFull(Number(r.neto_ppn_keluaran ?? 0)) }
            );
          }
        }

        const journalRows: CycleTaxJournalState["journalRows"] = [];
        if (invRes.status === "fulfilled" && invRes.value.ok) {
          const json = await invRes.value.json();
          const items = Array.isArray(json.items) ? json.items : [];
          for (const inv of items.slice(0, 10)) {
            journalRows.push({
              id: String(inv.invoiceNumber ?? inv.id),
              date: String(inv.invoiceDate ?? "-"),
              description: `Piutang & PPN Keluaran (${inv.customerName ?? "-"})`,
              amount: formatRupiahFull(Math.round(Number(inv.grandTotal ?? 0) / 100)),
              status: String(inv.coreSyncStatus?.status ?? inv.invoiceStatus ?? "-"),
            });
          }
        }
        return { taxSummary, journalRows, error: null };
      }

      if (cycle === "penggajian") {
        const [taxRes, jrnRes] = await Promise.allSettled([
          fetch("/api/backend/perpajakan/pph21/laporan?tahun_periode=2026", {
            cache: "no-store",
          }),
          fetch("/api/backend/penggajian/jurnal", { cache: "no-store" }),
        ]);

        const taxSummary: CycleTaxJournalState["taxSummary"] = [];
        if (taxRes.status === "fulfilled" && taxRes.value.ok) {
          const json = await taxRes.value.json();
          const r = json.data?.ringkasan;
          if (r) {
            taxSummary.push(
              { label: "PPh 21 Dipotong", value: formatRupiahFull(Number(r.total_pph21_dipotong ?? 0)) },
              { label: "PPh 21 Disetor", value: formatRupiahFull(Number(r.total_pph21_disetor ?? 0)) },
              { label: "Sisa Belum Disetor", value: formatRupiahFull(Number(r.sisa_belum_disetor ?? 0)) }
            );
          }
        }

        const journalRows: CycleTaxJournalState["journalRows"] = [];
        if (jrnRes.status === "fulfilled" && jrnRes.value.ok) {
          const json = await jrnRes.value.json();
          const items = Array.isArray(json.data) ? json.data : [];
          for (const row of items.slice(0, 10)) {
            journalRows.push({
              id: `JRN-${row.id_jurnal}`,
              date: String(row.tgl_jurnal ?? "-"),
              description: `Payroll #${row.id_penggajian} (Akun #${row.akun_id})`,
              amount: formatRupiahFull(Number(row.debit || row.kredit || 0)),
              status: String(row.status_posting ?? "-"),
            });
          }
        }
        return { taxSummary, journalRows, error: null };
      }

      if (cycle === "pengeluaran") {
        const jrnRes = await fetch(
          "/api/backend/siklus-pengeluaran/akuntansi/jurnal",
          { cache: "no-store" }
        );
        const journalRows: CycleTaxJournalState["journalRows"] = [];
        if (jrnRes.ok) {
          const json = await jrnRes.json();
          const items = Array.isArray(json.data?.items)
            ? json.data.items
            : Array.isArray(json.data)
              ? json.data
              : [];
          for (const row of items.slice(0, 10)) {
            journalRows.push({
              id: String(row.nomor_jurnal ?? `#${row.id_jurnal ?? row.id ?? "-"}`),
              date: String(row.tgl_jurnal ?? row.tanggal ?? "-"),
              description: String(row.deskripsi ?? row.keterangan ?? "Jurnal Pengeluaran"),
              amount: formatRupiahFull(Number(row.total_debit ?? 0)),
              status: String(row.status_posting ?? "-"),
            });
          }
        }
        return {
          taxSummary: [
            { label: "PPN Masukan / PPh 22 & 23", value: "Tersedia di Buku Besar & Pajak" },
          ],
          journalRows,
          error: null,
        };
      }

      return {
        taxSummary: [
          { label: "Laporan Pajak Produksi", value: "Lihat ringkasan pada halaman Pajak" },
        ],
        journalRows: [],
        error: null,
      };
    } catch {
      return {
        taxSummary: [],
        journalRows: [],
        error: "Gagal memuat laporan pajak dan jurnal siklus.",
      };
    }
  }, [cycle]);

  const handleReload = useCallback(async () => {
    setLoading(true);
    const next = await fetchCycleData();
    setState(next);
    setLoading(false);
  }, [fetchCycleData]);

  useEffect(() => {
    let cancelled = false;
    void fetchCycleData().then((next) => {
      if (cancelled) return;
      setState(next);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCycleData]);

  return (
    <section className={styles.card} style={{ marginTop: 20 }}>
      <div className={styles.cardHeader}>
        <div className={styles.cardHeaderStack}>
          <h2 className={styles.cardTitle}>
            Laporan Pajak &amp; Jurnal Siklus ({cycle.toUpperCase()})
          </h2>
          <p className={styles.cardSubtitle}>
            Ringkasan laporan pajak dan jurnal untuk siklus {cycle}.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Link href="/tax" className={styles.secondaryButton}>
            Buka Pajak
          </Link>
          <Link href="/reports?tab=buku-besar" className={styles.secondaryButton}>
            Buka Buku Besar
          </Link>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void handleReload()}
          >
            <RefreshCw size={14} /> Muat Ulang
          </button>
        </div>
      </div>

      {loading ? (
        <p className={styles.cardSubtitle}>Memuat laporan pajak dan jurnal siklus...</p>
      ) : state.error ? (
        <div className={styles.drawerNotice} role="alert">
          {state.error}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {state.taxSummary.length > 0 && (
            <div className={styles.statusTrioGrid}>
              {state.taxSummary.map((item) => (
                <div key={item.label} className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          )}

          {state.journalRows.length === 0 ? (
            <p className={styles.cardSubtitle}>
              Belum ada entri jurnal yang tercatat untuk siklus {cycle}.
            </p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Referensi</th>
                    <th>Tanggal</th>
                    <th>Deskripsi</th>
                    <th>Nominal</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {state.journalRows.map((row, idx) => (
                    <tr key={`${row.id}-${idx}`}>
                      <td>{row.id}</td>
                      <td>{row.date}</td>
                      <td>{row.description}</td>
                      <td>{row.amount}</td>
                      <td>{row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
