"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RotateCcw, Send, Trash2, Plus } from "lucide-react";
import styles from "./penggajian.module.css";

type EvaluasiStatus = "Draft" | "Submitted" | "Returned" | "Validated_HR";

interface BawahanItem {
  id_karyawan: number;
  nama_karyawan: string;
  jabatan: string | null;
}

interface EvaluasiRow {
  id_evaluasi: number;
  id_karyawan: number;
  id_penilai: number | null;
  id_validator_hr: number | null;
  periode_evaluasi: string;
  skor_kinerja: number | null;
  keterangan_evaluasi: string | null;
  status: EvaluasiStatus;
  catatan_validasi_hr: string | null;
  tgl_dinilai: string | null;
  tgl_disubmit: string | null;
  tgl_divalidasi: string | null;
  karyawan?: {
    id_karyawan: number;
    nama_karyawan: string;
    jabatan: string | null;
    id_atasan: number | null;
  } | null;
}

interface ActorContext {
  id_user: number;
  id_karyawan: number;
  is_hr_validator: boolean;
}

const STATUS_BADGE_MAP: Record<
  EvaluasiStatus,
  { label: string; bg: string; color: string }
> = {
  Draft: { label: "Draft", bg: "#eef2f6", color: "#334155" },
  Submitted: { label: "Submitted", bg: "#dbeafe", color: "#1d4ed8" },
  Returned: { label: "Returned", bg: "#fef3c7", color: "#b45309" },
  Validated_HR: { label: "Validated_HR", bg: "#dcfce7", color: "#15803d" },
};

export function Uc10EvaluasiPanel({
  periode = "2026-10",
  onPeriodeChange,
}: {
  periode?: string;
  onPeriodeChange?: (next: string) => void;
}) {
  const [internalPeriode, setInternalPeriode] = useState(periode);
  const selectedPeriode = onPeriodeChange ? periode : internalPeriode;
  const [actor, setActor] = useState<ActorContext | null>(null);
  const [bawahan, setBawahan] = useState<BawahanItem[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluasiRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Form buat evaluasi baru
  const [newKaryawanId, setNewKaryawanId] = useState<string>("");
  const [newSkor, setNewSkor] = useState<string>("85");
  const [newKeterangan, setNewKeterangan] = useState<string>("");

  // Form edit / return / validate detail
  const [editSkor, setEditSkor] = useState<string>("");
  const [editKeterangan, setEditKeterangan] = useState<string>("");
  const [hrCatatan, setHrCatatan] = useState<string>("");

  const fetchLatest = useCallback(async (targetPeriode: string) => {
    const [bawahanRes, evalRes] = await Promise.all([
      fetch("/api/backend/penggajian/evaluasi/bawahan", {
        credentials: "same-origin",
        cache: "no-store",
      }),
      fetch(
        `/api/backend/penggajian/evaluasi?periode_evaluasi=${encodeURIComponent(
          targetPeriode
        )}`,
        {
          credentials: "same-origin",
          cache: "no-store",
        }
      ),
    ]);

    const bawahanJson = await bawahanRes.json();
    if (!bawahanRes.ok) {
      throw new Error(
        bawahanJson.error ||
          bawahanJson.message ||
          "Gagal memuat konteks aktor UC-10"
      );
    }

    const evalJson = await evalRes.json();
    if (!evalRes.ok) {
      throw new Error(
        evalJson.error ||
          evalJson.message ||
          "Gagal memuat daftar evaluasi kinerja"
      );
    }

    return {
      ctx: (bawahanJson.data?.actor ?? null) as ActorContext | null,
      subList: (bawahanJson.data?.bawahan ?? []) as BawahanItem[],
      rows: (evalJson.data ?? []) as EvaluasiRow[],
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const { ctx, subList, rows } = await fetchLatest(selectedPeriode);
      setActor(ctx);
      setBawahan(subList);
      setNewKaryawanId((prev) =>
        prev || (subList.length > 0 ? String(subList[0].id_karyawan) : "")
      );
      setEvaluations(rows);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat data UC-10"
      );
    } finally {
      setLoading(false);
    }
  }, [fetchLatest, selectedPeriode]);

  useEffect(() => {
    let cancelled = false;
    fetchLatest(selectedPeriode)
      .then(({ ctx, subList, rows }) => {
        if (cancelled) return;
        setActor(ctx);
        setBawahan(subList);
        setNewKaryawanId((prev) =>
          prev || (subList.length > 0 ? String(subList[0].id_karyawan) : "")
        );
        setEvaluations(rows);
        setErrorMsg("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal memuat data UC-10"
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchLatest, selectedPeriode]);

  const selectedEval =
    evaluations.find((e) => e.id_evaluasi === selectedId) ?? null;

  function selectRow(row: EvaluasiRow) {
    setSelectedId(row.id_evaluasi);
    setEditSkor(row.skor_kinerja !== null ? String(row.skor_kinerja) : "");
    setEditKeterangan(row.keterangan_evaluasi ?? "");
    setHrCatatan("");
    setErrorMsg("");
    setSuccessMsg("");
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newKaryawanId) return;
    setSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const res = await fetch("/api/backend/penggajian/evaluasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          id_karyawan: Number(newKaryawanId),
          periode_evaluasi: selectedPeriode,
          skor_kinerja: newSkor.trim() === "" ? null : Number(newSkor),
          keterangan_evaluasi: newKeterangan.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal membuat evaluasi Draft");
      }
      setSuccessMsg("Evaluasi Draft berhasil dibuat.");
      setNewKeterangan("");
      await loadData();
      if (json.data?.id_evaluasi) {
        selectRow(json.data);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal membuat evaluasi");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEval) return;
    setSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const res = await fetch(
        `/api/backend/penggajian/evaluasi/${selectedEval.id_evaluasi}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            skor_kinerja: editSkor.trim() === "" ? null : Number(editSkor),
            keterangan_evaluasi: editKeterangan.trim() || null,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal memperbarui evaluasi");
      }
      setSuccessMsg("Perubahan penilaian berhasil disimpan.");
      await loadData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memperbarui evaluasi");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(
    aksi: "submit" | "return" | "validate" | "delete"
  ) {
    if (!selectedEval) return;
    setSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const url =
        aksi === "delete"
          ? `/api/backend/penggajian/evaluasi/${selectedEval.id_evaluasi}`
          : `/api/backend/penggajian/evaluasi/${selectedEval.id_evaluasi}/${aksi}`;

      const res = await fetch(url, {
        method: aksi === "delete" ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body:
          aksi === "return" || aksi === "validate"
            ? JSON.stringify({ catatan: hrCatatan.trim() || null })
            : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `Gagal melakukan aksi ${aksi}`);
      }
      if (aksi === "delete") {
        setSelectedId(null);
        setSuccessMsg("Evaluasi Draft berhasil dihapus.");
      } else {
        setSuccessMsg(`Aksi ${aksi} berhasil dijalankan.`);
      }
      setHrCatatan("");
      await loadData();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : `Gagal melakukan aksi ${aksi}`
      );
    } finally {
      setSubmitting(false);
    }
  }

  const isOriginalSupervisor =
    Boolean(actor && selectedEval) &&
    selectedEval?.id_penilai === actor?.id_karyawan &&
    selectedEval?.karyawan?.id_atasan === actor?.id_karyawan;

  const canSupervisorEdit =
    isOriginalSupervisor &&
    (selectedEval?.status === "Draft" || selectedEval?.status === "Returned");

  const canHrDecide =
    Boolean(actor?.is_hr_validator) && selectedEval?.status === "Submitted";

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardHeaderStack}>
            <h2 className={styles.cardTitle}>
              Evaluasi Kinerja (UC-10) — Periode {selectedPeriode}
            </h2>
            <p className={styles.cardSubtitle}>
              {actor
                ? `Aktor aktif: ID Karyawan #${actor.id_karyawan}${
                    actor.is_hr_validator ? " · Validator HR (kpi:validate)" : ""
                  }${bawahan.length > 0 ? ` · Atasan langsung (${bawahan.length} bawahan)` : ""}`
                : "Terhubung ke API Backend UC-10"}
            </p>
          </div>
          <div className={styles.headerControls}>
            <label htmlFor="uc10-periode" className={styles.filterLabel}>
              Periode
            </label>
            <div className={styles.selectControl}>
              <select
                id="uc10-periode"
                value={selectedPeriode}
                onChange={(e) => {
                  if (!onPeriodeChange) {
                    setInternalPeriode(e.target.value);
                  }
                  setSelectedId(null);
                  onPeriodeChange?.(e.target.value);
                }}
              >
                <option value="2026-09">September 2026 (2026-09)</option>
                <option value="2026-10">Oktober 2026 (2026-10)</option>
                <option value="2026-11">November 2026 (2026-11)</option>
                <option value="2026-12">Desember 2026 (2026-12)</option>
              </select>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: "10px 14px",
              marginBottom: "12px",
              borderRadius: "8px",
              background: "#fee2e2",
              color: "#991b1b",
              fontSize: "13px",
            }}
          >
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div
            role="status"
            style={{
              padding: "10px 14px",
              marginBottom: "12px",
              borderRadius: "8px",
              background: "#dcfce7",
              color: "#166534",
              fontSize: "13px",
            }}
          >
            {successMsg}
          </div>
        )}

        {bawahan.length > 0 && (
          <form
            onSubmit={handleCreate}
            style={{
              display: "grid",
              gridTemplateColumns: "1.4fr 0.7fr 1.6fr auto",
              gap: "10px",
              alignItems: "end",
              padding: "12px",
              marginBottom: "16px",
              borderRadius: "10px",
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
            }}
          >
            <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
              Bawahan Langsung
              <select
                value={newKaryawanId}
                onChange={(e) => setNewKaryawanId(e.target.value)}
                disabled={submitting}
              >
                {bawahan.map((b) => (
                  <option key={b.id_karyawan} value={b.id_karyawan}>
                    {b.nama_karyawan} ({b.jabatan ?? "-"})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
              Skor (0–100)
              <input
                type="number"
                min={0}
                max={100}
                value={newSkor}
                onChange={(e) => setNewSkor(e.target.value)}
                disabled={submitting}
              />
            </label>
            <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
              Keterangan Penilaian
              <input
                type="text"
                value={newKeterangan}
                onChange={(e) => setNewKeterangan(e.target.value)}
                placeholder="Catatan kinerja, kedisiplinan, kepatuhan"
                disabled={submitting}
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "9px 14px",
                borderRadius: "8px",
                background: "#1d4ed8",
                color: "#fff",
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              <Plus size={16} /> Buat Draft
            </button>
          </form>
        )}

        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Karyawan</th>
                <th>Jabatan</th>
                <th>Periode</th>
                <th>Skor</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className={styles.emptyRow}>
                    Memuat data evaluasi kinerja...
                  </td>
                </tr>
              ) : evaluations.length === 0 ? (
                <tr>
                  <td colSpan={7} className={styles.emptyRow}>
                    Belum ada evaluasi kinerja pada periode {selectedPeriode}.
                  </td>
                </tr>
              ) : (
                evaluations.map((row) => {
                  const badge = STATUS_BADGE_MAP[row.status];
                  return (
                    <tr key={row.id_evaluasi}>
                      <td>#{row.id_evaluasi}</td>
                      <td>
                        <strong>
                          {row.karyawan?.nama_karyawan ?? `#${row.id_karyawan}`}
                        </strong>
                      </td>
                      <td>{row.karyawan?.jabatan ?? "-"}</td>
                      <td>{row.periode_evaluasi}</td>
                      <td className={styles.tabular}>
                        {row.skor_kinerja !== null ? `${row.skor_kinerja} / 100` : "-"}
                      </td>
                      <td>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: "999px",
                            fontSize: "12px",
                            fontWeight: 600,
                            background: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => selectRow(row)}
                          style={{
                            padding: "5px 10px",
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            background: "#fff",
                            cursor: "pointer",
                            fontSize: "12px",
                          }}
                        >
                          Kelola
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {selectedEval && (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <div className={styles.cardHeaderStack}>
              <h3 className={styles.cardTitle}>
                Detail Evaluasi #{selectedEval.id_evaluasi} —{" "}
                {selectedEval.karyawan?.nama_karyawan ??
                  `#${selectedEval.id_karyawan}`}
              </h3>
              <p className={styles.cardSubtitle}>
                Status: {selectedEval.status} · Penilai ID: #
                {selectedEval.id_penilai ?? "-"} · Validator HR ID: #
                {selectedEval.id_validator_hr ?? "-"}
              </p>
            </div>
          </div>

          {selectedEval.catatan_validasi_hr && (
            <div
              style={{
                padding: "10px 14px",
                marginBottom: "12px",
                borderRadius: "8px",
                background: "#fef3c7",
                color: "#92400e",
                fontSize: "13px",
              }}
            >
              <strong>Catatan HR:</strong> {selectedEval.catatan_validasi_hr}
            </div>
          )}

          {canSupervisorEdit ? (
            <form
              onSubmit={handleUpdate}
              style={{ display: "grid", gap: "12px", maxWidth: "560px" }}
            >
              <label style={{ display: "grid", gap: "4px", fontSize: "13px" }}>
                Skor Kinerja (0–100)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={editSkor}
                  onChange={(e) => setEditSkor(e.target.value)}
                  disabled={submitting}
                />
              </label>
              <label style={{ display: "grid", gap: "4px", fontSize: "13px" }}>
                Keterangan Evaluasi
                <textarea
                  rows={3}
                  value={editKeterangan}
                  onChange={(e) => setEditKeterangan(e.target.value)}
                  disabled={submitting}
                />
              </label>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "1px solid #1d4ed8",
                    background: "#fff",
                    color: "#1d4ed8",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  Simpan Perubahan
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction("submit")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#1d4ed8",
                    color: "#fff",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  <Send size={15} /> Submit ke HR
                </button>
                {selectedEval.status === "Draft" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAction("delete")}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "8px 14px",
                      borderRadius: "8px",
                      border: "none",
                      background: "#dc2626",
                      color: "#fff",
                      cursor: "pointer",
                      fontWeight: 600,
                    }}
                  >
                    <Trash2 size={15} /> Hapus Draft
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div style={{ display: "grid", gap: "8px", fontSize: "14px" }}>
              <div>
                <strong>Skor Kinerja (Read-Only):</strong>{" "}
                {selectedEval.skor_kinerja ?? "-"} / 100
              </div>
              <div>
                <strong>Keterangan Penilai:</strong>{" "}
                {selectedEval.keterangan_evaluasi ?? "-"}
              </div>
            </div>
          )}

          {canHrDecide && (
            <div
              style={{
                display: "grid",
                gap: "10px",
                marginTop: "16px",
                paddingTop: "14px",
                borderTop: "1px solid #e2e8f0",
                maxWidth: "560px",
              }}
            >
              <label style={{ display: "grid", gap: "4px", fontSize: "13px" }}>
                Catatan HR (wajib jika mengembalikan evaluasi)
                <textarea
                  rows={2}
                  value={hrCatatan}
                  onChange={(e) => setHrCatatan(e.target.value)}
                  placeholder="Tuliskan catatan validasi atau alasan pengembalian..."
                  disabled={submitting}
                />
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction("validate")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#15803d",
                    color: "#fff",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  <CheckCircle2 size={15} /> Validasi HR
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleAction("return")}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "none",
                    background: "#d97706",
                    color: "#fff",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  <RotateCcw size={15} /> Kembalikan ke Penilai
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
