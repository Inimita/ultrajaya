"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import { can } from "@/lib/auth/permissions";
import foundationStyles from "@/components/foundation.module.css";
import { CycleTaxJournalPanel } from "../cycle-tax-journal-panel";
import {
  PENGELUARAN_TABS,
  PURCHASING_DOC_OPTIONS,
  actionLabelForPo,
  actionLabelForReceipt,
  actionLabelForRequest,
  actionLabelForRfq,
  actionLabelForVendorInvoice,
  computePayablesSnapshot,
  formatQty,
  formatRupiahCompact,
  formatRupiahFull,
  type GoodsReceiptRecord,
  type PayablesDateOption,
  type PengeluaranTab,
  type PeriodOption,
  type PoStatus,
  type PurchaseOrderRecord,
  type PurchaseRequestRecord,
  type PurchasingDocType,
  type QcStatus,
  type RequestPriority,
  type RequestStatus,
  type RfqRecord,
  type RfqStatus,
  type SupplierRecord,
  type VendorInvoiceRecord,
  type VendorInvoiceStatus,
} from "./data";
import {
  buildPengeluaranSummaryBundle,
  extractItems,
  mapFakturToVendorInvoice,
  mapPemasokToSupplier,
  mapPenerimaanToReceipt,
  mapPermintaanToRequest,
  mapPoRowToRecord,
  mapRfqRowToRecord,
  type BahanDbRow,
  type FakturPemasokDbRow,
  type PemasokDbRow,
  type PembayaranDbRow,
  type PenerimaanDbRow,
  type PermintaanBahanDbRow,
  type PoDbRow,
  type RfqDbRow,
  type TransaksiUtangDbRow,
} from "./be-mappers";
import {
  PayablesAgingBars,
  PengeluaranTrendChart,
  PurchasingStatusSummary,
  QcOutcomeBreakdown,
} from "./charts";
import {
  CreatePoDrawer,
  CreateRequestDrawer,
  CreateRfqDrawer,
  InvoiceDetailDrawer,
  PoDetailDrawer,
  PoStatusPill,
  QcStatusPill,
  ReceiptDetailDrawer,
  RecordReceiptDrawer,
  RequestDetailDrawer,
  RequestPriorityPill,
  RequestStatusPill,
  RfqDetailDrawer,
  RfqStatusPill,
  SuppliersDrawer,
  TaskStatusPill,
  VendorInvoiceStatusPill,
} from "./drawers";
import styles from "./pengeluaran.module.css";

function normalizeTab(raw?: string): PengeluaranTab {
  if (raw === "pembelian" || raw === "penerimaan" || raw === "utang") {
    return raw;
  }
  return "ringkasan";
}

function normalizeDocType(raw?: string): PurchasingDocType {
  if (raw === "rfq" || raw === "po" || raw === "fpbb") {
    return raw;
  }
  return "fpbb";
}

export function PengeluaranView({
  user,
  initialTab,
  initialDocType,
}: {
  user: User;
  initialTab?: string;
  initialDocType?: string;
}) {
  const [activeTab, setActiveTab] = useState<PengeluaranTab>(() =>
    normalizeTab(initialTab),
  );
  const [period, setPeriod] = useState<PeriodOption>("30d");
  const [payablesDate, setPayablesDate] =
    useState<PayablesDateOption>("2026-11-16");

  // Pembelian document selector & filters
  const [docType, setDocType] = useState<PurchasingDocType>(() =>
    normalizeDocType(initialDocType),
  );
  const [purchasingSearch, setPurchasingSearch] = useState("");
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    "ALL" | RequestStatus
  >("ALL");
  const [rfqStatusFilter, setRfqStatusFilter] = useState<"ALL" | RfqStatus>(
    "ALL",
  );
  const [poStatusFilter, setPoStatusFilter] = useState<"ALL" | PoStatus>("ALL");

  // Penerimaan filters
  const [receiptSearch, setReceiptSearch] = useState("");
  const [qcStatusFilter, setQcStatusFilter] = useState<"ALL" | QcStatus>("ALL");

  // Utang & Pembayaran filters
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<
    "ALL" | VendorInvoiceStatus
  >("ALL");

  // Domain state (fetched from Backend API)
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [rawMaterials, setRawMaterials] = useState<BahanDbRow[]>([]);
  const [rawRequests, setRawRequests] = useState<PermintaanBahanDbRow[]>([]);
  const [requests, setRequests] = useState<PurchaseRequestRecord[]>([]);
  const [rawUtangByFaktur, setRawUtangByFaktur] = useState<
    Record<string, number>
  >({});
  const [payments, setPayments] = useState<PembayaranDbRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingProdOrders, setPendingProdOrders] = useState<
    Array<{
      id_order: string;
      tanggal_order: string | null;
      target_quantity: number | null;
      planning_note: string | null;
      fpbb_reference: string | null;
      rencana_produksi?: {
        bom?: {
          products?: { product_name?: string | null } | null;
        } | null;
      } | null;
    }>
  >([]);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(
    null,
  );
  const canVerifyFpbb = can(user, "requests:verify");
  const [rfqs, setRfqs] = useState<RfqRecord[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>([]);
  const [receipts, setReceipts] = useState<GoodsReceiptRecord[]>([]);
  const [invoices, setInvoices] = useState<VendorInvoiceRecord[]>([]);
  const [extraPaidThisSession, setExtraPaidThisSession] = useState(0);

  const loadPengeluaranBundle = useCallback(async () => {
    setSyncError("");
    try {
      const [
        pemasokRes,
        bahanRes,
        reqRes,
        rfqRes,
        poRes,
        grnRes,
        invRes,
        utangRes,
        payRes,
        prodOrdRes,
      ] = await Promise.all([
        fetch("/api/backend/siklus-pengeluaran/pemasok", { cache: "no-store" }),
        fetch("/api/backend/siklus-pengeluaran/bahan", { cache: "no-store" }),
        fetch("/api/backend/siklus-pengeluaran/permintaan-bahan", {
          cache: "no-store",
        }),
        fetch("/api/backend/siklus-pengeluaran/rfq", { cache: "no-store" }),
        fetch("/api/backend/siklus-pengeluaran/pesanan-pembelian", {
          cache: "no-store",
        }),
        fetch("/api/backend/siklus-pengeluaran/penerimaan-barang", {
          cache: "no-store",
        }),
        fetch("/api/backend/siklus-pengeluaran/faktur-pemasok", {
          cache: "no-store",
        }),
        fetch("/api/backend/siklus-pengeluaran/transaksi-utang", {
          cache: "no-store",
        }),
        fetch("/api/backend/siklus-pengeluaran/pembayaran", {
          cache: "no-store",
        }),
        fetch("/api/backend/produksi/orders", { cache: "no-store" }),
      ]);

      const pemasokRows = pemasokRes.ok
        ? extractItems<PemasokDbRow>(await pemasokRes.json())
        : [];
      const bahanRows = bahanRes.ok
        ? extractItems<BahanDbRow>(await bahanRes.json())
        : [];
      const reqRows = reqRes.ok
        ? extractItems<PermintaanBahanDbRow>(await reqRes.json())
        : [];
      const rfqRows = rfqRes.ok
        ? extractItems<RfqDbRow>(await rfqRes.json())
        : [];
      const poRows = poRes.ok ? extractItems<PoDbRow>(await poRes.json()) : [];
      const grnRows = grnRes.ok
        ? extractItems<PenerimaanDbRow>(await grnRes.json())
        : [];
      const invRows = invRes.ok
        ? extractItems<FakturPemasokDbRow>(await invRes.json())
        : [];
      const utangRows = utangRes.ok
        ? extractItems<TransaksiUtangDbRow>(await utangRes.json())
        : [];
      const payRows = payRes.ok
        ? extractItems<PembayaranDbRow>(await payRes.json())
        : [];

      const mappedSuppliers = pemasokRows.map(mapPemasokToSupplier);
      const supMap = new Map<number, SupplierRecord>();
      pemasokRows.forEach((p, idx) =>
        supMap.set(p.pemasok_id, mappedSuppliers[idx]),
      );

      const bahanMap = new Map<number, BahanDbRow>();
      bahanRows.forEach((b) => bahanMap.set(b.bahan_id, b));

      const mappedRequests = reqRows.map((r) =>
        mapPermintaanToRequest(r, bahanMap),
      );
      const reqMap = new Map<number, PurchaseRequestRecord>();
      reqRows.forEach((r, idx) =>
        reqMap.set(r.permintaan_id, mappedRequests[idx]),
      );

      const mappedRfqs = rfqRows.map((r) =>
        mapRfqRowToRecord(r, supMap, reqMap),
      );
      const rfqMap = new Map<number, RfqRecord>();
      rfqRows.forEach((r, idx) => rfqMap.set(r.rfq_id, mappedRfqs[idx]));

      const mappedPos = poRows.map((p) =>
        mapPoRowToRecord(p, supMap, bahanMap, reqMap, rfqMap),
      );
      const poMap = new Map<number, PurchaseOrderRecord>();
      poRows.forEach((p, idx) => poMap.set(p.po_id, mappedPos[idx]));

      const mappedGrns = grnRows.map((g) =>
        mapPenerimaanToReceipt(g, poMap, bahanMap),
      );

      const utangMap = new Map<number, TransaksiUtangDbRow>();
      const utangIdRecord: Record<string, number> = {};
      for (const u of utangRows) {
        utangMap.set(u.faktur_id, u);
        const uid = u.utang_id ?? u.id_utang;
        if (uid) utangIdRecord[String(u.faktur_id)] = uid;
      }

      const mappedInvoices = invRows.map((f) =>
        mapFakturToVendorInvoice(f, supMap, utangMap),
      );

      setSuppliers(mappedSuppliers);
      setRawMaterials(bahanRows);
      setRawRequests(reqRows);
      setRequests(mappedRequests);
      setRfqs(mappedRfqs);
      setOrders(mappedPos);
      setReceipts(mappedGrns);
      setInvoices(mappedInvoices);
      setRawUtangByFaktur(utangIdRecord);
      setPayments(payRows);

      if (prodOrdRes.ok) {
        const prodJson = (await prodOrdRes.json()) as {
          data?: Array<{
            id_order: string;
            status_order?: string;
            tanggal_order?: string | null;
            target_quantity?: number | null;
            planning_note?: string | null;
            fpbb_reference?: string | null;
            rencana_produksi?: {
              bom?: {
                products?: { product_name?: string | null } | null;
              } | null;
            } | null;
          }>;
        };
        setPendingProdOrders(
          (prodJson.data ?? [])
            .filter((o) => o.status_order === "Menunggu bahan (FPBB)")
            .map((o) => ({
              id_order: o.id_order,
              tanggal_order: o.tanggal_order ?? null,
              target_quantity: o.target_quantity ?? null,
              planning_note: o.planning_note ?? null,
              fpbb_reference: o.fpbb_reference ?? null,
              rencana_produksi: o.rencana_produksi ?? null,
            })),
        );
      }

      if (!pemasokRes.ok && !reqRes.ok && !poRes.ok) {
        setSyncError("Sebagian data siklus pengeluaran gagal dimuat dari backend.");
      }
    } catch {
      setSyncError("Gagal terhubung ke backend siklus pengeluaran.");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshPengeluaranBundle = useCallback(async () => {
    setLoading(true);
    await loadPengeluaranBundle();
  }, [loadPengeluaranBundle]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void loadPengeluaranBundle();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadPengeluaranBundle]);

  async function handleAccOrderBahan(orderId: string) {
    if (!canVerifyFpbb) return;
    setConfirmingOrderId(orderId);
    try {
      const res = await fetch(
        `/api/backend/produksi/orders/${encodeURIComponent(orderId)}/konfirmasi-bahan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planning_note:
              "Bahan baku diverifikasi & di-ACC tersedia oleh Warehouse (Pengeluaran).",
          }),
        },
      );
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.message ?? "Gagal mengonfirmasi bahan (ACC FPBB).");
      }
      await loadPengeluaranBundle();
      window.alert(
        `Order ${orderId} berhasil di-ACC Warehouse dan diteruskan ke status Siap dirilis.`,
      );
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Gagal ACC FPBB order produksi.",
      );
    } finally {
      setConfirmingOrderId(null);
    }
  }

  // Drawer open states
  const [suppliersOpen, setSuppliersOpen] = useState(false);
  const [createRequestOpen, setCreateRequestOpen] = useState(false);
  const [createRfqOpen, setCreateRfqOpen] = useState(false);
  const [createRfqInitialReqId, setCreateRfqInitialReqId] = useState<
    string | undefined
  >(undefined);
  const [createPoOpen, setCreatePoOpen] = useState(false);
  const [recordReceiptOpen, setRecordReceiptOpen] = useState(false);

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null,
  );
  const [selectedRfqId, setSelectedRfqId] = useState<string | null>(null);
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(
    null,
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(
    null,
  );

  const activeTabMeta =
    PENGELUARAN_TABS.find((t) => t.key === activeTab) ?? PENGELUARAN_TABS[0];

  function syncUrl(nextTab: PengeluaranTab, nextDoc?: PurchasingDocType) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextTab === "ringkasan") {
      url.searchParams.delete("tab");
      url.searchParams.delete("doc");
    } else {
      url.searchParams.set("tab", nextTab);
      if (nextTab === "pembelian" && nextDoc) {
        url.searchParams.set("doc", nextDoc);
      } else {
        url.searchParams.delete("doc");
      }
    }
    window.history.replaceState(null, "", url.toString());
  }

  function selectTab(next: PengeluaranTab, nextDoc?: PurchasingDocType) {
    setActiveTab(next);
    if (nextDoc) {
      setDocType(nextDoc);
    }
    syncUrl(next, nextDoc ?? docType);
  }

  function selectDocType(nextDoc: PurchasingDocType) {
    setDocType(nextDoc);
    setPurchasingSearch("");
    syncUrl(activeTab, nextDoc);
  }

  // Navigate to any document across all tabs from follow-ups, task queue, or cross-links
  function handleOpenDocumentByRef(
    targetTab: PengeluaranTab,
    reference: string,
    targetDoc?: PurchasingDocType,
  ) {
    selectTab(targetTab, targetDoc);
    if (reference.startsWith("FPBB-")) {
      setDocType("fpbb");
      const found = requests.find((r) => r.number === reference);
      if (found) setSelectedRequestId(found.id);
    } else if (reference.startsWith("RFQ-")) {
      setDocType("rfq");
      const found = rfqs.find((r) => r.number === reference);
      if (found) setSelectedRfqId(found.id);
    } else if (reference.startsWith("PO-")) {
      if (targetTab === "pembelian") setDocType("po");
      const found = orders.find((o) => o.number === reference);
      if (found) setSelectedPoId(found.id);
    } else if (reference.startsWith("GRN-")) {
      const found = receipts.find((g) => g.number === reference);
      if (found) setSelectedReceiptId(found.id);
    } else if (reference.startsWith("INV-")) {
      const found = invoices.find((inv) => inv.number === reference);
      if (found) setSelectedInvoiceId(found.id);
    }
  }

  // Computed live payables snapshot & Ringkasan bundle
  const payablesSnapshot = computePayablesSnapshot(
    invoices,
    payablesDate,
    extraPaidThisSession,
  );

  const summaryBundle = useMemo(
    () =>
      buildPengeluaranSummaryBundle({
        period,
        payablesDate,
        requests,
        rfqs,
        orders,
        receipts,
        invoices,
        payments,
      }),
    [period, payablesDate, requests, rfqs, orders, receipts, invoices, payments],
  );
  const livePeriodDataset = summaryBundle.periodDataset;

  // Filtered lists for Pembelian
  const queryText = purchasingSearch.trim().toLowerCase();

  const filteredRequests = requests.filter((req) => {
    if (requestStatusFilter !== "ALL" && req.status !== requestStatusFilter) {
      return false;
    }
    if (!queryText) return true;
    return (
      req.number.toLowerCase().includes(queryText) ||
      req.materialName.toLowerCase().includes(queryText) ||
      req.productionRef.toLowerCase().includes(queryText)
    );
  });

  const filteredRfqs = rfqs.filter((rfq) => {
    if (rfqStatusFilter !== "ALL" && rfq.status !== rfqStatusFilter) {
      return false;
    }
    if (!queryText) return true;
    return (
      rfq.number.toLowerCase().includes(queryText) ||
      rfq.requestNumber.toLowerCase().includes(queryText) ||
      rfq.materialName.toLowerCase().includes(queryText) ||
      rfq.offers.some((o) => o.supplierName.toLowerCase().includes(queryText))
    );
  });

  const filteredOrders = orders.filter((po) => {
    if (poStatusFilter !== "ALL" && po.status !== poStatusFilter) {
      return false;
    }
    if (!queryText) return true;
    return (
      po.number.toLowerCase().includes(queryText) ||
      po.supplierName.toLowerCase().includes(queryText) ||
      po.requestNumber.toLowerCase().includes(queryText) ||
      po.rfqNumber.toLowerCase().includes(queryText)
    );
  });

  // Filtered list for Penerimaan
  const filteredReceipts = receipts.filter((rcpt) => {
    if (qcStatusFilter !== "ALL" && rcpt.qcStatus !== qcStatusFilter) {
      return false;
    }
    const q = receiptSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      rcpt.number.toLowerCase().includes(q) ||
      rcpt.poNumber.toLowerCase().includes(q) ||
      rcpt.supplierName.toLowerCase().includes(q) ||
      rcpt.lines.some((l) => l.materialName.toLowerCase().includes(q))
    );
  });

  // Filtered list for Utang & Pembayaran
  const filteredInvoices = invoices.filter((inv) => {
    if (invoiceStatusFilter !== "ALL" && inv.status !== invoiceStatusFilter) {
      return false;
    }
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      inv.number.toLowerCase().includes(q) ||
      inv.supplierName.toLowerCase().includes(q) ||
      inv.poNumber.toLowerCase().includes(q) ||
      inv.grnNumber.toLowerCase().includes(q)
    );
  });

  // Selected records for drawers
  const selectedRequest =
    requests.find((r) => r.id === selectedRequestId) ?? null;
  const selectedRfq = rfqs.find((r) => r.id === selectedRfqId) ?? null;
  const selectedPo = orders.find((o) => o.id === selectedPoId) ?? null;
  const selectedReceipt =
    receipts.find((g) => g.id === selectedReceiptId) ?? null;
  const selectedInvoice =
    invoices.find((i) => i.id === selectedInvoiceId) ?? null;

  // Mutation handlers (terhubung ke Backend API)
  async function handleCreateRequest(input: {
    materialId: string;
    materialName: string;
    quantity: number;
    unit: "L" | "kg" | "pcs";
    availableStock: number;
    minimumStock: number;
    productionRef: string;
    requiredDateLabel: string;
    priority: RequestPriority;
    purpose: string;
  }) {
    setActionError("");
    const matchedMat =
      rawMaterials.find(
        (m) =>
          String(m.bahan_id) === input.materialId ||
          m.kode_bahan === input.materialId ||
          m.nama_bahan.toLowerCase() === input.materialName.toLowerCase(),
      ) ?? rawMaterials[0];
    if (!matchedMat) {
      setActionError("Data master bahan dari backend belum tersedia.");
      return;
    }
    const prioritas =
      input.priority === "Mendesak"
        ? "Darurat"
        : input.priority === "Tinggi"
          ? "Tinggi"
          : "Normal";
    try {
      const res = await fetch("/api/backend/siklus-pengeluaran/permintaan-bahan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tanggal_dibutuhkan: new Date().toISOString().slice(0, 10),
          no_perintah_produksi: input.productionRef || null,
          departemen: "Produksi",
          alasan: input.purpose || "Kebutuhan produksi",
          prioritas,
          details: [
            {
              bahan_id: matchedMat.bahan_id,
              jumlah: input.quantity,
              satuan: input.unit,
            },
          ],
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal membuat FPBB.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat membuat FPBB.");
    }
  }

  async function handleVerifyRequest(
    requestId: string,
    outcome: "Terverifikasi" | "Stok mencukupi",
    note: string,
  ) {
    setActionError("");
    const rawReq = rawRequests.find((r) => String(r.permintaan_id) === requestId);
    const req = requests.find((r) => r.id === requestId);
    const details = (rawReq?.details ?? []).map((d) => ({
      detail_permintaan_id: d.detail_permintaan_id,
      stok_tersedia:
        outcome === "Stok mencukupi"
          ? Math.max(Number(d.jumlah), Number(d.stok_tersedia ?? d.jumlah))
          : Number(d.stok_tersedia ?? 0),
    }));
    if (details.length === 0) {
      setActionError("Detail FPBB tidak ditemukan untuk verifikasi.");
      return;
    }
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/permintaan-bahan/${encodeURIComponent(requestId)}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            layak_diproses: outcome === "Terverifikasi",
            details,
            catatan_perubahan: note || req?.verificationNote || null,
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal memverifikasi FPBB.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat verifikasi FPBB.");
    }
  }

  async function handleCreateRfq(input: {
    requestId: string;
    dueDateLabel: string;
    invitedSupplierIds: string[];
  }) {
    setActionError("");
    const supplierId = Number(input.invitedSupplierIds[0] ?? suppliers[0]?.id);
    if (!supplierId) {
      setActionError("Pilih pemasok terlebih dahulu.");
      return;
    }
    const validUntil = new Date(Date.now() + 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    try {
      const res = await fetch("/api/backend/siklus-pengeluaran/rfq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          permintaan_id: Number(input.requestId),
          pemasok_id: supplierId,
          berlaku_sampai: validUntil,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal membuat RFQ.");
        return;
      }
      await loadPengeluaranBundle();
      setDocType("rfq");
    } catch {
      setActionError("Gagal terhubung ke server saat membuat RFQ.");
    }
  }

  async function handleRecordOffer(
    rfqId: string,
    offerInput: {
      supplierId: string;
      unitPrice: number;
      leadTimeDays: number;
      evaluationNotes: string;
    },
  ) {
    const rfq = rfqs.find((r) => r.id === rfqId);
    if (!rfq) return;
    setActionError("");
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/rfq/${encodeURIComponent(rfqId)}/offers`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nilai_penawaran: offerInput.unitPrice * Math.max(1, rfq.quantity),
            tanggal_penawaran: new Date().toISOString().slice(0, 10),
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal mencatat penawaran RFQ.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat mencatat penawaran.");
    }
  }

  async function handleSelectWinningOffer(
    rfqId: string,
    _offerId: string,
    awardReason: string,
  ) {
    setActionError("");
    try {
      await fetch(
        `/api/backend/siklus-pengeluaran/rfq/${encodeURIComponent(rfqId)}/evaluate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            skor_evaluasi: 92,
            dasar_pemilihan: awardReason,
          }),
        },
      );
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/rfq/${encodeURIComponent(rfqId)}/select`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status_pemilihan: "Terpilih",
            dasar_pemilihan: awardReason,
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal memilih pemenang RFQ.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat memilih pemenang RFQ.");
    }
  }

  async function handleCreatePo(input: {
    rfqId?: string;
    supplierId: string;
    materialName: string;
    quantity: number;
    unit: "L" | "kg" | "pcs";
    unitPrice: number;
    paymentTerms: string;
    deliveryTerms: string;
  }) {
    setActionError("");
    const linkedRfq = rfqs.find((r) => r.id === input.rfqId);
    const matchedMat =
      rawMaterials.find(
        (m) =>
          String(m.bahan_id) === linkedRfq?.materialId ||
          m.nama_bahan.toLowerCase() === input.materialName.toLowerCase(),
      ) ?? rawMaterials[0];
    if (!matchedMat) {
      setActionError("Master bahan belum tersedia untuk membuat PO.");
      return;
    }
    try {
      const res = await fetch(
        "/api/backend/siklus-pengeluaran/pesanan-pembelian",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rfq_id: input.rfqId ? Number(input.rfqId) : null,
            permintaan_id: linkedRfq?.requestId
              ? Number(linkedRfq.requestId)
              : null,
            pemasok_id: Number(input.supplierId),
            tanggal_pengiriman: new Date(Date.now() + 5 * 86_400_000)
              .toISOString()
              .slice(0, 10),
            alamat_pengiriman: "Gudang Bandung RM",
            termin_pembayaran: input.paymentTerms || "Net 30 Hari",
            details: [
              {
                bahan_id: matchedMat.bahan_id,
                jumlah: input.quantity,
                harga_satuan: input.unitPrice,
              },
            ],
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal membuat PO.");
        return;
      }
      await loadPengeluaranBundle();
      setDocType("po");
    } catch {
      setActionError("Gagal terhubung ke server saat membuat PO.");
    }
  }

  function handleCreatePoFromRfq(rfqId: string) {
    const targetRfq = rfqs.find((r) => r.id === rfqId);
    if (!targetRfq) return;
    const win =
      targetRfq.offers.find((o) => o.isSelected) ?? targetRfq.offers[0];
    if (!win) return;
    void handleCreatePo({
      rfqId: targetRfq.id,
      supplierId: win.supplierId,
      materialName: targetRfq.materialName,
      quantity: targetRfq.quantity,
      unit: targetRfq.unit,
      unitPrice: win.unitPrice,
      paymentTerms: win.paymentTerms,
      deliveryTerms: "Franco Gudang Bandung RM",
    });
  }

  async function handleApprovePo(poId: string, note: string) {
    setActionError("");
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/pesanan-pembelian/${encodeURIComponent(poId)}/approval`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keputusan: "Disetujui", alasan: note }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal menyetujui PO.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat menyetujui PO.");
    }
  }

  async function handleRequestRevisionPo(poId: string, reason: string) {
    setActionError("");
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/pesanan-pembelian/${encodeURIComponent(poId)}/approval`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keputusan: "Perlu Revisi", alasan: reason }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal meminta revisi PO.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat meminta revisi PO.");
    }
  }

  function handleResubmitRevisedPo(poId: string, note: string) {
    setOrders((prev) =>
      prev.map((po) =>
        po.id === poId
          ? {
              ...po,
              status: "Menunggu persetujuan",
              revision: po.revision + 1,
              notes: note,
            }
          : po,
      ),
    );
  }

  async function handleSendPoToVendor(poId: string) {
    setActionError("");
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/pesanan-pembelian/${encodeURIComponent(poId)}/send`,
        { method: "POST" },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal mengirim PO ke pemasok.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat mengirim PO.");
    }
  }

  async function handleRecordReceipt(input: {
    poId: string;
    receivedQty: number;
    deliveryNoteNumber: string;
    batchNumber: string;
    storageLocation: string;
  }) {
    setActionError("");
    const po = orders.find((p) => p.id === input.poId);
    const firstLine = po?.lines[0];
    const matchedMat =
      rawMaterials.find(
        (m) =>
          m.nama_bahan.toLowerCase() ===
          (firstLine?.materialName ?? "").toLowerCase(),
      ) ?? rawMaterials[0];
    if (!po || !matchedMat) {
      setActionError("PO atau master bahan tidak ditemukan.");
      return;
    }
    try {
      const res = await fetch(
        "/api/backend/siklus-pengeluaran/penerimaan-barang",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            po_id: Number(input.poId),
            tanggal_penerimaan: new Date().toISOString().slice(0, 10),
            details: [
              {
                bahan_id: matchedMat.bahan_id,
                jumlah_diterima: input.receivedQty,
              },
            ],
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal mencatat penerimaan barang.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat mencatat penerimaan.");
    }
  }

  async function handleCompleteInspection(
    receiptId: string,
    acceptedQty: number,
    heldQty: number,
    qcNotes: string,
  ) {
    setActionError("");
    const rcpt = receipts.find((r) => r.id === receiptId);
    const firstLine = rcpt?.lines[0];
    if (!firstLine) return;
    try {
      const res = await fetch(
        `/api/backend/siklus-pengeluaran/penerimaan-barang/${encodeURIComponent(receiptId)}/qc`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status_qc: heldQty > 0 ? "Ditahan" : "Lolos QC",
            catatan_selisih: qcNotes,
            details: [
              {
                detail_penerimaan_id: Number(firstLine.id),
                jumlah_lolos: acceptedQty,
                jumlah_ditolak: heldQty,
              },
            ],
          }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal menyimpan hasil inspeksi QC.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat menyimpan QC.");
    }
  }

  function handleMatchInvoice(invoiceId: string) {
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const hasMismatch = inv.lines.some(
          (l) => l.discrepancyType !== "NONE",
        );
        return {
          ...inv,
          status: hasMismatch ? "Selisih ditahan" : "Siap dicatat utang",
        };
      }),
    );
  }

  function handleResolveDiscrepancy(invoiceId: string, resolutionNote: string) {
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId
          ? {
              ...inv,
              status: "Siap dicatat utang",
              discrepancyResolutionNote: resolutionNote,
            }
          : inv,
      ),
    );
  }

  async function handleRecordPayable(invoiceId: string) {
    setActionError("");
    try {
      const res = await fetch(
        "/api/backend/siklus-pengeluaran/transaksi-utang",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ faktur_id: Number(invoiceId) }),
        },
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal mencatat transaksi utang.");
        return;
      }
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat mencatat utang.");
    }
  }

  async function handleProcessPayment(
    invoiceId: string,
    paidAmount: number,
    bankAccount: string,
    bankRef: string,
  ) {
    setActionError("");
    const utangId = rawUtangByFaktur[invoiceId];
    if (!utangId) {
      setActionError("Transaksi utang belum tercatat untuk faktur ini.");
      return;
    }
    try {
      const res = await fetch("/api/backend/siklus-pengeluaran/pembayaran", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          utang_id: utangId,
          tanggal_pembayaran: new Date().toISOString().slice(0, 10),
          jumlah_bayar: paidAmount,
          metode_pembayaran: bankAccount || "Transfer Bank",
          referensi_bank: bankRef || `REF-${Date.now()}`,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setActionError(err.message ?? "Gagal memproses pembayaran.");
        return;
      }
      setExtraPaidThisSession((prev) => prev + paidAmount);
      await loadPengeluaranBundle();
    } catch {
      setActionError("Gagal terhubung ke server saat memproses pembayaran.");
    }
  }

  // Counts for Pembelian document selector badges
  const fpbbAttentionCount = requests.filter(
    (r) => r.status === "Menunggu verifikasi",
  ).length;
  const rfqAttentionCount = rfqs.filter(
    (r) => r.status === "Perlu evaluasi" || r.status === "Menunggu penawaran",
  ).length;
  const poAttentionCount = orders.filter(
    (o) => o.status === "Menunggu persetujuan" || o.status === "Perlu revisi",
  ).length;

  return (
    <section className={styles.page}>
      <header className={foundationStyles.banner}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%" }}>
          <h1>{activeTabMeta.bannerTitle}</h1>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => void refreshPengeluaranBundle()}
            disabled={loading}
            title="Muat ulang data siklus pengeluaran dari backend"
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
        aria-label="Submenu Siklus Pengeluaran"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const idx = PENGELUARAN_TABS.findIndex((t) => t.key === activeTab);
          const next =
            PENGELUARAN_TABS[
              (idx +
                (e.key === "ArrowRight" ? 1 : PENGELUARAN_TABS.length - 1)) %
                PENGELUARAN_TABS.length
            ];
          selectTab(next.key);
          document.getElementById(`pengeluaran-tab-${next.key}`)?.focus();
        }}
      >
        {PENGELUARAN_TABS.map((tab) => (
          <button
            key={tab.key}
            id={`pengeluaran-tab-${tab.key}`}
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
        aria-labelledby={`pengeluaran-tab-${activeTab}`}
        className={styles.page}
      >
        {/* ================= 1. RINGKASAN ================= */}
        {activeTab === "ringkasan" && (
          <>
            <div className={styles.filterBar}>
              <label htmlFor="pengeluaran-period" className="sr-only">
                Periode ringkasan pengeluaran
              </label>
              <div className={styles.selectControl}>
                <select
                  id="pengeluaran-period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as PeriodOption)}
                >
                  <option value="30d">30 hari terakhir</option>
                  <option value="7d">7 hari terakhir</option>
                  <option value="90d">90 hari terakhir</option>
                </select>
              </div>
            </div>

            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Nilai PO Diterbitkan</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(livePeriodDataset.poValue)}
                </strong>
                <span className={styles.kpiHint}>
                  Akumulasi nilai PO pada {livePeriodDataset.label}
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Pembayaran Vendor</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(livePeriodDataset.vendorPayment)}
                </strong>
                <span className={styles.kpiHint}>
                  Realisasi pencairan pembayaran ke pemasok
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Utang Terbuka</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahFull(livePeriodDataset.openPayables)}
                </strong>
                <span className={styles.kpiHint}>
                  {livePeriodDataset.periodEndLabel}
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Tren Nilai PO dan Pembayaran Vendor
                  </h2>
                </div>
                <PengeluaranTrendChart dataset={livePeriodDataset} />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Perlu Ditindaklanjuti</h2>
                </div>
                <ul className={styles.followUpList}>
                  {summaryBundle.followUps.length === 0 ? (
                    <li className={styles.followUpItem}>
                      <span className={styles.followUpSubtext}>
                        Tidak ada tindak lanjut tertunda di database.
                      </span>
                    </li>
                  ) : (
                    summaryBundle.followUps.map((item) => (
                      <li className={styles.followUpItem} key={item.id}>
                        <div className={styles.followUpContent}>
                          <span className={styles.followUpText}>
                            {item.label}
                          </span>
                          <span className={styles.followUpSubtext}>
                            {item.sublabel}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={styles.textLink}
                          onClick={() =>
                            handleOpenDocumentByRef(
                              item.targetTab,
                              item.reference,
                              item.targetDocType,
                            )
                          }
                        >
                          {item.actionLabel}
                        </button>
                      </li>
                    ))
                  )}
                </ul>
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
                      <th scope="col">Tahap &amp; Peran</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summaryBundle.taskQueue.length === 0 ? (
                      <tr>
                        <td colSpan={5} className={styles.emptyRow}>
                          Tidak ada antrean tugas terbuka dari database.
                        </td>
                      </tr>
                    ) : (
                      summaryBundle.taskQueue.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <span className={styles.cellPrimary}>{row.task}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.docLink}
                              onClick={() =>
                                handleOpenDocumentByRef(
                                  row.targetTab,
                                  row.reference,
                                  row.targetDocType,
                                )
                              }
                            >
                              {row.reference}
                            </button>
                          </td>
                          <td>
                          <span>{row.stageLabel}</span>
                          <span className={styles.cellSub}>
                            {row.ownerRole}
                          </span>
                        </td>
                        <td>
                          <TaskStatusPill status={row.status} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className={styles.textLink}
                            onClick={() =>
                              handleOpenDocumentByRef(
                                row.targetTab,
                                row.reference,
                                row.targetDocType,
                              )
                            }
                          >
                            {row.actionLabel}
                          </button>
                        </td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* ================= 2. PEMBELIAN ================= */}
        {activeTab === "pembelian" && (
          <>
            <div className={styles.docSelectorBar}>
              <div
                className={styles.docSelectorGroup}
                role="group"
                aria-label="Pilih jenis dokumen pembelian"
              >
                {PURCHASING_DOC_OPTIONS.map((opt) => {
                  const isActive = docType === opt.key;
                  const count =
                    opt.key === "fpbb"
                      ? requests.length
                      : opt.key === "rfq"
                        ? rfqs.length
                        : orders.length;
                  const needsAttention =
                    opt.key === "fpbb"
                      ? fpbbAttentionCount > 0
                      : opt.key === "rfq"
                        ? rfqAttentionCount > 0
                        : poAttentionCount > 0;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      className={`${styles.docSelectorBtn} ${
                        isActive ? styles.docSelectorBtnActive : ""
                      }`}
                      aria-pressed={isActive}
                      onClick={() => selectDocType(opt.key)}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`${styles.docCountBadge} ${
                          needsAttention ? styles.docCountBadgeAttention : ""
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`${styles.textLink} ${styles.underlinedLink}`}
                onClick={() => setSuppliersOpen(true)}
              >
                Kelola pemasok
              </button>
            </div>

            <div className={styles.toolbar}>
              <label className={styles.searchBox}>
                <Search aria-hidden />
                <span className="sr-only">
                  {docType === "fpbb"
                    ? "Cari nomor FPBB, bahan baku, atau referensi produksi"
                    : docType === "rfq"
                      ? "Cari nomor RFQ, FPBB, atau pemasok"
                      : "Cari nomor PO, pemasok, atau referensi"}
                </span>
                <input
                  type="search"
                  value={purchasingSearch}
                  onChange={(e) => setPurchasingSearch(e.target.value)}
                  placeholder={
                    docType === "fpbb"
                      ? "Cari nomor FPBB, bahan baku, atau ref. produksi"
                      : docType === "rfq"
                        ? "Cari nomor RFQ, FPBB, atau pemasok"
                        : "Cari nomor PO, pemasok, atau referensi"
                  }
                />
              </label>

              <div className={styles.selectControl}>
                <label htmlFor="purchasing-status-filter" className="sr-only">
                  Filter status dokumen pembelian
                </label>
                {docType === "fpbb" && (
                  <select
                    id="purchasing-status-filter"
                    value={requestStatusFilter}
                    onChange={(e) =>
                      setRequestStatusFilter(
                        e.target.value as "ALL" | RequestStatus,
                      )
                    }
                  >
                    <option value="ALL">Semua status FPBB</option>
                    <option value="Menunggu verifikasi">
                      Menunggu verifikasi
                    </option>
                    <option value="Terverifikasi">Terverifikasi</option>
                    <option value="Sudah dibuat RFQ">Sudah dibuat RFQ</option>
                    <option value="Stok mencukupi">Stok mencukupi</option>
                  </select>
                )}

                {docType === "rfq" && (
                  <select
                    id="purchasing-status-filter"
                    value={rfqStatusFilter}
                    onChange={(e) =>
                      setRfqStatusFilter(e.target.value as "ALL" | RfqStatus)
                    }
                  >
                    <option value="ALL">Semua status RFQ</option>
                    <option value="Menunggu penawaran">
                      Menunggu penawaran
                    </option>
                    <option value="Perlu evaluasi">Perlu evaluasi</option>
                    <option value="Pemasok terpilih">Pemasok terpilih</option>
                    <option value="PO diterbitkan">PO diterbitkan</option>
                  </select>
                )}

                {docType === "po" && (
                  <select
                    id="purchasing-status-filter"
                    value={poStatusFilter}
                    onChange={(e) =>
                      setPoStatusFilter(e.target.value as "ALL" | PoStatus)
                    }
                  >
                    <option value="ALL">Semua status PO</option>
                    <option value="Menunggu persetujuan">
                      Menunggu persetujuan
                    </option>
                    <option value="Perlu revisi">Perlu revisi</option>
                    <option value="Disetujui">Disetujui</option>
                    <option value="Dikirim ke pemasok">
                      Dikirim ke pemasok
                    </option>
                  </select>
                )}
              </div>

              {docType === "fpbb" && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => setCreateRequestOpen(true)}
                >
                  Buat Permintaan Pembelian
                </button>
              )}

              {docType === "rfq" && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => {
                    setCreateRfqInitialReqId(undefined);
                    setCreateRfqOpen(true);
                  }}
                >
                  Buat RFQ
                </button>
              )}

              {docType === "po" && (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={() => setCreatePoOpen(true)}
                >
                  Buat Purchase Order
                </button>
              )}
            </div>

            <PurchasingStatusSummary
              docType={docType}
              requests={requests}
              rfqs={rfqs}
              orders={orders}
            />

            {/* Table 2A-0: Antrean ACC Bahan Produksi (FPBB) oleh Warehouse */}
            {docType === "fpbb" && (
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Antrean ACC Bahan Order Produksi (FPBB) — Warehouse (
                    {pendingProdOrders.length})
                  </h2>
                </div>
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Antrean ACC Bahan Order Produksi"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">No. Order Produksi</th>
                        <th scope="col">Produk &amp; Target</th>
                        <th scope="col">Ref. FPBB</th>
                        <th scope="col">Catatan PPIC</th>
                        <th scope="col">Aksi Warehouse</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingProdOrders.length === 0 ? (
                        <tr>
                          <td colSpan={5} className={styles.emptyRow}>
                            Tidak ada order produksi berstatus Menunggu bahan
                            (FPBB) saat ini.
                          </td>
                        </tr>
                      ) : (
                        pendingProdOrders.map((ord) => (
                          <tr key={ord.id_order}>
                            <td>
                              <strong>{ord.id_order}</strong>
                            </td>
                            <td>
                              {ord.rencana_produksi?.bom?.products
                                ?.product_name ?? "Produk Produksi"}
                              {ord.target_quantity != null
                                ? ` · ${ord.target_quantity.toLocaleString("id-ID")} karton`
                                : ""}
                            </td>
                            <td>{ord.fpbb_reference ?? "—"}</td>
                            <td>{ord.planning_note ?? "—"}</td>
                            <td>
                              {canVerifyFpbb ? (
                                <button
                                  type="button"
                                  className={styles.primaryButton}
                                  disabled={confirmingOrderId === ord.id_order}
                                  onClick={() =>
                                    void handleAccOrderBahan(ord.id_order)
                                  }
                                >
                                  {confirmingOrderId === ord.id_order
                                    ? "Memproses..."
                                    : "ACC Bahan Tersedia"}
                                </button>
                              ) : (
                                <span className={styles.mutedDash}>
                                  Khusus Warehouse (requests:verify)
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Table 2A: Permintaan Pembelian (FPBB) */}
            {docType === "fpbb" && (
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Daftar Permintaan Pembelian Bahan Baku (FPBB)
                  </h2>
                </div>
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Daftar Permintaan Pembelian"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">No. FPBB</th>
                        <th scope="col">Bahan Baku &amp; Kuantitas</th>
                        <th scope="col">Ref. Produksi</th>
                        <th scope="col">Tgl Dibutuhkan</th>
                        <th scope="col">Prioritas</th>
                        <th scope="col">Status</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRequests.length === 0 ? (
                        <tr>
                          <td colSpan={7} className={styles.emptyRow}>
                            Tidak ada Permintaan Pembelian (FPBB) yang cocok
                            dengan filter.
                          </td>
                        </tr>
                      ) : (
                        filteredRequests.map((req) => {
                          const actionLabel = actionLabelForRequest(req.status);
                          return (
                            <tr key={req.id}>
                              <td>
                                <button
                                  type="button"
                                  className={styles.docLink}
                                  onClick={() => setSelectedRequestId(req.id)}
                                >
                                  {req.number}
                                </button>
                              </td>
                              <td>
                                <span className={styles.cellPrimary}>
                                  {req.materialName}
                                </span>
                                <span className={styles.cellSub}>
                                  Diminta: {formatQty(req.quantity, req.unit)} ·
                                  Stok gudang:{" "}
                                  {formatQty(req.availableStock, req.unit)}
                                </span>
                              </td>
                              <td className={styles.tabular}>
                                {req.productionRef}
                              </td>
                              <td>{req.requiredDateLabel}</td>
                              <td>
                                <RequestPriorityPill priority={req.priority} />
                              </td>
                              <td>
                                <RequestStatusPill status={req.status} />
                              </td>
                              <td>
                                {actionLabel ? (
                                  <button
                                    type="button"
                                    className={styles.textLink}
                                    onClick={() => {
                                      if (req.status === "Terverifikasi") {
                                        setCreateRfqInitialReqId(req.id);
                                        setCreateRfqOpen(true);
                                      } else {
                                        setSelectedRequestId(req.id);
                                      }
                                    }}
                                  >
                                    {actionLabel}
                                  </button>
                                ) : (
                                  <span
                                    className={styles.dashCell}
                                    aria-label="Tidak ada aksi lanjutan"
                                  >
                                    —
                                  </span>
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
            )}

            {/* Table 2B: RFQ & Penawaran */}
            {docType === "rfq" && (
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Daftar RFQ &amp; Evaluasi Penawaran Vendor
                  </h2>
                </div>
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Daftar RFQ dan Penawaran"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">No. RFQ</th>
                        <th scope="col">Ref. FPBB</th>
                        <th scope="col">Bahan Baku &amp; Kuantitas</th>
                        <th scope="col">Batas Penawaran</th>
                        <th scope="col">Penawaran Masuk</th>
                        <th scope="col">Status</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRfqs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className={styles.emptyRow}>
                            Tidak ada dokumen RFQ yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        filteredRfqs.map((rfq) => {
                          const actionLabel = actionLabelForRfq(rfq.status);
                          const bestOffer = [...rfq.offers].sort(
                            (a, b) => a.unitPrice - b.unitPrice,
                          )[0];
                          return (
                            <tr key={rfq.id}>
                              <td>
                                <button
                                  type="button"
                                  className={styles.docLink}
                                  onClick={() => setSelectedRfqId(rfq.id)}
                                >
                                  {rfq.number}
                                </button>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.docLink}
                                  onClick={() => {
                                    const linkedReq = requests.find(
                                      (r) => r.number === rfq.requestNumber,
                                    );
                                    if (linkedReq) {
                                      setSelectedRequestId(linkedReq.id);
                                    } else {
                                      setSelectedRfqId(rfq.id);
                                    }
                                  }}
                                >
                                  {rfq.requestNumber}
                                </button>
                              </td>
                              <td>
                                <span className={styles.cellPrimary}>
                                  {rfq.materialName}
                                </span>
                                <span className={styles.cellSub}>
                                  Volume: {formatQty(rfq.quantity, rfq.unit)}
                                </span>
                              </td>
                              <td>{rfq.dueDateLabel}</td>
                              <td>
                                <span className={styles.cellPrimary}>
                                  {rfq.offers.length} penawaran pemasok
                                </span>
                                {bestOffer && (
                                  <span className={styles.cellSub}>
                                    Terendah:{" "}
                                    {formatRupiahFull(bestOffer.unitPrice)}/
                                    {rfq.unit} ({bestOffer.leadTimeDays} hari)
                                  </span>
                                )}
                              </td>
                              <td>
                                <RfqStatusPill status={rfq.status} />
                              </td>
                              <td>
                                {actionLabel ? (
                                  <button
                                    type="button"
                                    className={styles.textLink}
                                    onClick={() => setSelectedRfqId(rfq.id)}
                                  >
                                    {actionLabel}
                                  </button>
                                ) : (
                                  <span
                                    className={styles.dashCell}
                                    aria-label="Tidak ada aksi lanjutan"
                                  >
                                    —
                                  </span>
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
            )}

            {/* Table 2C: Purchase Order */}
            {docType === "po" && (
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Daftar Purchase Order (PO)
                  </h2>
                </div>
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Daftar Purchase Order"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">No. PO</th>
                        <th scope="col">Pemasok</th>
                        <th scope="col">Referensi</th>
                        <th scope="col">Tanggal</th>
                        <th scope="col">Nilai PO</th>
                        <th scope="col">Tahap Persetujuan</th>
                        <th scope="col">Status</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={8} className={styles.emptyRow}>
                            Tidak ada Purchase Order yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((po) => {
                          const actionLabel = actionLabelForPo(po.status);
                          return (
                            <tr key={po.id}>
                              <td>
                                <button
                                  type="button"
                                  className={styles.docLink}
                                  onClick={() => setSelectedPoId(po.id)}
                                >
                                  {po.number}
                                </button>
                              </td>
                              <td>
                                <span className={styles.cellPrimary}>
                                  {po.supplierName}
                                </span>
                                <span className={styles.cellSub}>
                                  {po.lines[0]?.materialName}
                                </span>
                              </td>
                              <td className={styles.tabular}>
                                {po.requestNumber}
                                <span className={styles.cellSub}>
                                  {po.rfqNumber}
                                </span>
                              </td>
                              <td>{po.dateLabel}</td>
                              <td className={styles.tabular}>
                                <strong>
                                  {formatRupiahFull(po.totalAmount)}
                                </strong>
                              </td>
                              <td>{po.approvalStageLabel}</td>
                              <td>
                                <PoStatusPill status={po.status} />
                              </td>
                              <td>
                                {actionLabel ? (
                                  <button
                                    type="button"
                                    className={styles.textLink}
                                    onClick={() => setSelectedPoId(po.id)}
                                  >
                                    {actionLabel}
                                  </button>
                                ) : (
                                  <span
                                    className={styles.dashCell}
                                    aria-label="Tidak ada aksi lanjutan"
                                  >
                                    —
                                  </span>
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
            )}
          </>
        )}

        {/* ================= 3. PENERIMAAN ================= */}
        {activeTab === "penerimaan" && (
          <>
            <div className={styles.toolbar}>
              <label className={styles.searchBox}>
                <Search aria-hidden />
                <span className="sr-only">
                  Cari nomor penerimaan, PO, atau pemasok
                </span>
                <input
                  type="search"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Cari nomor GRN, PO, atau pemasok"
                />
              </label>

              <div className={styles.selectControl}>
                <label htmlFor="qc-status-filter" className="sr-only">
                  Filter status QC penerimaan
                </label>
                <select
                  id="qc-status-filter"
                  value={qcStatusFilter}
                  onChange={(e) =>
                    setQcStatusFilter(e.target.value as "ALL" | QcStatus)
                  }
                >
                  <option value="ALL">Semua status QC</option>
                  <option value="Menunggu Inspeksi">Menunggu Inspeksi</option>
                  <option value="Lolos QC">Lolos QC</option>
                  <option value="Ditahan">Ditahan</option>
                </select>
              </div>

              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => setRecordReceiptOpen(true)}
              >
                Catat Penerimaan
              </button>
            </div>

            <QcOutcomeBreakdown
              receipts={receipts}
              onSelectReceipt={(id) => setSelectedReceiptId(id)}
            />

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  Daftar Penerimaan Barang (GRN &amp; Inspeksi QC)
                </h2>
              </div>
              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Daftar Penerimaan Barang"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">No. Penerimaan</th>
                      <th scope="col">No. PO</th>
                      <th scope="col">Pemasok &amp; Bahan Baku</th>
                      <th scope="col">Tanggal</th>
                      <th scope="col">Status QC</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReceipts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className={styles.emptyRow}>
                          Tidak ada dokumen penerimaan barang yang cocok dengan
                          filter.
                        </td>
                      </tr>
                    ) : (
                      filteredReceipts.map((rcpt) => {
                        const actionLabel = actionLabelForReceipt(
                          rcpt.qcStatus,
                        );
                        const totalOrdered = rcpt.lines.reduce(
                          (s, l) => s + l.orderedQty,
                          0,
                        );
                        const totalReceived = rcpt.lines.reduce(
                          (s, l) => s + l.receivedQty,
                          0,
                        );
                        const totalAccepted = rcpt.lines.reduce(
                          (s, l) => s + l.acceptedQty,
                          0,
                        );
                        const totalHeld = rcpt.lines.reduce(
                          (s, l) => s + l.heldQty,
                          0,
                        );
                        const unit = rcpt.lines[0]?.unit ?? "kg";

                        return (
                          <tr key={rcpt.id}>
                            <td>
                              <button
                                type="button"
                                className={styles.docLink}
                                onClick={() => setSelectedReceiptId(rcpt.id)}
                              >
                                {rcpt.number}
                              </button>
                            </td>
                            <td>
                              <button
                                type="button"
                                className={styles.docLink}
                                onClick={() => {
                                  const linkedPo = orders.find(
                                    (o) => o.number === rcpt.poNumber,
                                  );
                                  if (linkedPo) {
                                    setSelectedPoId(linkedPo.id);
                                  } else {
                                    setSelectedReceiptId(rcpt.id);
                                  }
                                }}
                              >
                                {rcpt.poNumber}
                              </button>
                            </td>
                            <td>
                              <span className={styles.cellPrimary}>
                                {rcpt.supplierName}
                              </span>
                              <span className={styles.cellSub}>
                                {rcpt.lines[0]?.materialName} · Dipesan{" "}
                                {formatQty(totalOrdered, unit)}, Diterima{" "}
                                {formatQty(totalReceived, unit)}
                                {rcpt.qcStatus !== "Menunggu Inspeksi" &&
                                  ` (Lolos ${formatQty(totalAccepted, unit)}${
                                    totalHeld > 0
                                      ? `, Ditahan ${formatQty(totalHeld, unit)}`
                                      : ""
                                  })`}
                              </span>
                            </td>
                            <td>{rcpt.dateLabel}</td>
                            <td>
                              <QcStatusPill status={rcpt.qcStatus} />
                            </td>
                            <td>
                              {actionLabel ? (
                                <button
                                  type="button"
                                  className={styles.textLink}
                                  onClick={() => setSelectedReceiptId(rcpt.id)}
                                >
                                  {actionLabel}
                                </button>
                              ) : (
                                <span
                                  className={styles.dashCell}
                                  aria-label="Tidak ada aksi lanjutan"
                                >
                                  —
                                </span>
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

        {/* ================= 4. UTANG & PEMBAYARAN ================= */}
        {activeTab === "utang" && (
          <>
            <div className={styles.filterBar}>
              <label htmlFor="payables-date" className={styles.filterLabel}>
                Per tanggal
              </label>
              <div className={styles.selectControl}>
                <select
                  id="payables-date"
                  value={payablesDate}
                  onChange={(e) =>
                    setPayablesDate(e.target.value as PayablesDateOption)
                  }
                >
                  <option value="2026-11-16">16 Nov 2026</option>
                  <option value="2026-11-30">30 Nov 2026 (Proyeksi)</option>
                  <option value="2026-10-31">31 Okt 2026</option>
                </select>
              </div>
            </div>

            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Total Utang Terbuka</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahCompact(payablesSnapshot.totalOpenPayables)}
                </strong>
                <span className={styles.kpiHint}>
                  Saldo utang usaha per {payablesSnapshot.label}
                </span>
              </article>

              <article className={`${styles.kpiCard} ${styles.kpiCardDanger}`}>
                <span className={styles.kpiLabel}>Lewat Jatuh Tempo</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahCompact(payablesSnapshot.overduePayables)}
                </strong>
                <span className={styles.kpiHint}>
                  Tagihan pemasok melewati tanggal jatuh tempo
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Pembayaran Bulan Ini</span>
                <strong className={styles.kpiValue}>
                  {formatRupiahCompact(payablesSnapshot.paymentsThisMonth)}
                </strong>
                <span className={styles.kpiHint}>
                  Total pembayaran vendor tervalidasi Treasury
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Umur Utang</h2>
                </div>
                <PayablesAgingBars buckets={payablesSnapshot.aging} />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Tagihan Prioritas</h2>
                </div>
                {payablesSnapshot.priorities.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: "#52658a" }}>
                    Tidak ada tagihan jatuh tempo dekat atau lewat jatuh tempo.
                  </p>
                ) : (
                  <ul className={styles.followUpList}>
                    {payablesSnapshot.priorities.map((item) => (
                      <li className={styles.priorityItem} key={item.id}>
                        <div className={styles.priorityMain}>
                          <span className={styles.prioritySupplier}>
                            {item.supplierName}
                          </span>
                          <button
                            type="button"
                            className={styles.docLink}
                            onClick={() => setSelectedInvoiceId(item.invoiceId)}
                          >
                            {item.invoiceNumber}
                          </button>
                          <span
                            className={`${styles.pill} ${
                              item.tone === "danger"
                                ? styles.pillDanger
                                : styles.pillWarning
                            }`}
                          >
                            {item.dueStatusLabel}
                          </span>
                        </div>
                        <div className={styles.priorityRight}>
                          <span className={styles.priorityAmount}>
                            {formatRupiahCompact(item.amount)}
                          </span>
                          <button
                            type="button"
                            className={styles.textLink}
                            onClick={() => setSelectedInvoiceId(item.invoiceId)}
                          >
                            Lihat invoice
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Daftar Invoice Vendor</h2>
                <div className={styles.headerControls}>
                  <label className={styles.searchBox}>
                    <Search aria-hidden />
                    <span className="sr-only">
                      Cari nomor invoice, PO, atau pemasok
                    </span>
                    <input
                      type="search"
                      value={invoiceSearch}
                      onChange={(e) => setInvoiceSearch(e.target.value)}
                      placeholder="Cari nomor invoice, PO, atau pemasok"
                    />
                  </label>
                  <div className={styles.selectControl}>
                    <label
                      htmlFor="vendor-invoice-status-filter"
                      className="sr-only"
                    >
                      Filter status invoice vendor
                    </label>
                    <select
                      id="vendor-invoice-status-filter"
                      value={invoiceStatusFilter}
                      onChange={(e) =>
                        setInvoiceStatusFilter(
                          e.target.value as "ALL" | VendorInvoiceStatus,
                        )
                      }
                    >
                      <option value="ALL">Semua status</option>
                      <option value="Perlu pencocokan">
                        Perlu pencocokan
                      </option>
                      <option value="Selisih ditahan">Selisih ditahan</option>
                      <option value="Siap dicatat utang">
                        Siap dicatat utang
                      </option>
                      <option value="Siap dibayar">Siap dibayar</option>
                      <option value="Lewat jatuh tempo">
                        Lewat jatuh tempo
                      </option>
                      <option value="Lunas">Lunas</option>
                    </select>
                  </div>
                </div>
              </div>

              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Daftar Invoice Vendor"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">No. Invoice</th>
                      <th scope="col">Pemasok</th>
                      <th scope="col">Jatuh Tempo</th>
                      <th scope="col">Saldo Terutang</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={6} className={styles.emptyRow}>
                          Tidak ada invoice vendor yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredInvoices.map((inv) => {
                        const actionLabel = actionLabelForVendorInvoice(
                          inv.status,
                        );
                        return (
                          <tr key={inv.id}>
                            <td>
                              <button
                                type="button"
                                className={styles.docLink}
                                onClick={() => setSelectedInvoiceId(inv.id)}
                              >
                                {inv.number}
                              </button>
                            </td>
                            <td>
                              <span className={styles.cellPrimary}>
                                {inv.supplierName}
                              </span>
                              <span className={styles.cellSub}>
                                {inv.poNumber} · {inv.grnNumber}
                              </span>
                            </td>
                            <td>{inv.dueDateLabel}</td>
                            <td className={styles.tabular}>
                              <strong>
                                {formatRupiahFull(inv.remainingAmount)}
                              </strong>
                              {inv.heldAmount > 0 && (
                                <span
                                  className={styles.cellSub}
                                  style={{ color: "#b42336" }}
                                >
                                  Ditahan: {formatRupiahCompact(inv.heldAmount)}
                                </span>
                              )}
                            </td>
                            <td>
                              <VendorInvoiceStatusPill status={inv.status} />
                            </td>
                            <td>
                              {actionLabel ? (
                                <button
                                  type="button"
                                  className={styles.textLink}
                                  onClick={() => setSelectedInvoiceId(inv.id)}
                                >
                                  {actionLabel}
                                </button>
                              ) : (
                                <span
                                  className={styles.dashCell}
                                  aria-label="Tidak ada aksi lanjutan"
                                >
                                  —
                                </span>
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

        <CycleTaxJournalPanel cycle="pengeluaran" />
      </div>

      {/* ================= DRAWERS ================= */}
      <SuppliersDrawer
        open={suppliersOpen}
        onOpenChange={setSuppliersOpen}
        suppliers={suppliers}
      />

      <CreateRequestDrawer
        open={createRequestOpen}
        onOpenChange={setCreateRequestOpen}
        user={user}
        onCreateRequest={handleCreateRequest}
      />

      <RequestDetailDrawer
        request={selectedRequest}
        onOpenChange={(open) => {
          if (!open) setSelectedRequestId(null);
        }}
        user={user}
        onVerifyRequest={handleVerifyRequest}
        onStartCreateRfq={(req) => {
          setCreateRfqInitialReqId(req.id);
          setCreateRfqOpen(true);
        }}
      />

      <CreateRfqDrawer
        open={createRfqOpen}
        onOpenChange={setCreateRfqOpen}
        user={user}
        verifiedRequests={requests.filter((r) => r.status === "Terverifikasi")}
        suppliers={suppliers}
        initialRequestId={createRfqInitialReqId}
        onCreateRfq={handleCreateRfq}
      />

      <RfqDetailDrawer
        rfq={selectedRfq}
        onOpenChange={(open) => {
          if (!open) setSelectedRfqId(null);
        }}
        user={user}
        suppliers={suppliers}
        onRecordOffer={handleRecordOffer}
        onSelectWinningOffer={handleSelectWinningOffer}
        onCreatePoFromRfq={handleCreatePoFromRfq}
      />

      <CreatePoDrawer
        open={createPoOpen}
        onOpenChange={setCreatePoOpen}
        user={user}
        rfqsReadyForPo={rfqs.filter((r) => r.status === "Pemasok terpilih")}
        suppliers={suppliers}
        onCreatePo={handleCreatePo}
      />

      <PoDetailDrawer
        po={selectedPo}
        onOpenChange={(open) => {
          if (!open) setSelectedPoId(null);
        }}
        user={user}
        onApprovePo={handleApprovePo}
        onRequestRevisionPo={handleRequestRevisionPo}
        onResubmitRevisedPo={handleResubmitRevisedPo}
        onSendPoToVendor={handleSendPoToVendor}
      />

      <RecordReceiptDrawer
        open={recordReceiptOpen}
        onOpenChange={setRecordReceiptOpen}
        user={user}
        eligibleOrders={orders.filter(
          (o) => o.status === "Dikirim ke pemasok" || o.status === "Disetujui",
        )}
        onRecordReceipt={handleRecordReceipt}
      />

      <ReceiptDetailDrawer
        receipt={selectedReceipt}
        onOpenChange={(open) => {
          if (!open) setSelectedReceiptId(null);
        }}
        user={user}
        onCompleteInspection={handleCompleteInspection}
      />

      <InvoiceDetailDrawer
        invoice={selectedInvoice}
        onOpenChange={(open) => {
          if (!open) setSelectedInvoiceId(null);
        }}
        user={user}
        onMatchInvoice={handleMatchInvoice}
        onResolveDiscrepancy={handleResolveDiscrepancy}
        onRecordPayable={handleRecordPayable}
        onProcessPayment={handleProcessPayment}
      />
    </section>
  );
}
