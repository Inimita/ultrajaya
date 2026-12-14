"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PpnKeluaranReport } from "./ppn-keluaran-report";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/penggajian/penggajian.module.css";

interface PPh21Report {
  ringkasan: {
    total_pph21_dipotong: number;
    total_pph21_disetor: number;
    sisa_belum_disetor: number;
  };
  rekap_periode: Array<{
    tahun_periode: number;
    bulan_periode: number;
    total_pph21_dipotong: number;
    total_pph21_disetor: number;
    sisa_belum_disetor: number;
    status_setoran: string;
    jumlah_karyawan_terpotong: number;
  }>;
}

export function TaxOverviewPanel() {
  const [tab, setTab] = useState<"ppn" | "pph21">("ppn");
  const [tahun, setTahun] = useState("2026");
  const [pph21, setPph21] = useState<PPh21Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPph21 = useCallback(async () => {
    const q = tahun ? `?tahun_periode=${encodeURIComponent(tahun)}` : "";
    try {
      const res = await fetch(`/api/backend/perpajakan/pph21/laporan${q}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        return {
          error: json.error || json.message || "Gagal memuat laporan PPh 21",
          data: null as PPh21Report | null,
        };
      }
      return { error: null, data: (json.data ?? null) as PPh21Report | null };
    } catch {
      return {
        error: "Tidak dapat terhubung ke endpoint laporan PPh 21",
        data: null as PPh21Report | null,
      };
    }
  }, [tahun]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchPph21();
    setError(result.error);
    setPph21(result.data);
    setLoading(false);
  }, [fetchPph21]);

  useEffect(() => {
    let cancelled = false;
    void fetchPph21().then((result) => {
      if (cancelled) return;
      setError(result.error);
      setPph21(result.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPph21]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          className={tab === "ppn" ? styles.primaryButton : styles.secondaryButton}
          onClick={() => setTab("ppn")}
        >
          Laporan PPN Keluaran
        </button>
        <button
          type="button"
          className={tab === "pph21" ? styles.primaryButton : styles.secondaryButton}
          onClick={() => setTab("pph21")}
        >
          Laporan PPh 21
        </button>
      </div>

      {tab === "ppn" ? (
        <PpnKeluaranReport />
      ) : (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardHeaderStack}>
              <h1 className={styles.cardTitle}>Laporan PPh 21</h1>
              <p className={styles.cardSubtitle}>
                Rekap pemotongan, penyetoran, dan sisa PPh 21 per periode penggajian.
              </p>
            </div>
            <div className={styles.filterBarRight}>
              <label htmlFor="tax-pph21-tahun" className={styles.filterLabel}>Tahun</label>
              <input
                id="tax-pph21-tahun"
                type="number"
                min={2000}
                max={2100}
                value={tahun}
                onChange={(event) => setTahun(event.target.value)}
                style={{ width: 90, padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
              <button type="button" className={styles.secondaryButton} onClick={() => void reload()}>
                <RefreshCw size={14} /> Muat Ulang
              </button>
            </div>
          </div>

          {loading ? (
            <p className={styles.cardSubtitle}>Memuat laporan PPh 21...</p>
          ) : error ? (
            <div className={styles.drawerNotice} role="alert">{error}</div>
          ) : !pph21 ? (
            <p className={styles.cardSubtitle}>Data laporan PPh 21 belum tersedia.</p>
          ) : (
            <>
              <div className={styles.statusTrioGrid} style={{ marginBottom: 16 }}>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Total PPh 21 Dipotong</span>
                  <strong style={{ fontSize: 18 }}>{formatRupiahFull(pph21.ringkasan.total_pph21_dipotong)}</strong>
                </div>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Total PPh 21 Disetor</span>
                  <strong style={{ fontSize: 18 }}>{formatRupiahFull(pph21.ringkasan.total_pph21_disetor)}</strong>
                </div>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Sisa Belum Disetor</span>
                  <strong style={{ fontSize: 18 }}>{formatRupiahFull(pph21.ringkasan.sisa_belum_disetor)}</strong>
                </div>
              </div>

              {pph21.rekap_periode.length === 0 ? (
                <p className={styles.cardSubtitle}>Belum ada data pemotongan PPh 21 pada tahun {tahun}.</p>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Periode</th>
                        <th>Karyawan Terpotong</th>
                        <th>Total Dipotong</th>
                        <th>Total Disetor</th>
                        <th>Sisa Belum Disetor</th>
                        <th>Status Setoran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pph21.rekap_periode.map((row) => (
                        <tr key={`${row.tahun_periode}-${row.bulan_periode}`}>
                          <td>{String(row.bulan_periode).padStart(2, "0")}/{row.tahun_periode}</td>
                          <td>{row.jumlah_karyawan_terpotong} orang</td>
                          <td>{formatRupiahFull(row.total_pph21_dipotong)}</td>
                          <td>{formatRupiahFull(row.total_pph21_disetor)}</td>
                          <td><strong>{formatRupiahFull(row.sisa_belum_disetor)}</strong></td>
                          <td>{row.status_setoran}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
