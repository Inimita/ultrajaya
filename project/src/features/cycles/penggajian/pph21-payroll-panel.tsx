"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Plus, CheckCircle2 } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import { canDuty } from "@/lib/auth/permissions";
import { canViewPayrollAmounts, formatRupiahFull } from "./data";
import styles from "./penggajian.module.css";

interface TunjanganItem {
  id_tunjangan?: number;
  jenis: string;
  jumlah: number;
}

interface PotonganItem {
  id_potongan?: number;
  jenis: string;
  keterangan?: string | null;
  jumlah: number;
}

interface PayrollRow {
  id_penggajian: number;
  id_karyawan: number;
  bulan_periode: number;
  tahun_periode: number;
  gaji_pokok: number;
  total_tunjangan: number;
  upah_lembur: number;
  total_potongan: number;
  gaji_kotor: number;
  gaji_bersih: number;
  status: string;
  karyawan?: {
    id_karyawan: number;
    nama_karyawan: string;
    jabatan: string | null;
    status_ptkp?: string | null;
  } | null;
  tunjangan?: TunjanganItem[];
  potongan?: PotonganItem[];
}

interface PembayaranPPh21Row {
  id_pembayaran_pajak: number;
  bulan_periode: number;
  tahun_periode: number;
  total_pajak_terutang: number;
  nominal_pembayaran: number;
  tanggal_pembayaran: string | null;
  nomor_referensi: string | null;
  status: "BELUM_DIBAYAR" | "SUDAH_DIBAYAR";
  catatan: string | null;
}

interface LaporanRekapPeriode {
  tahun_periode: number;
  bulan_periode: number;
  total_pph21_dipotong: number;
  total_pph21_disetor: number;
  sisa_belum_disetor: number;
  status_setoran: "NIHIL" | "BELUM_DISETOR" | "SEBAGIAN" | "LUNAS";
  jumlah_karyawan_terpotong: number;
}

interface LaporanPPh21Response {
  ringkasan: {
    total_pph21_dipotong: number;
    total_pph21_disetor: number;
    sisa_belum_disetor: number;
  };
  rekap_periode: LaporanRekapPeriode[];
}

function isPPh21Jenis(jenis: string): boolean {
  const norm = jenis.trim().toLowerCase().replace(/\s+/g, " ");
  return norm === "pph pasal 21" || norm === "pph 21" || norm === "pph21";
}

function isBpjsJenis(jenis: string): boolean {
  const norm = jenis.trim().toLowerCase();
  return (
    norm === "bpjs kesehatan karyawan" ||
    norm === "jht karyawan" ||
    norm === "jp karyawan" ||
    norm === "bpjs" ||
    norm === "iuran jht/jp karyawan"
  );
}

function extractPremiBpjsPerusahaan(potongan: PotonganItem[]): number | null {
  const pph = potongan.find((p) => isPPh21Jenis(p.jenis));
  if (!pph?.keterangan) return null;
  const match = /Premi BPJS Objek PPh21:\s*Rp(\d+)/i.exec(pph.keterangan);
  return match ? Number(match[1]) : null;
}

const SETORAN_BADGE: Record<
  LaporanRekapPeriode["status_setoran"],
  { label: string; bg: string; color: string }
> = {
  NIHIL: { label: "Nihil", bg: "#eef2f6", color: "#475569" },
  BELUM_DISETOR: { label: "Belum Disetor", bg: "#fee2e2", color: "#b91c1c" },
  SEBAGIAN: { label: "Sebagian", bg: "#fef3c7", color: "#b45309" },
  LUNAS: { label: "Lunas", bg: "#dcfce7", color: "#15803d" },
};

export function Pph21PayrollPanel({
  user,
  selectedPeriodKey,
}: {
  user: User;
  selectedPeriodKey: string;
}) {
  const [defaultTahunStr, defaultBulanStr] = selectedPeriodKey.split("-");
  const defaultTahun = Number(defaultTahunStr) || 2026;
  const defaultBulan = Number(defaultBulanStr) || 11;

  const canSeeAmounts = canViewPayrollAmounts(user);
  const canDisburseTax = canDuty(user, "penggajian", "payroll:disburse");

  // Payroll list state
  const [payrollRows, setPayrollRows] = useState<PayrollRow[]>([]);
  const [payrollLoading, setPayrollLoading] = useState(true);
  const [payrollError, setPayrollError] = useState<string | null>(null);

  // Tax payments state
  const [paymentRows, setPaymentRows] = useState<PembayaranPPh21Row[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(true);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Tax report state
  const [laporan, setLaporan] = useState<LaporanPPh21Response | null>(null);
  const [laporanLoading, setLaporanLoading] = useState(true);
  const [laporanError, setLaporanError] = useState<string | null>(null);
  const [filterTahun, setFilterTahun] = useState<string>(String(defaultTahun));

  // Create payment form state
  const [formBulan, setFormBulan] = useState<number>(defaultBulan);
  const [formTahun, setFormTahun] = useState<number>(defaultTahun);
  const [formStatus, setFormStatus] = useState<"SUDAH_DIBAYAR" | "BELUM_DIBAYAR">("SUDAH_DIBAYAR");
  const [formNominal, setFormNominal] = useState<string>("");
  const [formTanggal, setFormTanggal] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [formReferensi, setFormReferensi] = useState<string>("");
  const [formCatatan, setFormCatatan] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Settle (lunasi) inline state
  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [settleNominal, setSettleNominal] = useState<string>("");
  const [settleTanggal, setSettleTanggal] = useState<string>(
    new Date().toISOString().split("T")[0]
  );
  const [settleReferensi, setSettleReferensi] = useState<string>("");
  const [settleCatatan, setSettleCatatan] = useState<string>("");

  const fetchBundle = useCallback(async () => {
    const tahunQuery = filterTahun ? `?tahun_periode=${encodeURIComponent(filterTahun)}` : "";
    const [resPayroll, resPayment, resLaporan] = await Promise.allSettled([
      fetch("/api/backend/penggajian/payroll", { cache: "no-store" }),
      fetch(`/api/backend/perpajakan/pph21/pembayaran${tahunQuery}`, {
        cache: "no-store",
      }),
      fetch(`/api/backend/perpajakan/pph21/laporan${tahunQuery}`, {
        cache: "no-store",
      }),
    ]);

    let nextPayrollError: string | null = null;
    let nextPayrollRows: PayrollRow[] = [];
    if (resPayroll.status === "fulfilled") {
      try {
        const json = await resPayroll.value.json();
        if (!resPayroll.value.ok) {
          nextPayrollError = json.error || json.message || "Gagal memuat data penggajian";
        } else {
          nextPayrollRows = Array.isArray(json.data) ? json.data : [];
        }
      } catch {
        nextPayrollError = "Respons data penggajian tidak valid";
      }
    } else {
      nextPayrollError = "Tidak dapat terhubung ke endpoint penggajian";
    }

    let nextPaymentError: string | null = null;
    let nextPaymentRows: PembayaranPPh21Row[] = [];
    if (resPayment.status === "fulfilled") {
      try {
        const json = await resPayment.value.json();
        if (!resPayment.value.ok) {
          nextPaymentError = json.error || json.message || "Gagal memuat pembayaran PPh 21";
        } else {
          nextPaymentRows = Array.isArray(json.data) ? json.data : [];
        }
      } catch {
        nextPaymentError = "Respons data pembayaran PPh 21 tidak valid";
      }
    } else {
      nextPaymentError = "Tidak dapat terhubung ke endpoint pembayaran PPh 21";
    }

    let nextLaporanError: string | null = null;
    let nextLaporan: LaporanPPh21Response | null = null;
    if (resLaporan.status === "fulfilled") {
      try {
        const json = await resLaporan.value.json();
        if (!resLaporan.value.ok) {
          nextLaporanError = json.error || json.message || "Gagal memuat laporan PPh 21";
        } else {
          nextLaporan = json.data ?? null;
        }
      } catch {
        nextLaporanError = "Respons laporan PPh 21 tidak valid";
      }
    } else {
      nextLaporanError = "Tidak dapat terhubung ke endpoint laporan PPh 21";
    }

    return {
      nextPayrollError,
      nextPayrollRows,
      nextPaymentError,
      nextPaymentRows,
      nextLaporanError,
      nextLaporan,
    };
  }, [filterTahun]);

  const loadAll = useCallback(async () => {
    setPayrollLoading(true);
    setPaymentLoading(true);
    setLaporanLoading(true);
    setPayrollError(null);
    setPaymentError(null);
    setLaporanError(null);

    const res = await fetchBundle();
    setPayrollError(res.nextPayrollError);
    setPayrollRows(res.nextPayrollRows);
    setPayrollLoading(false);
    setPaymentError(res.nextPaymentError);
    setPaymentRows(res.nextPaymentRows);
    setPaymentLoading(false);
    setLaporanError(res.nextLaporanError);
    setLaporan(res.nextLaporan);
    setLaporanLoading(false);
  }, [fetchBundle]);

  useEffect(() => {
    let cancelled = false;
    void fetchBundle().then((res) => {
      if (cancelled) return;
      setPayrollError(res.nextPayrollError);
      setPayrollRows(res.nextPayrollRows);
      setPayrollLoading(false);
      setPaymentError(res.nextPaymentError);
      setPaymentRows(res.nextPaymentRows);
      setPaymentLoading(false);
      setLaporanError(res.nextLaporanError);
      setLaporan(res.nextLaporan);
      setLaporanLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchBundle]);

  async function handleCreatePayment(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    setActionError(null);

    try {
      const payload = {
        bulan_periode: Number(formBulan),
        tahun_periode: Number(formTahun),
        status: formStatus,
        nominal_pembayaran: formStatus === "SUDAH_DIBAYAR" ? Number(formNominal || 0) : 0,
        tanggal_pembayaran: formStatus === "SUDAH_DIBAYAR" ? formTanggal : null,
        nomor_referensi: formReferensi.trim() || null,
        catatan: formCatatan.trim() || null,
      };

      const res = await fetch("/api/backend/perpajakan/pph21/pembayaran", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok) {
        setActionError(json.error || json.message || "Gagal mencatat pembayaran pajak");
      } else {
        setFeedback("Catatan pembayaran PPh 21 berhasil disimpan.");
        setFormNominal("");
        setFormReferensi("");
        setFormCatatan("");
        await loadAll();
      }
    } catch {
      setActionError("Terjadi kesalahan jaringan saat menyimpan pembayaran pajak.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSettlePayment(id: number) {
    setSubmitting(true);
    setFeedback(null);
    setActionError(null);

    try {
      const res = await fetch(`/api/backend/perpajakan/pph21/pembayaran/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nominal_pembayaran: Number(settleNominal || 0),
          tanggal_pembayaran: settleTanggal,
          nomor_referensi: settleReferensi.trim() || null,
          catatan: settleCatatan.trim() || null,
        }),
      });
      const json = await res.json();

      if (!res.ok) {
        setActionError(json.error || json.message || "Gagal melunasi pembayaran pajak");
      } else {
        setFeedback(`Pembayaran PPh 21 #${id} berhasil dilunasi.`);
        setSettlingId(null);
        setSettleNominal("");
        setSettleReferensi("");
        setSettleCatatan("");
        await loadAll();
      }
    } catch {
      setActionError("Terjadi kesalahan jaringan saat melunasi pembayaran pajak.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {/* 1. Data Penggajian Aktual (BPJS & PPh 21 dari Backend) */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h2 className={styles.cardTitle}>
              Data Penggajian Aktual (BPJS &amp; PPh 21 Backend)
            </h2>
            <p className={styles.cardSubtitle}>
              Menampilkan gaji pokok, tunjangan, gaji kotor, rincian BPJS perusahaan &amp; karyawan, potongan PPh 21, total potongan, dan gaji bersih langsung dari backend.
            </p>
          </div>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void loadAll()}
          >
            <RefreshCw size={14} /> Muat Ulang
          </button>
        </div>

        {!canSeeAmounts ? (
          <div className={styles.drawerNotice} role="status">
            Rincian nominal penggajian dibatasi untuk peran HR, Keuangan, Akuntansi, dan Auditor.
          </div>
        ) : payrollLoading ? (
          <p className={styles.cardSubtitle}>Memuat data penggajian dari backend...</p>
        ) : payrollError ? (
          <div className={styles.drawerNotice} role="alert">
            {payrollError}
          </div>
        ) : payrollRows.length === 0 ? (
          <p className={styles.cardSubtitle}>Belum ada data penggajian di backend.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Karyawan &amp; Periode</th>
                  <th>Gaji Pokok &amp; Tunjangan</th>
                  <th>Gaji Kotor</th>
                  <th>BPJS (Perusahaan &amp; Karyawan)</th>
                  <th>Potongan PPh 21</th>
                  <th>Total Potongan</th>
                  <th>Gaji Bersih</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {payrollRows.map((row) => {
                  const potonganList = row.potongan ?? [];
                  const pphAmount = potonganList
                    .filter((p) => isPPh21Jenis(p.jenis))
                    .reduce((sum, p) => sum + Number(p.jumlah ?? 0), 0);
                  const bpjsKaryawanItems = potonganList.filter((p) =>
                    isBpjsJenis(p.jenis)
                  );
                  const bpjsPerusahaanObjek = extractPremiBpjsPerusahaan(potonganList);

                  return (
                    <tr key={row.id_penggajian}>
                      <td>
                        <div className={styles.cellStack}>
                          <span className={styles.cellMain}>
                            {row.karyawan?.nama_karyawan ?? `Karyawan #${row.id_karyawan}`}
                          </span>
                          <span className={styles.cellSub}>
                            Periode {String(row.bulan_periode).padStart(2, "0")}/{row.tahun_periode}
                            {row.karyawan?.status_ptkp ? ` · ${row.karyawan.status_ptkp}` : ""}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className={styles.cellStack}>
                          <span>Pokok: {formatRupiahFull(Number(row.gaji_pokok ?? 0))}</span>
                          <span className={styles.cellSub}>
                            Tunjangan: {formatRupiahFull(Number(row.total_tunjangan ?? 0))}
                          </span>
                        </div>
                      </td>
                      <td>
                        <strong>{formatRupiahFull(Number(row.gaji_kotor ?? 0))}</strong>
                      </td>
                      <td>
                        <div className={styles.cellStack}>
                          {bpjsPerusahaanObjek !== null && (
                            <span className={styles.cellSub}>
                              Perush (Objek PPh 21): {formatRupiahFull(bpjsPerusahaanObjek)}
                            </span>
                          )}
                          {bpjsKaryawanItems.length === 0 ? (
                            <span className={styles.cellSub}>Pot. Karyawan: Rp0</span>
                          ) : (
                            bpjsKaryawanItems.map((b, idx) => (
                              <span key={`${b.jenis}-${idx}`} className={styles.cellSub}>
                                {b.jenis}: {formatRupiahFull(Number(b.jumlah ?? 0))}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td>{formatRupiahFull(pphAmount)}</td>
                      <td>{formatRupiahFull(Number(row.total_potongan ?? 0))}</td>
                      <td>
                        <strong>{formatRupiahFull(Number(row.gaji_bersih ?? 0))}</strong>
                      </td>
                      <td>
                        <span className={styles.cellSub}>{row.status}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Laporan Rekap PPh 21 */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h2 className={styles.cardTitle}>Laporan Pajak PPh 21</h2>
            <p className={styles.cardSubtitle}>
              Rekap total PPh 21 yang dipotong dari karyawan, total yang sudah disetor, dan sisa pajak yang belum disetor per periode.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label htmlFor="pph21-tahun-filter" className={styles.cellSub}>
              Tahun:
            </label>
            <input
              id="pph21-tahun-filter"
              type="number"
              min={2000}
              max={2100}
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              style={{ width: 90, padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
            />
          </div>
        </div>

        {laporanLoading ? (
          <p className={styles.cardSubtitle}>Memuat laporan PPh 21...</p>
        ) : laporanError ? (
          <div className={styles.drawerNotice} role="alert">
            {laporanError}
          </div>
        ) : !laporan ? (
          <p className={styles.cardSubtitle}>Data laporan PPh 21 belum tersedia.</p>
        ) : (
          <>
            <div className={styles.statusTrioGrid} style={{ marginBottom: 16 }}>
              <div className={styles.statusCard}>
                <span className={styles.statusCardLabel}>Total PPh 21 Dipotong</span>
                <strong style={{ fontSize: 18 }}>
                  {formatRupiahFull(laporan.ringkasan.total_pph21_dipotong)}
                </strong>
              </div>
              <div className={styles.statusCard}>
                <span className={styles.statusCardLabel}>Total PPh 21 Disetor</span>
                <strong style={{ fontSize: 18 }}>
                  {formatRupiahFull(laporan.ringkasan.total_pph21_disetor)}
                </strong>
              </div>
              <div className={styles.statusCard}>
                <span className={styles.statusCardLabel}>Sisa Belum Disetor</span>
                <strong style={{ fontSize: 18 }}>
                  {formatRupiahFull(laporan.ringkasan.sisa_belum_disetor)}
                </strong>
              </div>
            </div>

            {laporan.rekap_periode.length === 0 ? (
              <p className={styles.cardSubtitle}>
                Belum ada rekap pemotongan atau setoran PPh 21 untuk tahun {filterTahun}.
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
                    {laporan.rekap_periode.map((item) => {
                      const badge = SETORAN_BADGE[item.status_setoran];
                      return (
                        <tr key={`${item.tahun_periode}-${item.bulan_periode}`}>
                          <td>
                            {String(item.bulan_periode).padStart(2, "0")}/{item.tahun_periode}
                          </td>
                          <td>{item.jumlah_karyawan_terpotong} orang</td>
                          <td>{formatRupiahFull(item.total_pph21_dipotong)}</td>
                          <td>{formatRupiahFull(item.total_pph21_disetor)}</td>
                          <td>
                            <strong>{formatRupiahFull(item.sisa_belum_disetor)}</strong>
                          </td>
                          <td>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                borderRadius: 999,
                                fontSize: 12,
                                fontWeight: 600,
                                background: badge.bg,
                                color: badge.color,
                              }}
                            >
                              {badge.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. Pembayaran / Setoran Pajak PPh 21 */}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h2 className={styles.cardTitle}>Pembayaran Pajak PPh 21</h2>
            <p className={styles.cardSubtitle}>
              Pencatatan setoran PPh 21 (mendukung pembayaran bertahap) tanpa mengubah perhitungan payroll.
            </p>
          </div>
        </div>

        {feedback && (
          <div
            className={styles.drawerNotice}
            role="status"
            style={{ background: "#dcfce7", color: "#166534", marginBottom: 12 }}
          >
            {feedback}
          </div>
        )}
        {actionError && (
          <div
            className={styles.drawerNotice}
            role="alert"
            style={{ background: "#fee2e2", color: "#991b1b", marginBottom: 12 }}
          >
            {actionError}
          </div>
        )}

        {canDisburseTax && (
          <form
            onSubmit={handleCreatePayment}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: 10,
              marginBottom: 18,
              padding: 12,
              background: "#f8fafc",
              borderRadius: 8,
              border: "1px solid #e2e8f0",
            }}
          >
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Bulan
              <input
                type="number"
                min={1}
                max={12}
                required
                value={formBulan}
                onChange={(e) => setFormBulan(Number(e.target.value))}
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Tahun
              <input
                type="number"
                min={2000}
                max={2100}
                required
                value={formTahun}
                onChange={(e) => setFormTahun(Number(e.target.value))}
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Status
              <select
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as "SUDAH_DIBAYAR" | "BELUM_DIBAYAR")
                }
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              >
                <option value="SUDAH_DIBAYAR">Sudah Dibayar</option>
                <option value="BELUM_DIBAYAR">Belum Dibayar (Tagihan)</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Nominal Bayar (Rp)
              <input
                type="number"
                min={0}
                disabled={formStatus === "BELUM_DIBAYAR"}
                required={formStatus === "SUDAH_DIBAYAR"}
                value={formStatus === "BELUM_DIBAYAR" ? "0" : formNominal}
                onChange={(e) => setFormNominal(e.target.value)}
                placeholder="Contoh: 450000"
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Tanggal Bayar
              <input
                type="date"
                disabled={formStatus === "BELUM_DIBAYAR"}
                required={formStatus === "SUDAH_DIBAYAR"}
                value={formTanggal}
                onChange={(e) => setFormTanggal(e.target.value)}
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              No. Referensi / NTPN
              <input
                type="text"
                maxLength={100}
                value={formReferensi}
                onChange={(e) => setFormReferensi(e.target.value)}
                placeholder="Opsional"
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              Catatan
              <input
                type="text"
                maxLength={500}
                value={formCatatan}
                onChange={(e) => setFormCatatan(e.target.value)}
                placeholder="Opsional"
                style={{ padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: 6 }}
              />
            </label>
            <div style={{ display: "flex", alignItems: "end" }}>
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={submitting}
              >
                <Plus size={14} /> {submitting ? "Menyimpan..." : "Catat Pembayaran"}
              </button>
            </div>
          </form>
        )}

        {paymentLoading ? (
          <p className={styles.cardSubtitle}>Memuat riwayat pembayaran PPh 21...</p>
        ) : paymentError ? (
          <div className={styles.drawerNotice} role="alert">
            {paymentError}
          </div>
        ) : paymentRows.length === 0 ? (
          <p className={styles.cardSubtitle}>
            Belum ada catatan pembayaran PPh 21 pada tahun {filterTahun}.
          </p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Periode</th>
                  <th>Total Pajak Terutang</th>
                  <th>Nominal Pembayaran</th>
                  <th>Tanggal Pembayaran</th>
                  <th>No. Referensi</th>
                  <th>Status</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {paymentRows.map((p) => (
                  <tr key={p.id_pembayaran_pajak}>
                    <td>
                      {String(p.bulan_periode).padStart(2, "0")}/{p.tahun_periode}
                    </td>
                    <td>{formatRupiahFull(Number(p.total_pajak_terutang ?? 0))}</td>
                    <td>
                      <strong>{formatRupiahFull(Number(p.nominal_pembayaran ?? 0))}</strong>
                    </td>
                    <td>{p.tanggal_pembayaran ?? "—"}</td>
                    <td>{p.nomor_referensi ?? "—"}</td>
                    <td>
                      <span
                        style={{
                          display: "inline-block",
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: p.status === "SUDAH_DIBAYAR" ? "#dcfce7" : "#fef3c7",
                          color: p.status === "SUDAH_DIBAYAR" ? "#15803d" : "#b45309",
                        }}
                      >
                        {p.status === "SUDAH_DIBAYAR" ? "Sudah Dibayar" : "Belum Dibayar"}
                      </span>
                    </td>
                    <td>
                      {p.status === "BELUM_DIBAYAR" && canDisburseTax ? (
                        settlingId === p.id_pembayaran_pajak ? (
                          <div style={{ display: "grid", gap: 6, minWidth: 200 }}>
                            <input
                              type="number"
                              min={1}
                              placeholder="Nominal bayar"
                              value={settleNominal}
                              onChange={(e) => setSettleNominal(e.target.value)}
                              style={{ padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            />
                            <input
                              type="date"
                              value={settleTanggal}
                              onChange={(e) => setSettleTanggal(e.target.value)}
                              style={{ padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            />
                            <input
                              type="text"
                              placeholder="No. Referensi / NTPN"
                              value={settleReferensi}
                              onChange={(e) => setSettleReferensi(e.target.value)}
                              style={{ padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            />
                            <input
                              type="text"
                              placeholder="Catatan (opsional)"
                              value={settleCatatan}
                              onChange={(e) => setSettleCatatan(e.target.value)}
                              style={{ padding: "4px 6px", border: "1px solid #cbd5e1", borderRadius: 4 }}
                            />
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={submitting}
                                onClick={() => void handleSettlePayment(p.id_pembayaran_pajak)}
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => setSettlingId(null)}
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={() => {
                              setSettlingId(p.id_pembayaran_pajak);
                              setSettleNominal(String(p.total_pajak_terutang ?? ""));
                            }}
                          >
                            <CheckCircle2 size={14} /> Lunasi
                          </button>
                        )
                      ) : (
                        <span className={styles.mutedDash}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
