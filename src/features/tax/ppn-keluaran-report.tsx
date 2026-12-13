"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/pendapatan/pendapatan.module.css";

interface LaporanInvoiceItem {
  invoice_id: number;
  invoice_number: string;
  invoice_date: string;
  customer_name: string | null;
  subtotal: number;
  discount_amount: number;
  dpp_komersial: number;
  dpp_nilai_lain: number;
  tarif_persen: number;
  ppn: number;
  total_amount: number;
  invoice_status: string;
  core_sync_status: string;
  efaktur_number: string | null;
}

interface RekapPeriodeItem {
  tahun_periode: number;
  bulan_periode: number;
  total_dpp_komersial: number;
  total_dpp_nilai_lain: number;
  total_ppn_keluaran: number;
  total_ppn_koreksi_retur: number;
  neto_ppn_keluaran: number;
  jumlah_invoice_aktif: number;
  daftar_invoice: LaporanInvoiceItem[];
}

interface LaporanPPNResponse {
  ringkasan: {
    total_dpp_komersial: number;
    total_dpp_nilai_lain: number;
    total_ppn_keluaran: number;
    total_ppn_koreksi_retur: number;
    neto_ppn_keluaran: number;
  };
  rekap_periode: RekapPeriodeItem[];
}

export function PpnKeluaranReport() {
  const [tahun, setTahun] = useState("2026");
  const [data, setData] = useState<LaporanPPNResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLaporan = useCallback(async () => {
    const q = tahun ? `?tahun_periode=${encodeURIComponent(tahun)}` : "";
    try {
      const res = await fetch(`/api/backend/perpajakan/ppn-keluaran/laporan${q}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          nextError:
            json.error || json.message || "Gagal memuat laporan PPN Keluaran",
          nextData: null as LaporanPPNResponse | null,
        };
      }
      return {
        nextError: null,
        nextData: (json.data ?? null) as LaporanPPNResponse | null,
      };
    } catch {
      return {
        nextError: "Tidak dapat terhubung ke endpoint laporan PPN Keluaran",
        nextData: null as LaporanPPNResponse | null,
      };
    }
  }, [tahun]);

  const handleReload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchLaporan();
    setError(res.nextError);
    setData(res.nextData);
    setLoading(false);
  }, [fetchLaporan]);

  useEffect(() => {
    let cancelled = false;
    void fetchLaporan().then((res) => {
      if (cancelled) return;
      setError(res.nextError);
      setData(res.nextData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLaporan]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h1 className={styles.cardTitle}>Laporan PPN Keluaran (Siklus Pendapatan)</h1>
            <p className={styles.cardSubtitle}>
              Rekapitulasi DPP Komersial, DPP Nilai Lain (11/12), dan PPN Keluaran (12%) berdasarkan masa pajak penerbitan Customer Invoice.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label htmlFor="ppn-tahun" className={styles.cellSub}>
              Tahun:
            </label>
            <input
              id="ppn-tahun"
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
          <p className={styles.cardSubtitle}>Memuat laporan PPN Keluaran...</p>
        ) : error ? (
          <div className={styles.drawerNotice} role="alert">
            {error}
          </div>
        ) : !data ? (
          <p className={styles.cardSubtitle}>Data laporan PPN Keluaran belum tersedia.</p>
        ) : (
          <>
            <div className={styles.kpiGrid} style={{ marginBottom: 18 }}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Total DPP Komersial</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(data.ringkasan.total_dpp_komersial)}
                </strong>
              </article>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Total DPP Nilai Lain (11/12)</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(data.ringkasan.total_dpp_nilai_lain)}
                </strong>
              </article>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Total PPN Keluaran</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(data.ringkasan.total_ppn_keluaran)}
                </strong>
              </article>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Neto PPN Keluaran (Setelah Retur)</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(data.ringkasan.neto_ppn_keluaran)}
                </strong>
              </article>
            </div>

            {data.rekap_periode.length === 0 ? (
              <p className={styles.cardSubtitle}>
                Belum ada transaksi PPN Keluaran pada tahun {tahun}.
              </p>
            ) : (
              <div style={{ display: "grid", gap: 18 }}>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Masa Pajak</th>
                        <th>Invoice Aktif</th>
                        <th>DPP Komersial</th>
                        <th>DPP Nilai Lain</th>
                        <th>PPN Keluaran</th>
                        <th>Koreksi Retur</th>
                        <th>Neto PPN</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rekap_periode.map((p) => (
                        <tr key={`${p.tahun_periode}-${p.bulan_periode}`}>
                          <td>
                            {String(p.bulan_periode).padStart(2, "0")}/{p.tahun_periode}
                          </td>
                          <td>{p.jumlah_invoice_aktif} faktur</td>
                          <td>{formatRupiahFull(p.total_dpp_komersial)}</td>
                          <td>{formatRupiahFull(p.total_dpp_nilai_lain)}</td>
                          <td>{formatRupiahFull(p.total_ppn_keluaran)}</td>
                          <td>{formatRupiahFull(p.total_ppn_koreksi_retur)}</td>
                          <td>
                            <strong>{formatRupiahFull(p.neto_ppn_keluaran)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {data.rekap_periode.map((p) => (
                  <div key={`detail-${p.tahun_periode}-${p.bulan_periode}`}>
                    <h3 className={styles.cardTitle} style={{ fontSize: 15, marginBottom: 8 }}>
                      Rincian Faktur Masa {String(p.bulan_periode).padStart(2, "0")}/
                      {p.tahun_periode}
                    </h3>
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>No. Invoice</th>
                            <th>Pelanggan</th>
                            <th>Subtotal</th>
                            <th>Diskon</th>
                            <th>DPP Komersial</th>
                            <th>DPP Nilai Lain</th>
                            <th>Tarif</th>
                            <th>PPN</th>
                            <th>Total</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.daftar_invoice.map((inv) => (
                            <tr key={inv.invoice_id}>
                              <td>
                                <div className={styles.cellStack}>
                                  <span className={styles.cellMain}>{inv.invoice_number}</span>
                                  <span className={styles.cellSub}>{inv.invoice_date}</span>
                                </div>
                              </td>
                              <td>{inv.customer_name ?? "-"}</td>
                              <td>{formatRupiahFull(inv.subtotal)}</td>
                              <td>{formatRupiahFull(inv.discount_amount)}</td>
                              <td>{formatRupiahFull(inv.dpp_komersial)}</td>
                              <td>{formatRupiahFull(inv.dpp_nilai_lain)}</td>
                              <td>{inv.tarif_persen}%</td>
                              <td>
                                <strong>{formatRupiahFull(inv.ppn)}</strong>
                              </td>
                              <td>{formatRupiahFull(inv.total_amount)}</td>
                              <td>{inv.invoice_status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
