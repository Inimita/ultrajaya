"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/pendapatan/pendapatan.module.css";

interface InvoiceItem {
  invoice_id: number;
  invoice_number: string;
  invoice_date: string;
  customer_name: string | null;
  dpp_komersial: number;
  dpp_nilai_lain: number;
  tarif_persen: number;
  ppn: number;
  total_amount: number;
  invoice_status: string;
}

interface TaxPeriod {
  tahun_periode: number;
  bulan_periode: number;
  total_dpp_komersial: number;
  total_dpp_nilai_lain: number;
  total_ppn_keluaran: number;
  total_ppn_koreksi_retur: number;
  neto_ppn_keluaran: number;
  jumlah_invoice_aktif: number;
  daftar_invoice: InvoiceItem[];
}

interface PpnReport {
  ringkasan: {
    total_dpp_komersial: number;
    total_dpp_nilai_lain: number;
    total_ppn_keluaran: number;
    total_ppn_koreksi_retur: number;
    neto_ppn_keluaran: number;
  };
  rekap_periode: TaxPeriod[];
}

export function PpnKeluaranReport() {
  const [tahun, setTahun] = useState("2026");
  const [data, setData] = useState<PpnReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLaporan = useCallback(async () => {
    const q = tahun ? `?tahun_periode=${encodeURIComponent(tahun)}` : "";
    try {
      const res = await fetch(`/api/backend/perpajakan/ppn-keluaran/laporan${q}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        return {
          error: json.error || json.message || "Gagal memuat laporan PPN Keluaran",
          data: null as PpnReport | null,
        };
      }
      return { error: null, data: (json.data ?? null) as PpnReport | null };
    } catch {
      return {
        error: "Tidak dapat terhubung ke endpoint laporan PPN Keluaran",
        data: null as PpnReport | null,
      };
    }
  }, [tahun]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchLaporan();
    setError(result.error);
    setData(result.data);
    setLoading(false);
  }, [fetchLaporan]);

  useEffect(() => {
    let cancelled = false;
    void fetchLaporan().then((result) => {
      if (cancelled) return;
      setError(result.error);
      setData(result.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLaporan]);

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div className={styles.cardHeaderStack}>
          <h1 className={styles.cardTitle}>Laporan PPN Keluaran</h1>
          <p className={styles.cardSubtitle}>
            Rekap DPP komersial, DPP nilai lain, PPN keluaran, dan koreksi retur berdasarkan masa pajak.
          </p>
        </div>
        <div className={styles.filterBarRight}>
          <label htmlFor="ppn-tahun" className={styles.filterLabel}>Tahun</label>
          <input
            id="ppn-tahun"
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
        <p className={styles.cardSubtitle}>Memuat laporan PPN Keluaran...</p>
      ) : error ? (
        <div className={styles.drawerNotice} role="alert">{error}</div>
      ) : !data ? (
        <p className={styles.cardSubtitle}>Data laporan PPN Keluaran belum tersedia.</p>
      ) : (
        <>
          <div className={styles.kpiGrid} style={{ marginBottom: 18 }}>
            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>DPP Komersial</span>
              <strong className={styles.kpiValue}>{formatRupiahFull(data.ringkasan.total_dpp_komersial)}</strong>
            </article>
            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>DPP Nilai Lain</span>
              <strong className={styles.kpiValue}>{formatRupiahFull(data.ringkasan.total_dpp_nilai_lain)}</strong>
            </article>
            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>PPN Keluaran</span>
              <strong className={styles.kpiValue}>{formatRupiahFull(data.ringkasan.total_ppn_keluaran)}</strong>
            </article>
            <article className={styles.kpiCard}>
              <span className={styles.kpiLabel}>Neto Setelah Retur</span>
              <strong className={styles.kpiValue}>{formatRupiahFull(data.ringkasan.neto_ppn_keluaran)}</strong>
            </article>
          </div>

          {data.rekap_periode.length === 0 ? (
            <p className={styles.cardSubtitle}>Belum ada transaksi PPN Keluaran pada tahun {tahun}.</p>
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
                    {data.rekap_periode.map((period) => (
                      <tr key={`${period.tahun_periode}-${period.bulan_periode}`}>
                        <td>{String(period.bulan_periode).padStart(2, "0")}/{period.tahun_periode}</td>
                        <td>{period.jumlah_invoice_aktif} faktur</td>
                        <td>{formatRupiahFull(period.total_dpp_komersial)}</td>
                        <td>{formatRupiahFull(period.total_dpp_nilai_lain)}</td>
                        <td>{formatRupiahFull(period.total_ppn_keluaran)}</td>
                        <td>{formatRupiahFull(period.total_ppn_koreksi_retur)}</td>
                        <td><strong>{formatRupiahFull(period.neto_ppn_keluaran)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {data.rekap_periode.map((period) => (
                <div key={`detail-${period.tahun_periode}-${period.bulan_periode}`}>
                  <h3 className={styles.cardTitle} style={{ fontSize: 15, marginBottom: 8 }}>
                    Rincian Faktur Masa {String(period.bulan_periode).padStart(2, "0")}/{period.tahun_periode}
                  </h3>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>No. Invoice</th>
                          <th>Pelanggan</th>
                          <th>DPP Komersial</th>
                          <th>DPP Nilai Lain</th>
                          <th>Tarif</th>
                          <th>PPN</th>
                          <th>Total</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {period.daftar_invoice.map((invoice) => (
                          <tr key={invoice.invoice_id}>
                            <td>
                              <div className={styles.cellStack}>
                                <span className={styles.cellMain}>{invoice.invoice_number}</span>
                                <span className={styles.cellSub}>{invoice.invoice_date}</span>
                              </div>
                            </td>
                            <td>{invoice.customer_name ?? "-"}</td>
                            <td>{formatRupiahFull(invoice.dpp_komersial)}</td>
                            <td>{formatRupiahFull(invoice.dpp_nilai_lain)}</td>
                            <td>{invoice.tarif_persen}%</td>
                            <td><strong>{formatRupiahFull(invoice.ppn)}</strong></td>
                            <td>{formatRupiahFull(invoice.total_amount)}</td>
                            <td>{invoice.invoice_status}</td>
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
  );
}
