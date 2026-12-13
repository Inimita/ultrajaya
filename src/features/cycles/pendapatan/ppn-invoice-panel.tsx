"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { formatRupiahFull } from "./data";
import styles from "./pendapatan.module.css";

interface BackendInvoiceDto {
  id: number;
  invoiceNumber: string;
  customerName: string | null;
  invoiceDate: string;
  dueDate: string;
  subtotal: number;
  discountTotal: number;
  dpp: number;
  dppKomersial?: number;
  dppNilaiLain?: number;
  taxRate: string;
  ppn: number;
  grandTotal: number;
  remainingBalance: number;
  paymentStatus: string;
  invoiceStatus: string;
}

function formatMinorRupiah(minorAmount: number): string {
  return formatRupiahFull(Math.round(Number(minorAmount ?? 0) / 100));
}

export function PpnInvoicePanel() {
  const [rows, setRows] = useState<BackendInvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInvoices = useCallback(async () => {
    try {
      const res = await fetch("/api/backend/revenue/invoices?limit=50", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          nextError:
            json.error || json.message || "Gagal memuat data Customer Invoice",
          nextRows: [] as BackendInvoiceDto[],
        };
      }
      const list = Array.isArray(json.items)
        ? json.items
        : Array.isArray(json.data)
          ? json.data
          : [];
      return { nextError: null, nextRows: list as BackendInvoiceDto[] };
    } catch {
      return {
        nextError: "Tidak dapat terhubung ke endpoint Customer Invoice",
        nextRows: [] as BackendInvoiceDto[],
      };
    }
  }, []);

  const handleReload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchInvoices();
    setError(res.nextError);
    setRows(res.nextRows);
    setLoading(false);
  }, [fetchInvoices]);

  useEffect(() => {
    let cancelled = false;
    void fetchInvoices().then((res) => {
      if (cancelled) return;
      setError(res.nextError);
      setRows(res.nextRows);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchInvoices]);

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div className={styles.cardHeaderStack}>
          <h2 className={styles.cardTitle}>
            Customer Invoice &amp; Rincian PPN Keluaran (Backend Aktual)
          </h2>
          <p className={styles.cardSubtitle}>
            Menampilkan subtotal, diskon, DPP komersial, DPP Nilai Lain (11/12), tarif PPN, nilai PPN, dan total invoice langsung dari backend.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => void handleReload()}
        >
          <RefreshCw size={14} /> Muat Ulang
        </button>
      </div>

      {loading ? (
        <p className={styles.cardSubtitle}>Memuat daftar Customer Invoice...</p>
      ) : error ? (
        <div className={styles.drawerNotice} role="alert">
          {error}
        </div>
      ) : rows.length === 0 ? (
        <p className={styles.cardSubtitle}>Belum ada Customer Invoice di backend.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Invoice &amp; Pelanggan</th>
                <th>Subtotal &amp; Diskon</th>
                <th>DPP Komersial</th>
                <th>DPP Nilai Lain (11/12)</th>
                <th>Tarif &amp; PPN Keluaran</th>
                <th>Total Invoice</th>
                <th>Sisa Tagihan</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((inv) => {
                const dppKomersial = inv.dppKomersial ?? inv.dpp;
                const dppNilaiLain =
                  inv.dppNilaiLain ?? Math.round((dppKomersial * 11) / 12);

                return (
                  <tr key={inv.id}>
                    <td>
                      <div className={styles.cellStack}>
                        <span className={styles.cellMain}>{inv.invoiceNumber}</span>
                        <span className={styles.cellSub}>
                          {inv.customerName ?? "-"} · {inv.invoiceDate}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className={styles.cellStack}>
                        <span>{formatMinorRupiah(inv.subtotal)}</span>
                        <span className={styles.cellSub}>
                          Diskon: {formatMinorRupiah(inv.discountTotal)}
                        </span>
                      </div>
                    </td>
                    <td>{formatMinorRupiah(dppKomersial)}</td>
                    <td>{formatMinorRupiah(dppNilaiLain)}</td>
                    <td>
                      <div className={styles.cellStack}>
                        <strong>{formatMinorRupiah(inv.ppn)}</strong>
                        <span className={styles.cellSub}>Tarif {inv.taxRate}%</span>
                      </div>
                    </td>
                    <td>
                      <strong>{formatMinorRupiah(inv.grandTotal)}</strong>
                    </td>
                    <td>{formatMinorRupiah(inv.remainingBalance)}</td>
                    <td>
                      <span className={styles.cellSub}>{inv.invoiceStatus}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
