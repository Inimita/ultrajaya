"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Search } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import foundationStyles from "@/components/foundation.module.css";
import {
  PENGGAJIAN_TABS,
  actionLabelForPayPeriodStage,
  canExecutePayPeriodAction,
  canManageEmployees,
  canReadGeneralLedger,
  canReviewAttendance,
  canViewPayrollAmounts,
  formatRupiahFull,
  normalizePenggajianTab,
  normalizePeriodKey,
  normalizeSubView,
  type AbsensiKinerjaSubView,
  type AttendanceRecord,
  type EmployeeRecord,
  type EmploymentType,
  type PayrollPeriodKey,
  type PenggajianTab,
} from "./data";
import {
  buildAggregatedPayrollData,
  buildAttendanceEmployeeSummary,
  mapAbsensiToAttendanceRecord,
  mapKaryawanToEmployeeRecord,
  type AbsensiDbRow,
  type JurnalPenggajianDbRow,
  type KaryawanDbRow,
  type PayrollDbRow,
} from "./be-mappers";
import {
  AttendanceOvertimeBreakdown,
  EmployeeReadinessSummary,
  NetPayTrendChart,
} from "./charts";
import {
  AttendanceReviewDrawer,
  AttendanceStatusPill,
  CreateEmployeeDrawer,
  EmployeeDetailDrawer,
  OnboardingStatusPill,
  PayPeriodActionDrawer,
  PayPeriodStagePill,
  ReadinessStatusPill,
  SubStageStatusPill,
  TaskStatusPill,
} from "./drawers";
import { Uc10EvaluasiPanel } from "./uc10-evaluasi-panel";
import { Pph21PayrollPanel } from "./pph21-payroll-panel";
import { CycleTaxJournalPanel } from "../cycle-tax-journal-panel";
import styles from "./penggajian.module.css";

export function PenggajianView({
  user,
  initialTab,
  initialSubView,
  initialPeriod,
}: {
  user: User;
  initialTab?: string;
  initialSubView?: string;
  initialPeriod?: string;
}) {
  const [activeTab, setActiveTab] = useState<PenggajianTab>(() =>
    normalizePenggajianTab(initialTab),
  );
  const [subView, setSubView] = useState<AbsensiKinerjaSubView>(() =>
    normalizeSubView(initialSubView ?? initialTab),
  );
  const [selectedPeriodKey, setSelectedPeriodKey] = useState<PayrollPeriodKey>(
    () => normalizePeriodKey(initialPeriod),
  );

  // Domain state (fetched from Backend API)
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);
  const [rawPayrolls, setRawPayrolls] = useState<PayrollDbRow[]>([]);
  const [rawJurnals, setRawJurnals] = useState<JurnalPenggajianDbRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");

  // Filters
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [readinessFilter, setReadinessFilter] = useState<
    "ALL" | EmployeeRecord["readinessStatus"]
  >("ALL");
  const [attendanceSearch, setAttendanceSearch] = useState("");

  // Catat Absensi form
  const [attFormOpen, setAttFormOpen] = useState(false);
  const [attSubmitting, setAttSubmitting] = useState(false);
  const [attForm, setAttForm] = useState({
    id_karyawan: "",
    tanggal: `${normalizePeriodKey(initialPeriod)}-01`,
    shift_kerja: "Pagi (08:00 - 17:00)",
    jam_masuk: "08:00",
    jam_keluar: "17:00",
    status_kehadiran: "Hadir",
    menit_terlambat: "0",
  });

  // Drawers & detail selections
  const [createEmployeeOpen, setCreateEmployeeOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(
    null,
  );
  const [selectedAttendanceId, setSelectedAttendanceId] = useState<
    string | null
  >(null);
  const [activeDetailPeriodId, setActiveDetailPeriodId] = useState<string>(
    `period-${normalizePeriodKey(initialPeriod)}`,
  );
  const [actionDrawerPeriodId, setActionDrawerPeriodId] = useState<
    string | null
  >(null);

  const loadPenggajianData = useCallback(async () => {
    setSyncError("");
    try {
      const [empRes, absRes, payRes, jurRes] = await Promise.all([
        fetch("/api/backend/master/karyawan", { cache: "no-store" }),
        fetch("/api/backend/penggajian/absensi", { cache: "no-store" }),
        fetch("/api/backend/penggajian/payroll", { cache: "no-store" }),
        fetch("/api/backend/penggajian/jurnal", { cache: "no-store" }),
      ]);

      const errors: string[] = [];

      if (empRes.ok) {
        const json = (await empRes.json()) as { data?: KaryawanDbRow[] };
        setEmployees((json.data ?? []).map(mapKaryawanToEmployeeRecord));
      } else {
        const err = (await empRes.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        errors.push(
          err.message ?? err.error ?? `Karyawan (${empRes.status})`,
        );
      }

      if (absRes.ok) {
        const json = (await absRes.json()) as { data?: AbsensiDbRow[] };
        setAttendanceRecords(
          (json.data ?? []).map(mapAbsensiToAttendanceRecord),
        );
      } else {
        const err = (await absRes.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        errors.push(err.error ?? err.message ?? `Absensi (${absRes.status})`);
      }

      if (payRes.ok) {
        const json = (await payRes.json()) as { data?: PayrollDbRow[] };
        setRawPayrolls(json.data ?? []);
      } else {
        const err = (await payRes.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        errors.push(err.error ?? err.message ?? `Payroll (${payRes.status})`);
      }

      if (jurRes.ok) {
        const json = (await jurRes.json()) as {
          data?: JurnalPenggajianDbRow[];
        };
        setRawJurnals(json.data ?? []);
      } else {
        setRawJurnals([]);
      }

      if (errors.length > 0) {
        setSyncError(`Sebagian data gagal dimuat: ${errors.join(" · ")}`);
      }
    } catch {
      setSyncError("Gagal terhubung ke server backend penggajian.");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchPenggajianBundle = useCallback(async () => {
    setLoading(true);
    await loadPenggajianData();
  }, [loadPenggajianData]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void loadPenggajianData();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadPenggajianData]);

  const canSeeAmounts = canViewPayrollAmounts(user);
  const canManageEmp = canManageEmployees(user);
  const canReviewAtt = canReviewAttendance(user);
  const canSeeGl = canReadGeneralLedger(user);

  const aggregated = useMemo(
    () =>
      buildAggregatedPayrollData({
        payrolls: rawPayrolls,
        employees,
        attendance: attendanceRecords,
        jurnals: rawJurnals,
        selectedPeriodKey,
      }),
    [rawPayrolls, employees, attendanceRecords, rawJurnals, selectedPeriodKey],
  );

  const payPeriods = aggregated.periods;
  const periodOptions = aggregated.periodOptions;

  const activeTabMeta =
    PENGGAJIAN_TABS.find((t) => t.key === activeTab) ?? PENGGAJIAN_TABS[0];

  const selectedPeriodLabel =
    periodOptions.find((p) => p.key === selectedPeriodKey)?.label ??
    selectedPeriodKey;

  const activeSummaryPeriod =
    payPeriods.find(
      (p) => p.periodKey === selectedPeriodKey && p.grossPay > 0,
    ) ??
    payPeriods.find((p) => p.periodKey === selectedPeriodKey) ??
    payPeriods[0];

  const activeDetailPeriod =
    payPeriods.find((p) => p.id === activeDetailPeriodId) ?? payPeriods[0];

  const selectedEmployee =
    employees.find((e) => e.id === selectedEmployeeId) ?? null;
  const selectedAttendance =
    attendanceRecords.find((a) => a.id === selectedAttendanceId) ?? null;
  const drawerPeriod =
    payPeriods.find((p) => p.id === actionDrawerPeriodId) ?? null;

  function syncUrl(
    nextTab: PenggajianTab,
    nextSub: AbsensiKinerjaSubView,
    nextPeriod: PayrollPeriodKey,
  ) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextTab === "ringkasan") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", nextTab);
    }
    if (nextTab === "absensi-kinerja" && nextSub === "kinerja") {
      url.searchParams.set("sub", "kinerja");
    } else {
      url.searchParams.delete("sub");
    }
    if (nextPeriod === "2026-11") {
      url.searchParams.delete("period");
    } else {
      url.searchParams.set("period", nextPeriod);
    }
    window.history.replaceState(null, "", url.toString());
  }

  function selectTab(next: PenggajianTab) {
    setActiveTab(next);
    syncUrl(next, subView, selectedPeriodKey);
  }

  function selectSubView(nextSub: AbsensiKinerjaSubView) {
    setSubView(nextSub);
    syncUrl(activeTab, nextSub, selectedPeriodKey);
  }

  function selectPeriod(nextPeriod: PayrollPeriodKey) {
    setSelectedPeriodKey(nextPeriod);
    syncUrl(activeTab, subView, nextPeriod);
  }

  function handleNavigateTarget(params: {
    targetTab: PenggajianTab;
    targetSubView?: AbsensiKinerjaSubView;
    targetPeriodKey?: PayrollPeriodKey;
    targetRecordId?: string;
  }) {
    const nextPeriod = params.targetPeriodKey ?? selectedPeriodKey;
    const nextSub = params.targetSubView ?? subView;
    setActiveTab(params.targetTab);
    if (params.targetSubView) setSubView(params.targetSubView);
    if (params.targetPeriodKey) setSelectedPeriodKey(params.targetPeriodKey);
    syncUrl(params.targetTab, nextSub, nextPeriod);

    if (!params.targetRecordId) return;
    if (params.targetTab === "karyawan") {
      setSelectedEmployeeId(params.targetRecordId);
    } else if (params.targetTab === "absensi-kinerja") {
      if (nextSub !== "kinerja") {
        setSelectedAttendanceId(params.targetRecordId);
      }
    } else if (params.targetTab === "penggajian") {
      setActiveDetailPeriodId(params.targetRecordId);
      setActionDrawerPeriodId(params.targetRecordId);
    }
  }

  async function handleCreateEmployee(input: {
    name: string;
    department: string;
    roleTitle: string;
    employmentType: EmploymentType;
    baseSalary: number;
    fixedAllowance: number;
    bankName: string;
    bankAccountNumber: string;
    npwpNumber: string;
    ptkpStatus: string;
    bpjsKesehatanNumber: string;
    bpjsKetenagakerjaanNumber: string;
  }) {
    setActionError("");
    try {
      const res = await fetch("/api/backend/master/karyawan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nama_karyawan: input.name,
          jabatan: input.roleTitle,
          gaji_pokok: input.baseSalary,
          tunjangan_jabatan: input.fixedAllowance,
          no_rekening: input.bankAccountNumber || null,
          npwp: input.npwpNumber || null,
          status_ptkp: input.ptkpStatus || "TK/0",
          no_bpjs:
            input.bpjsKesehatanNumber ||
            input.bpjsKetenagakerjaanNumber ||
            null,
          tanggal_masuk: new Date().toISOString().slice(0, 10),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        setActionError(
          err.message ?? err.error ?? "Gagal menambah karyawan ke backend.",
        );
        return;
      }
      await fetchPenggajianBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat menambah karyawan.");
    }
  }

  async function handleCompleteEmployeeData(
    employeeId: string,
    updates: {
      bankName: string;
      bankAccountNumber: string;
      npwpNumber: string;
      bpjsKesehatanNumber: string;
      bpjsKetenagakerjaanNumber: string;
    },
  ) {
    setActionError("");
    try {
      const res = await fetch(`/api/backend/master/karyawan/${employeeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          no_rekening: updates.bankAccountNumber || null,
          npwp: updates.npwpNumber || null,
          no_bpjs:
            updates.bpjsKesehatanNumber ||
            updates.bpjsKetenagakerjaanNumber ||
            null,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        setActionError(
          err.message ?? err.error ?? "Gagal memperbarui data karyawan.",
        );
        return;
      }
      await fetchPenggajianBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat memperbarui karyawan.");
    }
  }

  async function handleVerifyAttendance(
    recordId: string,
    status: "Terverifikasi" | "Ditolak",
    note: string,
  ) {
    setActionError("");
    try {
      const res = await fetch(
        `/api/backend/penggajian/absensi/${recordId}/verify`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status_verifikasi: status,
            alasan: note,
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        setActionError(
          err.error ?? err.message ?? "Gagal memverifikasi absensi.",
        );
        return;
      }
      await fetchPenggajianBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat verifikasi absensi.");
    }
  }

  async function handleCreateAbsensi(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canReviewAtt) return;
    if (!attForm.id_karyawan || !attForm.tanggal) {
      setActionError("Pilih karyawan dan tanggal presensi terlebih dahulu.");
      return;
    }
    setAttSubmitting(true);
    setActionError("");
    try {
      const res = await fetch("/api/backend/penggajian/absensi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_karyawan: Number(attForm.id_karyawan),
          tanggal: attForm.tanggal,
          shift_kerja: attForm.shift_kerja || null,
          jam_masuk: attForm.jam_masuk || null,
          jam_keluar: attForm.jam_keluar || null,
          status_kehadiran: attForm.status_kehadiran,
          menit_terlambat: Math.max(0, Number(attForm.menit_terlambat) || 0),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        setActionError(err.error ?? err.message ?? "Gagal mencatat absensi.");
        return;
      }
      setAttFormOpen(false);
      await fetchPenggajianBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat mencatat absensi.");
    } finally {
      setAttSubmitting(false);
    }
  }

  async function handleAdvancePeriod(periodId: string) {
    const period = payPeriods.find((p) => p.id === periodId);
    if (
      !period ||
      !canExecutePayPeriodAction(user, period.stage, period.createdByUserId)
    ) {
      return;
    }

    const rows = aggregated.payrollRowsByPeriod[period.periodKey] ?? [];
    setActionError("");

    try {
      if (period.stage === "Menunggu Persetujuan") {
        const targets = rows.filter((r) => r.status === "Draft_HRD");
        for (const r of targets) {
          const res = await fetch(
            `/api/backend/penggajian/payroll/${r.id_penggajian}/approve`,
            { method: "PATCH" },
          );
          if (!res.ok) {
            const err = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(err.error ?? "Gagal menyetujui payroll.");
          }
        }
      } else if (period.stage === "Menunggu Pencairan") {
        const targets = rows.filter((r) => r.status === "Approved_Finance");
        const today = new Date().toISOString().slice(0, 10);
        for (const r of targets) {
          const res = await fetch(
            `/api/backend/penggajian/payroll/${r.id_penggajian}/pay`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ tgl_bayar: today }),
            },
          );
          if (!res.ok) {
            const err = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(err.error ?? "Gagal mencairkan payroll.");
          }
        }
      } else if (period.stage === "Menunggu Posting Jurnal") {
        const jurnalIds =
          aggregated.draftJurnalIdsByPeriod[period.periodKey] ?? [];
        for (const jId of jurnalIds) {
          const res = await fetch(
            `/api/backend/penggajian/jurnal/${jId}/post`,
            { method: "PATCH" },
          );
          if (!res.ok) {
            const err = (await res.json().catch(() => ({}))) as {
              error?: string;
            };
            throw new Error(err.error ?? "Gagal memposting jurnal.");
          }
        }
      }
      await fetchPenggajianBundle();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Gagal memproses tahap periode.",
      );
    }
  }

  // Filtered lists
  const filteredEmployees = employees.filter((emp) => {
    if (readinessFilter !== "ALL" && emp.readinessStatus !== readinessFilter) {
      return false;
    }
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.code.toLowerCase().includes(q) ||
      emp.name.toLowerCase().includes(q) ||
      emp.department.toLowerCase().includes(q)
    );
  });

  const periodAttendance = attendanceRecords.filter((rec) => {
    if (rec.periodKey !== selectedPeriodKey) return false;
    const q = attendanceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      rec.code.toLowerCase().includes(q) ||
      rec.employeeCode.toLowerCase().includes(q) ||
      rec.employeeName.toLowerCase().includes(q) ||
      rec.department.toLowerCase().includes(q)
    );
  });

  const attendanceEmployeeSummary = useMemo(
    () => buildAttendanceEmployeeSummary(periodAttendance),
    [periodAttendance],
  );

  const detailTotalDebit = activeDetailPeriod.journalLines.reduce(
    (acc, l) => acc + l.debit,
    0,
  );

  return (
    <section className={styles.page}>
      <header className={foundationStyles.banner}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%" }}>
          <h1>{activeTabMeta.bannerTitle}</h1>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void fetchPenggajianBundle()}
            disabled={loading}
            title="Muat ulang data dari backend"
          >
            <RefreshCw size={16} aria-hidden />
            {loading ? "Memuat..." : "Muat Ulang"}
          </button>
        </div>
      </header>

      {(syncError || actionError) && (
        <div
          role="alert"
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "#fee2e2",
            color: "#991b1b",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {actionError || syncError}
        </div>
      )}

      <div
        className={styles.tabBar}
        role="tablist"
        aria-label="Submenu Penggajian"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const idx = PENGGAJIAN_TABS.findIndex((t) => t.key === activeTab);
          const next =
            PENGGAJIAN_TABS[
              (idx +
                (e.key === "ArrowRight" ? 1 : PENGGAJIAN_TABS.length - 1)) %
                PENGGAJIAN_TABS.length
            ];
          selectTab(next.key);
          document.getElementById(`penggajian-tab-${next.key}`)?.focus();
        }}
      >
        {PENGGAJIAN_TABS.map((tab) => (
          <button
            key={tab.key}
            id={`penggajian-tab-${tab.key}`}
            type="button"
            role="tab"
            className={styles.tabButton}
            tabIndex={activeTab === tab.key ? 0 : -1}
            aria-selected={activeTab === tab.key}
            onClick={() => selectTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`penggajian-tab-${activeTab}`}
        className={styles.page}
      >
        {/* 1. RINGKASAN */}
        {activeTab === "ringkasan" && (
          <>
            <div className={styles.filterBar}>
              <div className={styles.filterBarRight}>
                <label
                  htmlFor="penggajian-period"
                  className={styles.filterLabel}
                >
                  Periode Gaji
                </label>
                <div className={styles.selectControl}>
                  <select
                    id="penggajian-period"
                    value={selectedPeriodKey}
                    onChange={(e) =>
                      selectPeriod(e.target.value as PayrollPeriodKey)
                    }
                  >
                    {periodOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Total Gaji Bersih</span>
                <strong className={styles.kpiValue}>
                  {canSeeAmounts
                    ? formatRupiahFull(activeSummaryPeriod.netPay)
                    : "Terbatas"}
                </strong>
                <span className={styles.kpiHint}>
                  {canSeeAmounts
                    ? `Periode ${activeSummaryPeriod.name} · Bruto ${formatRupiahFull(activeSummaryPeriod.grossPay)}`
                    : "Nominal gaji hanya tampil untuk HR, Keuangan, dan Auditor"}
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Karyawan dalam Periode</span>
                <strong className={styles.kpiValue}>
                  {activeSummaryPeriod.employeeCount} karyawan
                </strong>
                <span className={styles.kpiHint}>
                  {activeSummaryPeriod.readyEmployeeCount} siap diproses ·{" "}
                  {Math.max(
                    0,
                    activeSummaryPeriod.employeeCount -
                      activeSummaryPeriod.readyEmployeeCount,
                  )}{" "}
                  perlu kelengkapan data
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Status Periode Gaji</span>
                <strong
                  className={styles.kpiValue}
                  style={{ fontSize: 20, marginTop: 2 }}
                >
                  <PayPeriodStagePill stage={activeSummaryPeriod.stage} />
                </strong>
                <span className={styles.kpiHint}>
                  Tanggal bayar: {activeSummaryPeriod.payDateLabel}
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardHeaderStack}>
                    <h2 className={styles.cardTitle}>
                      Tren Gaji Bersih per Periode
                    </h2>
                    <p className={styles.cardSubtitle}>
                      Perbandingan gaji bersih dan gaji bruto (dalam jutaan IDR)
                      pada 6 periode terakhir
                    </p>
                  </div>
                </div>
                <NetPayTrendChart
                  series={aggregated.trendSeries}
                  selectedPeriodKey={selectedPeriodKey}
                  activePeriod={activeSummaryPeriod}
                  canViewAmounts={canSeeAmounts}
                />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Perlu Ditindaklanjuti</h2>
                </div>
                {aggregated.followUps.length === 0 ? (
                  <p className={styles.cardSubtitle}>
                    Tidak ada item yang memerlukan tindak lanjut saat ini.
                  </p>
                ) : (
                  <ul className={styles.followUpList}>
                    {aggregated.followUps.map((item) => (
                      <li className={styles.followUpItem} key={item.id}>
                        <div className={styles.followUpMain}>
                          <span className={styles.followUpText}>
                            {item.label}
                          </span>
                          <span className={styles.followUpSub}>
                            {item.detail}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={styles.textLink}
                          onClick={() => handleNavigateTarget(item)}
                        >
                          {item.actionLabel}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Antrean Tugas Hari Ini</h2>
              </div>
              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Antrean Tugas Hari Ini"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tugas</th>
                      <th scope="col">Referensi</th>
                      <th scope="col">Tahap</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregated.taskQueue.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyRow}>
                          Tidak ada antrean tugas terbuka dari database.
                        </td>
                      </tr>
                    ) : (
                      aggregated.taskQueue.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{row.task}</div>
                            <span className={styles.cellNote}>
                              {row.ownerRole}
                            </span>
                          </td>
                          <td className={styles.tabular}>
                            <button
                              type="button"
                              className={styles.textLink}
                              onClick={() => handleNavigateTarget(row)}
                            >
                              {row.reference}
                            </button>
                          </td>
                          <td>{row.stageLabel}</td>
                          <td>
                            <TaskStatusPill status={row.status} />
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.textLink}
                              onClick={() => handleNavigateTarget(row)}
                            >
                              {row.actionLabel}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* 2. KARYAWAN */}
        {activeTab === "karyawan" && (
          <>
            <div className={styles.toolbar}>
              <label className={styles.searchBox}>
                <Search aria-hidden />
                <span className="sr-only">
                  Cari ID karyawan, nama, atau departemen
                </span>
                <input
                  type="search"
                  value={employeeSearch}
                  onChange={(e) => setEmployeeSearch(e.target.value)}
                  placeholder="Cari ID karyawan, nama, atau departemen"
                />
              </label>

              <div className={styles.selectControl}>
                <label htmlFor="employee-readiness-filter" className="sr-only">
                  Filter kesiapan data penggajian
                </label>
                <select
                  id="employee-readiness-filter"
                  value={readinessFilter}
                  onChange={(e) =>
                    setReadinessFilter(
                      e.target.value as
                        "ALL" | EmployeeRecord["readinessStatus"],
                    )
                  }
                >
                  <option value="ALL">Semua kesiapan data</option>
                  <option value="Siap Diproses">Siap Diproses</option>
                  <option value="Data Belum Lengkap">Data Belum Lengkap</option>
                </select>
              </div>

              {canManageEmp && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => setCreateEmployeeOpen(true)}
                >
                  <Plus size={18} aria-hidden />
                  Tambah Karyawan
                </button>
              )}
            </div>

            <EmployeeReadinessSummary employees={employees} />

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardHeaderStack}>
                  <h2 className={styles.cardTitle}>Daftar Karyawan</h2>
                  <p className={styles.cardSubtitle}>
                    Klik ID atau nama karyawan untuk membuka rincian profil,
                    kompensasi, rekening bank, dan kepesertaan BPJS.
                  </p>
                </div>
              </div>
              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Daftar Karyawan"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">ID &amp; Nama Karyawan</th>
                      <th scope="col">Departemen</th>
                      <th scope="col">Status Onboarding</th>
                      <th scope="col">Kesiapan Data Gaji</th>
                      <th scope="col">Aksi Berikutnya</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyRow}>
                          Tidak ada data karyawan yang sesuai dengan pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredEmployees.map((emp) => {
                        const needsFollowUp =
                          emp.readinessStatus === "Data Belum Lengkap";
                        const showCompleteAction =
                          needsFollowUp && canManageEmp;
                        return (
                          <tr key={emp.id}>
                            <td>
                              <button
                                type="button"
                                className={styles.recordLink}
                                onClick={() => setSelectedEmployeeId(emp.id)}
                              >
                                <span className={styles.recordLinkCode}>
                                  {emp.code} · {emp.name}
                                </span>
                                <span className={styles.recordLinkSub}>
                                  {emp.roleTitle} · {emp.employmentType}
                                </span>
                              </button>
                            </td>
                            <td>{emp.department}</td>
                            <td>
                              <OnboardingStatusPill
                                status={emp.onboardingStatus}
                              />
                            </td>
                            <td>
                              <ReadinessStatusPill
                                status={emp.readinessStatus}
                              />
                            </td>
                            <td>
                              {showCompleteAction ? (
                                <button
                                  type="button"
                                  className={styles.textLink}
                                  onClick={() => setSelectedEmployeeId(emp.id)}
                                >
                                  Lengkapi Data
                                </button>
                              ) : (
                                <span className={styles.mutedDash}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* 3. ABSENSI & KINERJA */}
        {activeTab === "absensi-kinerja" && (
          <>
            <div className={styles.filterBar}>
              <div
                className={styles.subViewSwitch}
                role="group"
                aria-label="Tampilan Absensi dan Kinerja"
              >
                <button
                  type="button"
                  className={styles.subViewButton}
                  aria-pressed={subView === "absensi"}
                  onClick={() => selectSubView("absensi")}
                >
                  Absensi
                </button>
                <button
                  type="button"
                  className={styles.subViewButton}
                  aria-pressed={subView === "kinerja"}
                  onClick={() => selectSubView("kinerja")}
                >
                  Kinerja
                </button>
              </div>

              <div className={styles.filterBarRight}>
                <label htmlFor="absensi-period" className={styles.filterLabel}>
                  Periode
                </label>
                <div className={styles.selectControl}>
                  <select
                    id="absensi-period"
                    value={selectedPeriodKey}
                    onChange={(e) =>
                      selectPeriod(e.target.value as PayrollPeriodKey)
                    }
                  >
                    {periodOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {subView === "absensi" ? (
              <>
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 10,
                    background: "#f8fafc",
                    border: "1px solid #dbe4f0",
                    fontSize: 12.5,
                    color: "#334155",
                    lineHeight: 1.5,
                  }}
                >
                  <strong>Standar Pengukuran Absensi &amp; Pengaruhnya ke Payroll:</strong>{" "}
                  Setiap baris merupakan log presensi harian (<code>Hadir</code>,{" "}
                  <code>Terlambat</code> dalam menit, <code>Izin/Cuti/Sakit/Alpha</code>).{" "}
                  <strong>Upah lembur</strong> dihitung otomatis dari lembur SPKL{" "}
                  berstatus <code>Disetujui</code> (<code>jam × gaji pokok / 173</code>).{" "}
                  Semua catatan periode wajib berstatus <strong>Terverifikasi (UC-07)</strong>{" "}
                  sebelum draft gaji dapat dibuat.
                </div>

                <AttendanceOvertimeBreakdown
                  records={periodAttendance}
                  periodLabel={selectedPeriodLabel}
                />

                {/* Rekap Absensi per Karyawan */}
                <section className={styles.card}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardHeaderStack}>
                      <h2 className={styles.cardTitle}>
                        Rekap Absensi per Karyawan — {selectedPeriodLabel}
                      </h2>
                      <p className={styles.cardSubtitle}>
                        Ringkasan akumulasi kehadiran, keterlambatan, lembur SPKL,
                        dan kesiapan gate UC-07 untuk tiap karyawan.
                      </p>
                    </div>
                  </div>
                  <div
                    className={styles.tableWrap}
                    role="region"
                    tabIndex={0}
                    aria-label="Rekap Absensi per Karyawan"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Karyawan</th>
                          <th scope="col">Hadir</th>
                          <th scope="col">Terlambat</th>
                          <th scope="col">Izin / Cuti / Alpha</th>
                          <th scope="col">Jam Kerja &amp; Lembur</th>
                          <th scope="col">Gate Payroll (UC-07)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendanceEmployeeSummary.length === 0 ? (
                          <tr>
                            <td colSpan={6} className={styles.emptyRow}>
                              Belum ada catatan absensi pada periode{" "}
                              {selectedPeriodLabel}.
                            </td>
                          </tr>
                        ) : (
                          attendanceEmployeeSummary.map((emp) => (
                            <tr key={emp.employeeId}>
                              <td>
                                <div style={{ fontWeight: 600 }}>
                                  {emp.employeeCode} · {emp.employeeName}
                                </div>
                                <span className={styles.cellNote}>
                                  {emp.department} ({emp.totalRecords} log)
                                </span>
                              </td>
                              <td className={styles.tabular}>
                                {emp.daysPresent} hari
                              </td>
                              <td className={styles.tabular}>
                                {emp.lateCount > 0
                                  ? `${emp.lateCount}x (${emp.lateMinutes} menit)`
                                  : "0 menit"}
                              </td>
                              <td className={styles.tabular}>
                                {emp.absenceDays} hari
                              </td>
                              <td className={styles.tabular}>
                                {emp.totalHours} jam · +{emp.overtimeHours} jam
                                lembur
                              </td>
                              <td>
                                {emp.readyForPayroll ? (
                                  <AttendanceStatusPill status="Terverifikasi" />
                                ) : (
                                  <AttendanceStatusPill status="Menunggu Verifikasi" />
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className={styles.card}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardHeaderStack}>
                      <h2 className={styles.cardTitle}>
                        Log Harian Absensi &amp; Lembur — {selectedPeriodLabel}
                      </h2>
                      <p className={styles.cardSubtitle}>
                        Catat presensi harian dan verifikasi setiap baris sebelum
                        generate draft gaji.
                      </p>
                    </div>
                    <div className={styles.headerControls}>
                      <label className={styles.searchBox}>
                        <Search aria-hidden />
                        <span className="sr-only">
                          Cari catatan absensi atau karyawan
                        </span>
                        <input
                          type="search"
                          value={attendanceSearch}
                          onChange={(e) => setAttendanceSearch(e.target.value)}
                          placeholder="Cari ID absensi atau nama"
                        />
                      </label>
                      {canReviewAtt && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={() => setAttFormOpen((v) => !v)}
                        >
                          <Plus size={16} aria-hidden />
                          {attFormOpen ? "Tutup Form" : "Catat Absensi"}
                        </button>
                      )}
                    </div>
                  </div>

                  {attFormOpen && canReviewAtt && (
                    <form
                      onSubmit={handleCreateAbsensi}
                      style={{
                        marginBottom: 14,
                        padding: 12,
                        borderRadius: 10,
                        border: "1px solid #dbe4f0",
                        background: "#f8fafc",
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                        gap: 10,
                        alignItems: "end",
                      }}
                    >
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Karyawan
                        <select
                          value={attForm.id_karyawan}
                          onChange={(e) =>
                            setAttForm((p) => ({ ...p, id_karyawan: e.target.value }))
                          }
                          required
                        >
                          <option value="">Pilih karyawan</option>
                          {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.code} · {emp.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Tanggal
                        <input
                          type="date"
                          value={attForm.tanggal}
                          onChange={(e) =>
                            setAttForm((p) => ({ ...p, tanggal: e.target.value }))
                          }
                          required
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Status Kehadiran
                        <select
                          value={attForm.status_kehadiran}
                          onChange={(e) =>
                            setAttForm((p) => ({
                              ...p,
                              status_kehadiran: e.target.value,
                            }))
                          }
                        >
                          <option value="Hadir">Hadir</option>
                          <option value="Terlambat">Terlambat</option>
                          <option value="Izin">Izin</option>
                          <option value="Cuti">Cuti</option>
                          <option value="Sakit">Sakit</option>
                          <option value="Alpha">Alpha</option>
                        </select>
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Jam Masuk
                        <input
                          type="time"
                          value={attForm.jam_masuk}
                          onChange={(e) =>
                            setAttForm((p) => ({ ...p, jam_masuk: e.target.value }))
                          }
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Jam Keluar
                        <input
                          type="time"
                          value={attForm.jam_keluar}
                          onChange={(e) =>
                            setAttForm((p) => ({ ...p, jam_keluar: e.target.value }))
                          }
                        />
                      </label>
                      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                        Terlambat (Menit)
                        <input
                          type="number"
                          min={0}
                          value={attForm.menit_terlambat}
                          onChange={(e) =>
                            setAttForm((p) => ({
                              ...p,
                              menit_terlambat: e.target.value,
                            }))
                          }
                        />
                      </label>
                      <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={attSubmitting}
                      >
                        {attSubmitting ? "Menyimpan..." : "Simpan Log"}
                      </button>
                    </form>
                  )}

                  <div
                    className={styles.tableWrap}
                    role="region"
                    tabIndex={0}
                    aria-label="Catatan Absensi dan Lembur"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Tanggal &amp; Karyawan</th>
                          <th scope="col">Kehadiran &amp; Telat</th>
                          <th scope="col">Jam Masuk–Keluar</th>
                          <th scope="col">Lembur (SPKL)</th>
                          <th scope="col">Status Verifikasi</th>
                          <th scope="col">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {periodAttendance.length === 0 ? (
                          <tr>
                            <td colSpan={6} className={styles.emptyRow}>
                              Tidak ada catatan absensi pada periode{" "}
                              {selectedPeriodLabel}.
                            </td>
                          </tr>
                        ) : (
                          periodAttendance.map((rec) => {
                            const needsReview =
                              rec.correctionStatus !== "Terverifikasi";
                            return (
                              <tr key={rec.id}>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.recordLink}
                                    onClick={() =>
                                      setSelectedAttendanceId(rec.id)
                                    }
                                  >
                                    <span className={styles.recordLinkCode}>
                                      {rec.code} · {rec.employeeName}
                                    </span>
                                    <span className={styles.recordLinkSub}>
                                      {rec.shiftLabel}
                                    </span>
                                  </button>
                                </td>
                                <td>
                                  <div>{rec.statusKehadiran ?? (rec.daysPresent > 0 ? "Hadir" : "Izin/Cuti")}</div>
                                  <span className={styles.cellNote}>
                                    {(rec.menitTerlambat ?? 0) > 0
                                      ? `Terlambat ${rec.menitTerlambat} menit`
                                      : "Tepat waktu"}
                                  </span>
                                </td>
                                <td className={styles.tabular}>
                                  {rec.jamMasuk ?? "—"} – {rec.jamKeluar ?? "—"}
                                  <span className={styles.cellNote}>
                                    {rec.hoursWorked} jam kerja
                                  </span>
                                </td>
                                <td className={styles.tabular}>
                                  {rec.overtimeHours} jam
                                  <span className={styles.cellNote}>
                                    {rec.spklReference}
                                  </span>
                                </td>
                                <td>
                                  <AttendanceStatusPill
                                    status={rec.correctionStatus}
                                  />
                                </td>
                                <td>
                                  {needsReview && canReviewAtt ? (
                                    <button
                                      type="button"
                                      className={styles.textLink}
                                      onClick={() =>
                                        setSelectedAttendanceId(rec.id)
                                      }
                                    >
                                      Verifikasi
                                    </button>
                                  ) : (
                                    <span className={styles.mutedDash}>—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            ) : (
              <Uc10EvaluasiPanel
                periode={selectedPeriodKey}
                onPeriodeChange={(p) => selectPeriod(p as PayrollPeriodKey)}
              />
            )}
          </>
        )}

        {/* 4. PENGGAJIAN */}
        {activeTab === "penggajian" && (
          <>
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardHeaderStack}>
                  <h2 className={styles.cardTitle}>Daftar Periode Gaji</h2>
                  <p className={styles.cardSubtitle}>
                    Klik nama periode untuk membuka rincian perhitungan,
                    linimasa persetujuan hingga pencairan, dan posting jurnal
                    Buku Besar.
                  </p>
                </div>
              </div>

              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Daftar Periode Gaji"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Periode Gaji</th>
                      <th scope="col">Karyawan</th>
                      <th scope="col">Gaji Bersih</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi Berikutnya</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payPeriods.map((period) => {
                      const actionLabel = actionLabelForPayPeriodStage(
                        period.stage,
                      );
                      const canAct =
                        actionLabel !== null &&
                        canExecutePayPeriodAction(
                          user,
                          period.stage,
                          period.createdByUserId,
                        );
                      const isSelected = period.id === activeDetailPeriod.id;

                      return (
                        <tr
                          key={period.id}
                          className={
                            isSelected ? styles.selectedTableRow : undefined
                          }
                        >
                          <td>
                            <button
                              type="button"
                              className={styles.recordLink}
                              onClick={() => setActiveDetailPeriodId(period.id)}
                            >
                              <span className={styles.recordLinkCode}>
                                {period.name}
                              </span>
                              <span className={styles.recordLinkSub}>
                                {period.code} · Cut-off {period.cutoffLabel}
                              </span>
                            </button>
                          </td>
                          <td className={styles.tabular}>
                            {period.employeeCount} karyawan
                          </td>
                          <td className={styles.tabular}>
                            {canSeeAmounts ? (
                              formatRupiahFull(period.netPay)
                            ) : (
                              <span className={styles.mutedDash}>Terbatas</span>
                            )}
                          </td>
                          <td>
                            <PayPeriodStagePill stage={period.stage} />
                          </td>
                          <td>
                            {canAct ? (
                              <button
                                type="button"
                                className={styles.textLink}
                                onClick={() => {
                                  setActiveDetailPeriodId(period.id);
                                  setActionDrawerPeriodId(period.id);
                                }}
                              >
                                {actionLabel}
                              </button>
                            ) : (
                              <span className={styles.mutedDash}>—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Detail Periode Gaji Terpilih */}
            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardHeaderStack}>
                  <h2 className={styles.cardTitle}>
                    Detail Periode: {activeDetailPeriod.name} (
                    {activeDetailPeriod.code})
                  </h2>
                  <p className={styles.cardSubtitle}>
                    {activeDetailPeriod.summaryNote}
                  </p>
                </div>
                <div className={styles.journalActions}>
                  {activeDetailPeriod.journalNumber && canSeeGl && (
                    <Link
                      href={`/reports?tab=buku-besar&search=${encodeURIComponent(activeDetailPeriod.journalNumber)}`}
                      className={styles.secondaryButton}
                    >
                      Lihat Jurnal {activeDetailPeriod.journalNumber}
                    </Link>
                  )}
                  {actionLabelForPayPeriodStage(activeDetailPeriod.stage) &&
                    canExecutePayPeriodAction(
                      user,
                      activeDetailPeriod.stage,
                    ) && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={() =>
                          setActionDrawerPeriodId(activeDetailPeriod.id)
                        }
                      >
                        {actionLabelForPayPeriodStage(activeDetailPeriod.stage)}
                      </button>
                    )}
                </div>
              </div>

              <div className={styles.periodDetailGrid}>
                {/* Gaji Bruto -> Potongan -> Gaji Bersih */}
                {canSeeAmounts ? (
                  <div className={styles.equationGrid}>
                    <div className={styles.equationBox}>
                      <span className={styles.equationTitle}>Gaji Bruto</span>
                      <strong className={styles.equationAmount}>
                        {formatRupiahFull(activeDetailPeriod.grossPay)}
                      </strong>
                      <ul className={styles.equationSubList}>
                        <li>
                          <span>Gaji Pokok &amp; Tunjangan</span>
                          <span>
                            {formatRupiahFull(
                              activeDetailPeriod.baseAndAllowanceTotal,
                            )}
                          </span>
                        </li>
                        <li>
                          <span>Insentif Kinerja (KPI)</span>
                          <span>
                            {formatRupiahFull(
                              activeDetailPeriod.kpiIncentiveTotal,
                            )}
                          </span>
                        </li>
                        <li>
                          <span>Upah Lembur (SPKL)</span>
                          <span>
                            {formatRupiahFull(activeDetailPeriod.overtimeTotal)}
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className={styles.equationArrow} aria-hidden>
                      −
                    </div>

                    <div className={styles.equationBox}>
                      <span className={styles.equationTitle}>Potongan</span>
                      <strong className={styles.equationAmount}>
                        {formatRupiahFull(activeDetailPeriod.totalDeductions)}
                      </strong>
                      <ul className={styles.equationSubList}>
                        <li>
                          <span>PPh Pasal 21</span>
                          <span>
                            {formatRupiahFull(
                              activeDetailPeriod.pph21Deduction,
                            )}
                          </span>
                        </li>
                        <li>
                          <span>BPJS Kesehatan &amp; TK</span>
                          <span>
                            {formatRupiahFull(activeDetailPeriod.bpjsDeduction)}
                          </span>
                        </li>
                        <li>
                          <span>Potongan Kehadiran</span>
                          <span>
                            {formatRupiahFull(
                              activeDetailPeriod.attendanceDeduction,
                            )}
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className={styles.equationArrow} aria-hidden>
                      =
                    </div>

                    <div
                      className={`${styles.equationBox} ${styles.equationBoxHighlight}`}
                    >
                      <span className={styles.equationTitle}>Gaji Bersih</span>
                      <strong className={styles.equationAmount}>
                        {formatRupiahFull(activeDetailPeriod.netPay)}
                      </strong>
                      <ul className={styles.equationSubList}>
                        <li>
                          <span>Penerima</span>
                          <span>{activeDetailPeriod.employeeCount} orang</span>
                        </li>
                        <li>
                          <span>Tanggal Bayar</span>
                          <span>{activeDetailPeriod.payDateLabel}</span>
                        </li>
                        <li>
                          <span>Slip Gaji ESS</span>
                          <span>
                            {activeDetailPeriod.disbursementStatus ===
                            "Telah Dicairkan"
                              ? "Tersedia"
                              : "Menunggu pencairan"}
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className={styles.drawerNotice} role="status">
                    Rincian nominal{" "}
                    <strong>Gaji Bruto → Potongan → Gaji Bersih</strong>{" "}
                    dibatasi untuk peran{" "}
                    <strong>HR, Keuangan, Akuntansi, dan Auditor</strong>.
                  </div>
                )}

                {/* Status terpisah: Persetujuan, Pencairan, Posting Jurnal */}
                <div className={styles.statusTrioGrid}>
                  <div className={styles.statusCard}>
                    <div className={styles.statusCardTop}>
                      <span className={styles.statusCardLabel}>
                        Persetujuan
                      </span>
                      <SubStageStatusPill
                        status={activeDetailPeriod.approvalStatus}
                      />
                    </div>
                    <span className={styles.statusCardHint}>
                      Otorisasi berjenjang atas rekap gaji &amp; potongan pajak.
                    </span>
                  </div>

                  <div className={styles.statusCard}>
                    <div className={styles.statusCardTop}>
                      <span className={styles.statusCardLabel}>Pencairan</span>
                      <SubStageStatusPill
                        status={activeDetailPeriod.disbursementStatus}
                      />
                    </div>
                    <span className={styles.statusCardHint}>
                      Transfer bank oleh Treasury &amp; rilis slip gaji ESS.
                    </span>
                  </div>

                  <div className={styles.statusCard}>
                    <div className={styles.statusCardTop}>
                      <span className={styles.statusCardLabel}>
                        Posting Jurnal
                      </span>
                      <SubStageStatusPill
                        status={activeDetailPeriod.journalPostingStatus}
                      />
                    </div>
                    <span className={styles.statusCardHint}>
                      {activeDetailPeriod.journalNumber
                        ? `Terposting ke Buku Besar (${activeDetailPeriod.journalNumber})`
                        : "Pencatatan beban gaji & liabilitas PPh 21/BPJS ke GL."}
                    </span>
                  </div>
                </div>

                {/* Linimasa Penggajian */}
                <div>
                  <h3
                    className={styles.cardTitle}
                    style={{ fontSize: 15, marginBottom: 10 }}
                  >
                    Linimasa Proses Penggajian
                  </h3>
                  <ol className={styles.timelineList}>
                    {activeDetailPeriod.timeline.map((step, index) => (
                      <li
                        key={step.id}
                        className={`${styles.timelineStep} ${
                          step.status === "current"
                            ? styles.timelineStepCurrent
                            : step.status === "done"
                              ? styles.timelineStepDone
                              : ""
                        }`}
                      >
                        <div className={styles.timelineStepHeader}>
                          <span className={styles.timelineStepTitle}>
                            {index + 1}. {step.title}
                          </span>
                        </div>
                        <span className={styles.timelineStepActor}>
                          {step.actorLabel}
                        </span>
                        <span className={styles.timelineStepTime}>
                          {step.timestampLabel}
                        </span>
                        <span className={styles.timelineStepNote}>
                          {step.note}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Integrasi Buku Besar (GL) */}
                <div className={styles.journalBanner}>
                  <div className={styles.journalBannerInfo}>
                    <span className={styles.journalBannerTitle}>
                      {activeDetailPeriod.journalNumber
                        ? `Jurnal Buku Besar ${activeDetailPeriod.journalNumber} Telah Diposting`
                        : "Integrasi Jurnal Buku Besar (General Ledger)"}
                    </span>
                    <span className={styles.journalBannerSub}>
                      {activeDetailPeriod.journalNumber
                        ? `Diposting pada ${activeDetailPeriod.journalPostedDate ?? "—"} · Total seimbang ${
                            canSeeAmounts
                              ? formatRupiahFull(detailTotalDebit)
                              : "Terbatas"
                          }`
                        : `Draf jurnal penggajian seimbang (${
                            canSeeAmounts
                              ? formatRupiahFull(detailTotalDebit)
                              : "Terbatas"
                          }) siap diposting setelah pencairan selesai.`}
                    </span>
                  </div>

                  {activeDetailPeriod.journalNumber ? (
                    <Link
                      href={`/reports?tab=buku-besar&search=${encodeURIComponent(activeDetailPeriod.journalNumber)}`}
                      className={styles.secondaryButton}
                    >
                      Buka Jurnal di Buku Besar
                    </Link>
                  ) : null}
                </div>
              </div>
            </section>

            <Pph21PayrollPanel
              user={user}
              selectedPeriodKey={selectedPeriodKey}
            />
          </>
        )}

        <CycleTaxJournalPanel cycle="penggajian" />
      </div>

      {/* Drawers */}
      <CreateEmployeeDrawer
        open={createEmployeeOpen}
        onOpenChange={setCreateEmployeeOpen}
        user={user}
        onCreateEmployee={handleCreateEmployee}
      />

      <EmployeeDetailDrawer
        employee={selectedEmployee}
        onOpenChange={(open) => {
          if (!open) setSelectedEmployeeId(null);
        }}
        user={user}
        onCompleteEmployeeData={handleCompleteEmployeeData}
      />

      <AttendanceReviewDrawer
        record={selectedAttendance}
        onOpenChange={(open) => {
          if (!open) setSelectedAttendanceId(null);
        }}
        user={user}
        onVerifyAttendance={handleVerifyAttendance}
      />

      <PayPeriodActionDrawer
        period={drawerPeriod}
        onOpenChange={(open) => {
          if (!open) setActionDrawerPeriodId(null);
        }}
        user={user}
        onAdvancePeriod={handleAdvancePeriod}
      />
    </section>
  );
}
