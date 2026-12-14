"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import { canViewCycle } from "@/lib/auth/permissions";
import { formatRupiahFull } from "@/features/cycles/pendapatan/data";
import styles from "@/features/cycles/penggajian/penggajian.module.css";

interface PenggajianJurnalRow {
  id_jurnal: number;
  id_penggajian: number;
  akun_id: number;
  tgl_jurnal: string;
  debit: number;
  kredit: number;
  status_posting: string;
}

interface PengeluaranJurnalRow {
  id_jurnal?: number;
  id?: number;
  nomor_jurnal?: string;
  tgl_jurnal?: string;
  tanggal?: string;
  deskripsi?: string;
  keterangan?: string;
  status_posting?: string;
  total_debit?: number;
  total_kredit?: number;
}

export function JournalsView({ user }: { user: User }) {
  const canPenggajian = canViewCycle(user, "penggajian");
  const canPengeluaran = canViewCycle(user, "pengeluaran");
  const canPendapatan = canViewCycle(user, "pendapatan");
  const canProduksi = canViewCycle(user, "produksi");

  const [gajiJurnal, setGajiJurnal] = useState<PenggajianJurnalRow[]>([]);
  const [pengeluaranJurnal, setPengeluaranJurnal] = useState<PengeluaranJurnalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchJournals = useCallback(async () => {
    const [resGaji, resKeluar] = await Promise.allSettled([
      canPenggajian
        ? fetch("/api/backend/penggajian/jurnal", { cache: "no-store" })
        : Promise.resolve(null),
      canPengeluaran
        ? fetch("/api/backend/siklus-pengeluaran/akuntansi/jurnal", { cache: "no-store" })
        : Promise.resolve(null),
    ]);

    let nextError: string | null = null;
    let nextGaji: PenggajianJurnalRow[] = [];
    let nextKeluar: PengeluaranJurnalRow[] = [];

    if (canPenggajian && resGaji.status === "fulfilled" && resGaji.value) {
      if (resGaji.value.ok) {
        const json = await resGaji.value.json();
        nextGaji = Array.isArray(json.data) ? json.data : [];
      } else {
        const json = await resGaji.value.json().catch(() => ({}));
        nextError = json.error || json.message || "Jurnal penggajian gagal dimuat";
      }
    }

    if (canPengeluaran && resKeluar.status === "fulfilled" && resKeluar.value) {
      if (resKeluar.value.ok) {
        const json = await resKeluar.value.json();
        const raw = json.data?.items ?? json.data;
        nextKeluar = Array.isArray(raw) ? raw : [];
      }
    }

    return { nextError, nextGaji, nextKeluar };
  }, [canPenggajian, canPengeluaran]);

  const handleReload = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchJournals();
    setError(res.nextError);
    setGajiJurnal(res.nextGaji);
    setPengeluaranJurnal(res.nextKeluar);
    setLoading(false);
  }, [fetchJournals]);

  useEffect(() => {
    let cancelled = false;
    void fetchJournals().then((res) => {
      if (cancelled) return;
      setError(res.nextError);
      setGajiJurnal(res.nextGaji);
      setPengeluaranJurnal(res.nextKeluar);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchJournals]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h2 className={styles.cardTitle}>Buku Besar</h2>
            <p className={styles.cardSubtitle}>
              Menampilkan ringkasan Buku Besar dan jurnal untuk siklus yang ditugaskan kepada akun Anda (jurnal siklus lain tidak ditampilkan).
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

        <div className={styles.statusTrioGrid}>
          <div className={styles.statusCard}>
            <span className={styles.statusCardLabel}>Siklus Pendapatan</span>
            <strong>{canPendapatan ? "Diizinkan (Lihat di Laporan/Siklus)" : "Tidak ada akses siklus"}</strong>
          </div>
          <div className={styles.statusCard}>
            <span className={styles.statusCardLabel}>Siklus Pengeluaran</span>
            <strong>{canPengeluaran ? `${pengeluaranJurnal.length} entri jurnal` : "Tidak ada akses siklus"}</strong>
          </div>
          <div className={styles.statusCard}>
            <span className={styles.statusCardLabel}>Siklus Penggajian</span>
            <strong>{canPenggajian ? `${gajiJurnal.length} entri jurnal` : "Tidak ada akses siklus"}</strong>
          </div>
          <div className={styles.statusCard}>
            <span className={styles.statusCardLabel}>Siklus Produksi</span>
            <strong>{canProduksi ? "Diizinkan (Lihat di Siklus Produksi)" : "Tidak ada akses siklus"}</strong>
          </div>
        </div>

        {loading ? (
          <p className={styles.cardSubtitle} style={{ marginTop: 12 }}>Memuat data Buku Besar...</p>
        ) : error ? (
          <div className={styles.drawerNotice} role="alert" style={{ marginTop: 12 }}>
            {error}
          </div>
        ) : null}
      </section>

      {canPenggajian && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Jurnal Siklus Penggajian</h2>
          </div>
          {gajiJurnal.length === 0 ? (
            <p className={styles.cardSubtitle}>Belum ada entri jurnal penggajian.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>ID Jurnal</th>
                    <th>ID Payroll</th>
                    <th>Akun ID</th>
                    <th>Tanggal</th>
                    <th>Debit</th>
                    <th>Kredit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {gajiJurnal.map((row) => (
                    <tr key={row.id_jurnal}>
                      <td>#{row.id_jurnal}</td>
                      <td>#{row.id_penggajian}</td>
                      <td>{row.akun_id}</td>
                      <td>{row.tgl_jurnal}</td>
                      <td>{formatRupiahFull(Number(row.debit ?? 0))}</td>
                      <td>{formatRupiahFull(Number(row.kredit ?? 0))}</td>
                      <td>{row.status_posting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {canPengeluaran && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Jurnal Siklus Pengeluaran</h2>
          </div>
          {pengeluaranJurnal.length === 0 ? (
            <p className={styles.cardSubtitle}>Belum ada entri jurnal pengeluaran.</p>
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>ID / Nomor</th>
                    <th>Tanggal</th>
                    <th>Deskripsi</th>
                    <th>Debit</th>
                    <th>Kredit</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pengeluaranJurnal.map((row, idx) => (
                    <tr key={row.id_jurnal ?? row.id ?? idx}>
                      <td>{row.nomor_jurnal ?? `#${row.id_jurnal ?? row.id ?? idx + 1}`}</td>
                      <td>{row.tgl_jurnal ?? row.tanggal ?? "-"}</td>
                      <td>{row.deskripsi ?? row.keterangan ?? "-"}</td>
                      <td>{formatRupiahFull(Number(row.total_debit ?? 0))}</td>
                      <td>{formatRupiahFull(Number(row.total_kredit ?? 0))}</td>
                      <td>{row.status_posting ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
