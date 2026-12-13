"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { PpnKeluaranReport } from "./ppn-keluaran-report";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/penggajian/penggajian.module.css";

interface PPh21LaporanResponse {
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
  const [pph21, setPph21] = useState<PPh21LaporanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPph21 = useCallback(async () => {
    const q = tahun ? `?tahun_periode=${encodeURIComponent(tahun)}` : "";
    try {
      const res = await fetch(`/api/backend/perpajakan/pph21/laporan${q}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          nextError: json.error || json.message || "Gagal memuat laporan PPh 21",
          nextData: null as PPh21LaporanResponse | null,
        };
      }
      return {
        nextError: null,
        nextData: (json.data ?? null) as PPh21LaporanResponse | null,
      };
    } catch {
      return {
        nextError: "Tidak dapat terhubung ke endpoint laporan PPh 21",
        nextData: null as PPh21LaporanResponse | null,
      };
    }
  }, [tahun]);

  const handleReload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchPph21();
    setError(res.nextError);
    setPph21(res.nextData);
    setLoading(false);
  }, [fetchPph21]);

  useEffect(() => {
    let cancelled = false;
    void fetchPph21().then((res) => {
      if (cancelled) return;
      setError(res.nextError);
      setPph21(res.nextData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchPph21]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          className={tab === "ppn" ? styles.primaryButton : styles.secondaryButton}
          onClick={() => setTab("ppn")}
        >
          Laporan PPN Keluaran (Pendapatan)
        </button>
        <button
          type="button"
          className={tab === "pph21" ? styles.primaryButton : styles.secondaryButton}
          onClick={() => setTab("pph21")}
        >
          Laporan PPh 21 (Penggajian)
        </button>
      </div>

      {tab === "ppn" ? (
        <PpnKeluaranReport />
      ) : (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardHeaderStack}>
              <h1 className={styles.cardTitle}>Laporan PPh 21 (Siklus Penggajian)</h1>
              <p className={styles.cardSubtitle}>
                Rekap total PPh 21 dipotong, disetor, dan sisa yang belum disetorkan per periode.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <label htmlFor="tax-pph21-tahun" className={styles.cellSub}>
                Tahun:
              </label>
              <input
                id="tax-pph21-tahun"
                type="number"
                min={2000}
                max={2100}
                value={tahun}
                onChange={(e) => setTahun(e.target.value)}
                style={{ width: 90, padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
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
            <p className={styles.cardSubtitle}>Memuat laporan PPh 21...</p>
          ) : error ? (
            <div className={styles.drawerNotice} role="alert">
              {error}
            </div>
          ) : !pph21 ? (
            <p className={styles.cardSubtitle}>Data laporan PPh 21 belum tersedia.</p>
          ) : (
            <>
              <div className={styles.statusTrioGrid} style={{ marginBottom: 16 }}>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Total PPh 21 Dipotong</span>
                  <strong style={{ fontSize: 18 }}>
                    {formatRupiahFull(pph21.ringkasan.total_pph21_dipotong)}
                  </strong>
                </div>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Total PPh 21 Disetor</span>
                  <strong style={{ fontSize: 18 }}>
                    {formatRupiahFull(pph21.ringkasan.total_pph21_disetor)}
                  </strong>
                </div>
                <div className={styles.statusCard}>
                  <span className={styles.statusCardLabel}>Sisa Belum Disetor</span>
                  <strong style={{ fontSize: 18 }}>
                    {formatRupiahFull(pph21.ringkasan.sisa_belum_disetor)}
                  </strong>
                </div>
              </div>

              {pph21.rekap_periode.length === 0 ? (
                <p className={styles.cardSubtitle}>
                  Belum ada data pemotongan PPh 21 pada tahun {tahun}.
                </p>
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
                          <td>
                            {String(row.bulan_periode).padStart(2, "0")}/{row.tahun_periode}
                          </td>
                          <td>{row.jumlah_karyawan_terpotong} orang</td>
                          <td>{formatRupiahFull(row.total_pph21_dipotong)}</td>
                          <td>{formatRupiahFull(row.total_pph21_disetor)}</td>
                          <td>
                            <strong>{formatRupiahFull(row.sisa_belum_disetor)}</strong>
                          </td>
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
