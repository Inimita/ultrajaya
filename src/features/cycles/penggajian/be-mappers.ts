import type {
  AttendanceCorrectionStatus,
  AttendanceRecord,
  EmployeeRecord,
  PayPeriodRecord,
  PayPeriodStage,
  PayrollTaskQueueItem,
  PayrollTrendPoint,
  SubStageStatus,
  SummaryFollowUpItem,
} from "./data";

export interface KaryawanDbRow {
  id_karyawan: number;
  id_user?: number | null;
  nama_karyawan: string;
  npwp: string | null;
  jabatan: string | null;
  tanggal_masuk: string | null;
  tanggal_keluar?: string | null;
  status_ptkp: string | null;
  gaji_pokok: number | null;
  tunjangan_jabatan: number | null;
  tarif_transport_harian?: number | null;
  no_rekening: string | null;
  no_bpjs: string | null;
  id_atasan?: number | null;
}

export interface AbsensiDbRow {
  id_absensi: number;
  id_karyawan: number;
  id_lembur?: number | null;
  id_cuti?: number | null;
  tanggal: string;
  shift_kerja: string | null;
  jam_masuk: string | null;
  jam_keluar: string | null;
  status_kehadiran: string;
  menit_terlambat: number;
  status_verifikasi: string;
  karyawan?: {
    id_karyawan: number;
    nama_karyawan: string;
    jabatan: string | null;
  } | null;
  cuti_izin?: {
    id_cuti: number;
    tgl_mulai: string;
    tgl_selesai: string;
    jenis_cuti_izin: string;
    jumlah_hari: number;
    status_persetujuan: string;
  } | null;
  lembur?: {
    id_lembur: number;
    no_spkl: string;
    tanggal: string;
    jenis_hari: string | null;
    durasi_jam: number;
    status_persetujuan: string;
  } | null;
}

export interface PayrollDbRow {
  id_penggajian: number;
  id_karyawan: number;
  id_evaluasi?: number | null;
  user_id?: number | null;
  bulan_periode: number;
  tahun_periode: number;
  gaji_pokok: number;
  total_tunjangan: number;
  upah_lembur: number;
  total_potongan: number;
  gaji_kotor: number;
  gaji_bersih: number;
  status: "Draft_HRD" | "Approved_Finance" | "Paid_Bank" | string;
  tgl_bayar?: string | null;
  karyawan?: {
    id_karyawan: number;
    nama_karyawan: string;
    jabatan: string | null;
    npwp?: string | null;
    status_ptkp?: string | null;
    no_rekening?: string | null;
    no_bpjs?: string | null;
  } | null;
  tunjangan?: Array<{
    id_tunjangan?: number;
    jenis: string;
    jumlah: number;
  }>;
  potongan?: Array<{
    id_potongan?: number;
    jenis: string;
    keterangan?: string | null;
    jumlah: number;
  }>;
  slip_gaji?: Array<{
    id_slip: number;
    no_slip: string;
    tgl_terbit: string;
  }> | null;
  jurnal_penggajian?: Array<{
    id_jurnal: number;
    akun_id: number;
    tgl_jurnal: string;
    debit: number;
    kredit: number;
    status_posting: "Draft" | "Posted" | string;
  }>;
}

export interface JurnalPenggajianDbRow {
  id_jurnal: number;
  id_penggajian: number;
  akun_id: number;
  tgl_jurnal: string;
  debit: number;
  kredit: number;
  status_posting: "Draft" | "Posted" | string;
  penggajian?: {
    id_penggajian: number;
    bulan_periode: number;
    tahun_periode: number;
  } | null;
}

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatPeriodKey(tahun: number, bulan: number): string {
  return `${tahun}-${String(bulan).padStart(2, "0")}`;
}

export function formatPeriodLabel(periodKey: string): string {
  const [yStr, mStr] = periodKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || m < 1 || m > 12) return periodKey;
  return `${MONTH_NAMES_ID[m - 1]} ${y}`;
}

export function formatShortPeriodLabel(periodKey: string): string {
  const [yStr, mStr] = periodKey.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || m < 1 || m > 12) return periodKey;
  return `${SHORT_MONTHS_ID[m - 1]} ${y}`;
}

function formatDateId(raw: string | null | undefined): string {
  if (!raw) return "—";
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function inferDepartment(jabatan: string | null): string {
  if (!jabatan) return "Umum";
  const lower = jabatan.toLowerCase();
  if (lower.includes("produksi") || lower.includes("qc") || lower.includes("qa")) {
    return "Produksi";
  }
  if (lower.includes("keuangan") || lower.includes("finance")) {
    return "Keuangan";
  }
  if (lower.includes("hr") || lower.includes("penggajian")) {
    return "SDM & Penggajian";
  }
  if (lower.includes("pengeluaran") || lower.includes("warehouse") || lower.includes("shipping")) {
    return "Logistik & Pengeluaran";
  }
  if (lower.includes("pendapatan") || lower.includes("sales")) {
    return "Pendapatan & Penjualan";
  }
  if (lower.includes("admin") || lower.includes("it")) {
    return "Sistem & TI";
  }
  return "Operasional";
}

export function mapKaryawanToEmployeeRecord(row: KaryawanDbRow): EmployeeRecord {
  const missing: string[] = [];
  if (!row.no_rekening?.trim()) missing.push("No. Rekening");
  if (!row.npwp?.trim()) missing.push("NPWP");
  if (!row.no_bpjs?.trim()) missing.push("No. BPJS");
  if (!row.status_ptkp?.trim()) missing.push("Status PTKP");

  const isReady = missing.length === 0;

  return {
    id: String(row.id_karyawan),
    code: `EMP-${String(row.id_karyawan).padStart(4, "0")}`,
    name: row.nama_karyawan,
    department: inferDepartment(row.jabatan),
    roleTitle: row.jabatan ?? "Karyawan",
    employmentType: "Tetap",
    joinDateLabel: formatDateId(row.tanggal_masuk),
    onboardingStatus: isReady ? "Selesai Onboarding" : "Verifikasi Dokumen",
    readinessStatus: isReady ? "Siap Diproses" : "Data Belum Lengkap",
    missingDataNote: isReady
      ? "Data induk, rekening bank, NPWP, BPJS, dan PTKP lengkap."
      : `Perlu melengkapi: ${missing.join(", ")}.`,
    baseSalary: Number(row.gaji_pokok ?? 0),
    fixedAllowance: Number(row.tunjangan_jabatan ?? 0),
    overtimeRatePerHour: Number(row.tarif_transport_harian ?? 0),
    kpiIncentiveEligible: true,
    bankName: row.no_rekening?.trim() ? "Rekening Terdaftar" : "",
    bankAccountNumber: row.no_rekening ?? "",
    bankAccountHolder: row.nama_karyawan,
    npwpNumber: row.npwp ?? "",
    ptkpStatus: row.status_ptkp ?? "TK/0",
    bpjsKesehatanNumber: row.no_bpjs ?? "",
    bpjsKetenagakerjaanNumber: row.no_bpjs ?? "",
  };
}

function computeHoursWorked(
  jamMasuk: string | null,
  jamKeluar: string | null,
  statusKehadiran: string,
): number {
  if (jamMasuk && jamKeluar) {
    const [h1, m1] = jamMasuk.split(":").map(Number);
    const [h2, m2] = jamKeluar.split(":").map(Number);
    if (!Number.isNaN(h1) && !Number.isNaN(h2)) {
      const diff = (h2 * 60 + (m2 || 0) - (h1 * 60 + (m1 || 0))) / 60;
      if (diff > 0) return Number(diff.toFixed(1));
    }
  }
  return statusKehadiran.toLowerCase().includes("hadir") ? 8 : 0;
}

export function mapAbsensiToAttendanceRecord(
  row: AbsensiDbRow,
): AttendanceRecord {
  const statusNorm = (row.status_verifikasi ?? "").toLowerCase();
  let correctionStatus: AttendanceCorrectionStatus = "Menunggu Verifikasi";
  if (statusNorm === "terverifikasi") {
    correctionStatus = "Terverifikasi";
  } else if (statusNorm === "ditolak") {
    correctionStatus = "Perlu Koreksi";
  }

  const kehadiranNorm = (row.status_kehadiran ?? "").toLowerCase();
  const isPresent =
    kehadiranNorm.includes("hadir") || kehadiranNorm.includes("terlambat");
  const isAbsentOrLeave =
    kehadiranNorm.includes("cuti") ||
    kehadiranNorm.includes("izin") ||
    kehadiranNorm.includes("sakit") ||
    kehadiranNorm.includes("alpha");

  return {
    id: String(row.id_absensi),
    code: `ABS-${String(row.id_absensi).padStart(4, "0")}`,
    periodKey: row.tanggal.slice(0, 7),
    employeeId: String(row.id_karyawan),
    employeeCode: `EMP-${String(row.id_karyawan).padStart(4, "0")}`,
    employeeName: row.karyawan?.nama_karyawan ?? `Karyawan #${row.id_karyawan}`,
    department: inferDepartment(row.karyawan?.jabatan ?? null),
    shiftLabel: `${formatDateId(row.tanggal)} · ${row.shift_kerja ?? row.status_kehadiran}`,
    daysPresent: isPresent ? 1 : 0,
    leaveDays:
      Number(row.cuti_izin?.jumlah_hari ?? 0) || (isAbsentOrLeave ? 1 : 0),
    hoursWorked: computeHoursWorked(
      row.jam_masuk,
      row.jam_keluar,
      row.status_kehadiran,
    ),
    overtimeHours: Number(row.lembur?.durasi_jam ?? 0),
    spklReference: row.lembur?.no_spkl ?? "—",
    correctionStatus,
    anomalyNote: `${row.status_kehadiran}${
      row.menit_terlambat > 0
        ? ` · Terlambat ${row.menit_terlambat} menit`
        : ""
    }`,
    tanggal: row.tanggal,
    jamMasuk: row.jam_masuk,
    jamKeluar: row.jam_keluar,
    statusKehadiran: row.status_kehadiran,
    menitTerlambat: Number(row.menit_terlambat ?? 0),
  };
}

export interface AttendanceEmployeeSummary {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  totalRecords: number;
  daysPresent: number;
  lateCount: number;
  lateMinutes: number;
  absenceDays: number;
  totalHours: number;
  overtimeHours: number;
  unverifiedCount: number;
  readyForPayroll: boolean;
}

export function buildAttendanceEmployeeSummary(
  records: readonly AttendanceRecord[],
): AttendanceEmployeeSummary[] {
  const map = new Map<string, AttendanceEmployeeSummary>();

  for (const rec of records) {
    const cur = map.get(rec.employeeId) ?? {
      employeeId: rec.employeeId,
      employeeCode: rec.employeeCode,
      employeeName: rec.employeeName,
      department: rec.department,
      totalRecords: 0,
      daysPresent: 0,
      lateCount: 0,
      lateMinutes: 0,
      absenceDays: 0,
      totalHours: 0,
      overtimeHours: 0,
      unverifiedCount: 0,
      readyForPayroll: true,
    };

    cur.totalRecords += 1;
    cur.daysPresent += rec.daysPresent;
    const lateMins = rec.menitTerlambat ?? 0;
    if (lateMins > 0 || (rec.statusKehadiran ?? "").toLowerCase().includes("terlambat")) {
      cur.lateCount += 1;
      cur.lateMinutes += lateMins;
    }
    if (rec.leaveDays > 0) {
      cur.absenceDays += rec.leaveDays;
    }
    cur.totalHours = Number((cur.totalHours + rec.hoursWorked).toFixed(1));
    cur.overtimeHours = Number((cur.overtimeHours + rec.overtimeHours).toFixed(1));
    if (rec.correctionStatus !== "Terverifikasi") {
      cur.unverifiedCount += 1;
      cur.readyForPayroll = false;
    }

    map.set(rec.employeeId, cur);
  }

  return Array.from(map.values()).sort((a, b) =>
    a.employeeCode.localeCompare(b.employeeCode),
  );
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

function isKpiJenis(jenis: string): boolean {
  const norm = jenis.trim().toLowerCase();
  return norm.includes("kpi") || norm.includes("insentif") || norm.includes("bonus");
}

export interface AggregatedPeriodBundle {
  periods: PayPeriodRecord[];
  periodOptions: Array<{ key: string; label: string }>;
  trendSeries: PayrollTrendPoint[];
  followUps: SummaryFollowUpItem[];
  taskQueue: PayrollTaskQueueItem[];
  /** Map from periodKey -> raw BE payroll IDs & jurnal IDs for workflow actions */
  payrollIdsByPeriod: Record<string, number[]>;
  payrollRowsByPeriod: Record<string, PayrollDbRow[]>;
  draftJurnalIdsByPeriod: Record<string, number[]>;
}

export function buildAggregatedPayrollData(params: {
  payrolls: PayrollDbRow[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  jurnals: JurnalPenggajianDbRow[];
  selectedPeriodKey: string;
}): AggregatedPeriodBundle {
  const { payrolls, employees, attendance, jurnals, selectedPeriodKey } = params;

  const grouped = new Map<string, PayrollDbRow[]>();
  for (const row of payrolls) {
    const key = formatPeriodKey(row.tahun_periode, row.bulan_periode);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }

  // Ensure selectedPeriodKey and periods from attendance are represented in options
  const allPeriodKeysSet = new Set<string>([
    ...grouped.keys(),
    ...attendance.map((a) => a.periodKey),
    selectedPeriodKey,
    "2026-11",
    "2026-10",
    "2026-09",
  ]);
  const sortedDescKeys = Array.from(allPeriodKeysSet).sort((a, b) =>
    b.localeCompare(a),
  );

  const readyEmployeesCount = employees.filter(
    (e) => e.readinessStatus === "Siap Diproses",
  ).length;

  const payrollIdsByPeriod: Record<string, number[]> = {};
  const payrollRowsByPeriod: Record<string, PayrollDbRow[]> = {};
  const draftJurnalIdsByPeriod: Record<string, number[]> = {};

  const jurnalsByPeriod = new Map<string, JurnalPenggajianDbRow[]>();
  for (const j of jurnals) {
    const b = j.penggajian?.bulan_periode;
    const t = j.penggajian?.tahun_periode;
    if (!b || !t) continue;
    const key = formatPeriodKey(t, b);
    const list = jurnalsByPeriod.get(key) ?? [];
    list.push(j);
    jurnalsByPeriod.set(key, list);
  }

  const periods: PayPeriodRecord[] = sortedDescKeys.map((key) => {
    const rows = grouped.get(key) ?? [];
    const periodJurnals = jurnalsByPeriod.get(key) ?? [];
    payrollIdsByPeriod[key] = rows.map((r) => r.id_penggajian);
    payrollRowsByPeriod[key] = rows;
    draftJurnalIdsByPeriod[key] = periodJurnals
      .filter((j) => j.status_posting === "Draft")
      .map((j) => j.id_jurnal);

    if (rows.length === 0) {
      return {
        id: `period-${key}`,
        code: `PAY-${key.replace("-", "")}`,
        periodKey: key,
        name: formatPeriodLabel(key),
        cutoffLabel: `Akhir ${formatShortPeriodLabel(key)}`,
        payDateLabel: "Belum dijadwalkan",
        employeeCount: employees.length,
        readyEmployeeCount: readyEmployeesCount,
        baseAndAllowanceTotal: 0,
        kpiIncentiveTotal: 0,
        overtimeTotal: 0,
        grossPay: 0,
        pph21Deduction: 0,
        bpjsDeduction: 0,
        attendanceDeduction: 0,
        totalDeductions: 0,
        netPay: 0,
        stage: "Perlu Perhitungan",
        approvalStatus: "Belum Dimulai",
        disbursementStatus: "Belum Dimulai",
        journalPostingStatus: "Belum Dimulai",
        journalNumber: null,
        journalPostedDate: null,
        journalLines: [],
        summaryNote:
          "Belum ada data draft penggajian pada periode ini di database.",
        timeline: [
          {
            id: `${key}-step-1`,
            title: "Perhitungan & Generate Draft Gaji",
            actorLabel: "HR Payroll Staff",
            status: "current",
            timestampLabel: "Menunggu",
            note: "Gunakan panel Hitung / Generate Payroll PPh 21 di bawah untuk membuat draft.",
          },
        ],
      };
    }

    let baseAndAllowanceTotal = 0;
    let kpiIncentiveTotal = 0;
    let overtimeTotal = 0;
    let grossPay = 0;
    let pph21Deduction = 0;
    let bpjsDeduction = 0;
    let attendanceDeduction = 0;
    let totalDeductions = 0;
    let netPay = 0;

    for (const r of rows) {
      const kpiItems = (r.tunjangan ?? []).filter((t) => isKpiJenis(t.jenis));
      const kpiSum = kpiItems.reduce((acc, t) => acc + Number(t.jumlah || 0), 0);
      kpiIncentiveTotal += kpiSum;
      baseAndAllowanceTotal +=
        Number(r.gaji_pokok || 0) + Math.max(0, Number(r.total_tunjangan || 0) - kpiSum);
      overtimeTotal += Number(r.upah_lembur || 0);
      grossPay += Number(r.gaji_kotor || 0);
      totalDeductions += Number(r.total_potongan || 0);
      netPay += Number(r.gaji_bersih || 0);

      for (const pot of r.potongan ?? []) {
        const amt = Number(pot.jumlah || 0);
        if (isPPh21Jenis(pot.jenis)) pph21Deduction += amt;
        else if (isBpjsJenis(pot.jenis)) bpjsDeduction += amt;
        else attendanceDeduction += amt;
      }
    }

    const allPaid = rows.every((r) => r.status === "Paid_Bank");
    const allApprovedOrPaid = rows.every(
      (r) => r.status === "Approved_Finance" || r.status === "Paid_Bank",
    );
    const hasJurnals = periodJurnals.length > 0;
    const allJurnalsPosted =
      hasJurnals && periodJurnals.every((j) => j.status_posting === "Posted");

    let stage: PayPeriodStage = "Menunggu Persetujuan";
    let approvalStatus: SubStageStatus = "Menunggu";
    let disbursementStatus: SubStageStatus = "Belum Dimulai";
    let journalPostingStatus: SubStageStatus = "Belum Dimulai";

    if (allPaid && allJurnalsPosted) {
      stage = "Selesai";
      approvalStatus = "Disetujui";
      disbursementStatus = "Telah Dicairkan";
      journalPostingStatus = "Terposting";
    } else if (allPaid) {
      stage = "Menunggu Posting Jurnal";
      approvalStatus = "Disetujui";
      disbursementStatus = "Telah Dicairkan";
      journalPostingStatus = hasJurnals ? "Menunggu" : "Belum Dimulai";
    } else if (allApprovedOrPaid) {
      stage = "Menunggu Pencairan";
      approvalStatus = "Disetujui";
      disbursementStatus = "Menunggu";
    }

    const firstPayDate = rows.find((r) => r.tgl_bayar)?.tgl_bayar ?? null;
    const firstPostedJurnal = periodJurnals.find(
      (j) => j.status_posting === "Posted",
    );

    const journalLines = periodJurnals.map((j) => ({
      accountCode: `AKN-${j.akun_id}`,
      accountName:
        j.debit > 0
          ? "Beban Gaji, Tunjangan & Lembur"
          : "Utang Gaji / Kas / Utang PPh 21",
      debit: Number(j.debit || 0),
      credit: Number(j.kredit || 0),
    }));

    return {
      id: `period-${key}`,
      code: `PAY-${key.replace("-", "")}`,
      periodKey: key,
      name: formatPeriodLabel(key),
      cutoffLabel: `Akhir ${formatShortPeriodLabel(key)}`,
      payDateLabel: firstPayDate ? formatDateId(firstPayDate) : "Menunggu pencairan",
      employeeCount: rows.length,
      readyEmployeeCount: readyEmployeesCount,
      baseAndAllowanceTotal,
      kpiIncentiveTotal,
      overtimeTotal,
      grossPay,
      pph21Deduction,
      bpjsDeduction,
      attendanceDeduction,
      totalDeductions,
      netPay,
      stage,
      approvalStatus,
      disbursementStatus,
      journalPostingStatus,
      journalNumber: hasJurnals ? `JRN-PAY-${key.replace("-", "")}` : null,
      journalPostedDate: firstPostedJurnal
        ? formatDateId(firstPostedJurnal.tgl_jurnal)
        : null,
      journalLines,
      summaryNote: `${rows.length} record penggajian tersimpan di database (status: ${rows.map((r) => r.status).filter((v, i, a) => a.indexOf(v) === i).join(", ")}).`,
      timeline: [
        {
          id: `${key}-draft`,
          title: "Perhitungan Gaji & PPh 21",
          actorLabel: "HR Payroll Staff",
          status: "done",
          timestampLabel: `${rows.length} karyawan`,
          note: "Draft payroll beserta potongan BPJS & PPh 21 otomatis tercatat.",
        },
        {
          id: `${key}-approve`,
          title: "Persetujuan Manager Penggajian",
          actorLabel: "Manager Penggajian",
          status: approvalStatus === "Disetujui" ? "done" : "current",
          timestampLabel: approvalStatus,
          note: "Review nominal gaji kotor, potongan PPh 21, dan gaji bersih.",
        },
        {
          id: `${key}-pay`,
          title: "Pencairan Gaji (Treasury)",
          actorLabel: "Finance Penggajian",
          status:
            disbursementStatus === "Telah Dicairkan"
              ? "done"
              : approvalStatus === "Disetujui"
                ? "current"
                : "pending",
          timestampLabel: disbursementStatus,
          note: "Pembayaran gaji bersih dan penerbitan slip gaji.",
        },
        {
          id: `${key}-post`,
          title: "Posting Jurnal Buku Besar",
          actorLabel: "Finance Penggajian",
          status:
            journalPostingStatus === "Terposting"
              ? "done"
              : disbursementStatus === "Telah Dicairkan"
                ? "current"
                : "pending",
          timestampLabel: journalPostingStatus,
          note: "Posting jurnal akrual dan pelunasan gaji ke GL.",
        },
      ],
    };
  });

  const periodOptions = sortedDescKeys.map((key) => ({
    key,
    label: formatPeriodLabel(key),
  }));

  // Build trend series in chronological order from periods that have payroll rows
  const trendSeries: PayrollTrendPoint[] = [...periods]
    .filter((p) => p.grossPay > 0 || p.netPay > 0)
    .sort((a, b) => a.periodKey.localeCompare(b.periodKey))
    .slice(-6)
    .map((p) => ({
      periodKey: p.periodKey,
      label: formatShortPeriodLabel(p.periodKey),
      grossMillions: Number((p.grossPay / 1_000_000).toFixed(2)),
      netMillions: Number((p.netPay / 1_000_000).toFixed(2)),
      employeeCount: p.employeeCount,
    }));

  const incompleteEmployees = employees.filter(
    (e) => e.readinessStatus === "Data Belum Lengkap",
  );
  const pendingAttendance = attendance.filter(
    (a) => a.correctionStatus !== "Terverifikasi",
  );
  const activePayPeriods = periods.filter(
    (p) => p.stage !== "Selesai" && (payrollIdsByPeriod[p.periodKey]?.length ?? 0) > 0,
  );

  const followUps: SummaryFollowUpItem[] = [];
  if (incompleteEmployees.length > 0) {
    followUps.push({
      id: "fu-emp-incomplete",
      label: `${incompleteEmployees.length} karyawan perlu kelengkapan data pajak/bank`,
      detail: incompleteEmployees
        .slice(0, 3)
        .map((e) => e.name)
        .join(", "),
      actionLabel: "Buka Karyawan",
      tone: "warning",
      targetTab: "karyawan",
      targetRecordId: incompleteEmployees[0].id,
    });
  }
  if (pendingAttendance.length > 0) {
    followUps.push({
      id: "fu-att-pending",
      label: `${pendingAttendance.length} catatan absensi menunggu verifikasi`,
      detail: `Terbaru: ${pendingAttendance[0].employeeName} (${pendingAttendance[0].periodKey})`,
      actionLabel: "Tinjau Absensi",
      tone: "info",
      targetTab: "absensi-kinerja",
      targetSubView: "absensi",
      targetPeriodKey: pendingAttendance[0].periodKey,
      targetRecordId: pendingAttendance[0].id,
    });
  }
  for (const ap of activePayPeriods.slice(0, 2)) {
    followUps.push({
      id: `fu-pay-${ap.id}`,
      label: `Periode ${ap.name}: ${ap.stage}`,
      detail: `${ap.employeeCount} karyawan · Net ${ap.netPay.toLocaleString("id-ID")}`,
      actionLabel: "Proses Periode",
      tone: "info",
      targetTab: "penggajian",
      targetPeriodKey: ap.periodKey,
      targetRecordId: ap.id,
    });
  }

  const taskQueue: PayrollTaskQueueItem[] = [
    ...pendingAttendance.slice(0, 3).map((rec) => ({
      id: `tq-att-${rec.id}`,
      task: `Verifikasi absensi ${rec.employeeName}`,
      reference: rec.code,
      stageLabel: "Absensi & Lembur",
      status: "Perlu ditinjau" as const,
      actionLabel: "Tinjau",
      targetTab: "absensi-kinerja" as const,
      targetSubView: "absensi" as const,
      targetPeriodKey: rec.periodKey,
      targetRecordId: rec.id,
      description: rec.anomalyNote,
      ownerRole: "HR Payroll Staff",
    })),
    ...activePayPeriods.slice(0, 3).map((p) => ({
      id: `tq-pay-${p.id}`,
      task: `${p.stage} — ${p.name}`,
      reference: p.code,
      stageLabel: "Penggajian",
      status:
        p.stage === "Menunggu Persetujuan"
          ? ("Menunggu persetujuan" as const)
          : ("Sedang berjalan" as const),
      actionLabel: "Buka",
      targetTab: "penggajian" as const,
      targetPeriodKey: p.periodKey,
      targetRecordId: p.id,
      description: p.summaryNote,
      ownerRole:
        p.stage === "Menunggu Persetujuan"
          ? "Manager Penggajian"
          : "Finance Penggajian",
    })),
  ];

  return {
    periods,
    periodOptions,
    trendSeries,
    followUps,
    taskQueue,
    payrollIdsByPeriod,
    payrollRowsByPeriod,
    draftJurnalIdsByPeriod,
  };
}
