"use client";

import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import foundationStyles from "@/components/foundation.module.css";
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
  type PengeluaranPeriodDataset,
  type PoStatus,
  type PurchaseOrderRecord,
  type PurchaseRequestRecord,
  type SupplierRecord,
  type PurchasingDocType,
  type QcStatus,
  type RequestPriority,
  type RequestStatus,
  type RfqRecord,
  type RfqStatus,
  type AgingBucketKey,
  type VendorInvoiceRecord,
  type VendorInvoiceStatus,
} from "./data";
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
import {
  apiDate,
  apiId,
  apiRows,
  dateLabel,
  pengeluaranApi,
  recordArray,
  recordNumber,
  recordObject,
  recordText,
} from "./pengeluaran-api";
import styles from "./pengeluaran.module.css";

function reportMutationError(error: unknown) {
  const message = error instanceof Error ? error.message : "Transaksi gagal diproses.";
  if (typeof window !== "undefined") window.alert(message);
}

function reloadAuthoritativeData() {
  if (typeof window !== "undefined") window.location.reload();
}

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

  // Domain state
  const [requests, setRequests] = useState<PurchaseRequestRecord[]>([]);
  const [rfqs, setRfqs] = useState<RfqRecord[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderRecord[]>([]);
  const [receipts, setReceipts] = useState<GoodsReceiptRecord[]>([]);
  const [invoices, setInvoices] = useState<VendorInvoiceRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [materials, setMaterials] = useState<Array<{ id: string; name: string; unit: "L" | "kg" | "pcs"; availableStock: number; minimumStock: number }>>([]);
  const [paymentRecords, setPaymentRecords] = useState<Array<{ tanggal_pembayaran?: unknown; jumlah_pembayaran?: unknown }>>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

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

  useEffect(() => {
    let active = true;
    async function loadFromBackend() {
      setDataLoading(true);
      setDataError(null);
      try {
        const [fpbbResult, rfqResult, poResult, receiptResult, invoiceResult, supplierResult, payableResult, materialResult, paymentResult] = await Promise.all([
          pengeluaranApi.fpbb(), pengeluaranApi.rfq(), pengeluaranApi.po(),
          pengeluaranApi.receipts(), pengeluaranApi.invoices(),
          pengeluaranApi.pemasok(), pengeluaranApi.payables(), pengeluaranApi.bahan(), pengeluaranApi.payments(),
        ]);
        const [fpbbDetails, rfqDetails, poDetails, receiptDetails, invoiceDetails] = await Promise.all([
          Promise.all(apiRows(fpbbResult).map((r) => pengeluaranApi.fpbbById(recordNumber(r, "permintaan_id")))),
          Promise.all(apiRows(rfqResult).map((r) => pengeluaranApi.rfqById(recordNumber(r, "rfq_id")))),
          Promise.all(apiRows(poResult).map((r) => pengeluaranApi.poById(recordNumber(r, "po_id")))),
          Promise.all(apiRows(receiptResult).map((r) => pengeluaranApi.receiptById(recordNumber(r, "penerimaan_id")))),
          Promise.all(apiRows(invoiceResult).map((r) => pengeluaranApi.invoiceById(recordNumber(r, "faktur_id")))),
        ]);
        if (!active) return;

        const mappedMaterials = apiRows(materialResult).map((raw) => ({
          id: String(recordNumber(raw, "bahan_id")),
          name: recordText(raw, "nama_bahan"),
          unit: (recordText(raw, "satuan") || "pcs") as "L" | "kg" | "pcs",
          availableStock: recordNumber(raw, "stok_saat_ini"),
          minimumStock: recordNumber(raw, "stok_minimum"),
        }));
        const mappedSuppliers: SupplierRecord[] = apiRows(supplierResult).map((raw) => ({
          id: String(recordNumber(raw, "pemasok_id")),
          code: recordText(raw, "kode_pemasok"),
          name: recordText(raw, "nama_pemasok"),
          city: recordText(raw, "alamat") || "-",
          npwp: recordText(raw, "nomor_pajak") || "-",
          qualificationStatus: (() => {
            const qualification = recordText(raw, "status_kualifikasi").trim().toLowerCase();
            const supplierStatus = recordText(raw, "status").trim().toLowerCase();
            const disqualified = ["tidak memenuhi", "tidak layak", "tidak lulus", "ditolak", "gagal", "disqualified", "unqualified"];
            const inactive = ["nonaktif", "tidak aktif", "inactive", "non-active"];
            return qualification && !disqualified.some((term) => qualification.includes(term)) && !inactive.includes(supplierStatus)
              ? "Terkualifikasi" : "Perlu pembaruan dokumen";
          })(),
          legalValidUntil: dateLabel(recordText(raw, "legalitas_berlaku_sampai")),
          riskLevel: "Rendah",
          rating: recordNumber(raw, "skor_kualitas"),
          onTimeRatePercent: recordNumber(raw, "skor_pengiriman"),
          paymentTermsDays: Number.parseInt(recordText(raw, "termin_pembayaran"), 10) || 30,
        }));

        const mappedRequests: PurchaseRequestRecord[] = fpbbDetails.map((raw) => {
          const detail = recordArray(raw, "details")[0] ?? {};
          const material = recordObject(detail, "bahan");
          const statusRaw = recordText(raw, "status");
          const status: RequestStatus = /tidak memenuhi/i.test(statusRaw)
            ? "Tidak memenuhi syarat"
            : /stok.*cukup|lengkap/i.test(statusRaw)
              ? "Stok mencukupi"
              : /rfq/i.test(statusRaw) ? "Sudah dibuat RFQ"
              : /verifik|menunggu/i.test(statusRaw) ? "Menunggu verifikasi" : "Terverifikasi";
          const qty = recordNumber(detail, "jumlah");
          return {
            id: String(recordNumber(raw, "permintaan_id")),
            number: recordText(raw, "no_permintaan") || `FPBB-${recordNumber(raw, "permintaan_id")}`,
            materialId: String(recordNumber(detail, "bahan_id")),
            materialName: recordText(material, "nama_bahan") || "Bahan tidak diketahui",
            quantity: qty,
            unit: (recordText(detail, "satuan") || recordText(material, "satuan") || "pcs") as "L" | "kg" | "pcs",
            warehouseName: "Gudang",
            availableStock: detail.stok_tersedia === null || detail.stok_tersedia === undefined ? recordNumber(material, "stok_saat_ini") : recordNumber(detail, "stok_tersedia"),
            minimumStock: recordNumber(material, "stok_minimum"),
            productionRef: recordText(raw, "no_perintah_produksi") || "-",
            requiredDateLabel: dateLabel(recordText(raw, "tanggal_dibutuhkan")),
            createdDateLabel: dateLabel(recordText(raw, "tanggal_permintaan")),
            priority: (/darurat|mendesak/i.test(recordText(raw, "prioritas")) ? "Mendesak" : /tinggi/i.test(recordText(raw, "prioritas")) ? "Tinggi" : "Normal"),
            status,
            purpose: recordText(raw, "alasan") || "-",
            verificationNote: recordText(raw, "catatan_perubahan") || "-",
          };
        });

        const mappedRfqs: RfqRecord[] = rfqDetails.map((raw) => {
          const supplier = recordObject(raw, "pemasok");
          const request = recordObject(raw, "permintaan_bahan");
          const linkedRequest = mappedRequests.find((r) => r.id === String(recordNumber(raw, "permintaan_id")));
          const sourceRequest = fpbbDetails.find((r) => recordNumber(r, "permintaan_id") === recordNumber(raw, "permintaan_id"));
          const purchaseQty = recordArray(sourceRequest ?? {}, "details").reduce((sum, item) => sum + recordNumber(item, "jumlah_dibeli"), 0);
          const price = recordNumber(raw, "nilai_penawaran");
          const selected = recordText(raw, "status") === "Dipilih" || recordText(raw, "status_pemilihan") === "Terpilih";
          const offer = {
            id: String(recordNumber(raw, "rfq_id")),
            quotationNumber: recordText(raw, "no_rfq") || `RFQ-${recordNumber(raw, "rfq_id")}`,
            supplierId: String(recordNumber(raw, "pemasok_id")),
            supplierName: recordText(supplier, "nama_pemasok") || "Pemasok",
            unitPrice: purchaseQty > 0 ? price / purchaseQty : price,
            totalPrice: price,
            leadTimeDays: 0,
            validUntilLabel: dateLabel(recordText(raw, "berlaku_sampai")),
            paymentTerms: `Net ${mappedSuppliers.find((item) => item.id === String(recordNumber(raw, "pemasok_id")))?.paymentTermsDays ?? 30} Hari`,
            qualityScore: recordNumber(supplier, "skor_kualitas"),
            deliveryScore: recordNumber(supplier, "skor_pengiriman"),
            priceScore: recordNumber(raw, "skor_evaluasi"),
            overallScore: recordNumber(raw, "skor_evaluasi"),
            qualificationStatus: "Terkualifikasi" as const,
            riskLevel: "Rendah" as const,
            evaluationNotes: recordText(raw, "dasar_pemilihan") || "",
            isSelected: selected,
          };
          const rawStatus = recordText(raw, "status");
          const status: RfqStatus = /po/i.test(rawStatus) ? "PO diterbitkan"
            : selected ? "Pemasok terpilih"
            : rawStatus === "Tidak Dipilih" ? "Tidak dipilih"
            : price > 0 ? "Perlu evaluasi" : "Menunggu penawaran";
          return {
            id: String(recordNumber(raw, "rfq_id")),
            supplierId: String(recordNumber(raw, "pemasok_id")),
            supplierName: recordText(supplier, "nama_pemasok") || "Pemasok",
            number: recordText(raw, "no_rfq") || `RFQ-${recordNumber(raw, "rfq_id")}`,
            requestId: String(recordNumber(raw, "permintaan_id")),
            requestNumber: recordText(request, "no_permintaan") || linkedRequest?.number || "-",
            materialId: linkedRequest?.materialId || "",
            materialName: linkedRequest?.materialName || "Bahan",
            quantity: purchaseQty || linkedRequest?.quantity || 0,
            unit: linkedRequest?.unit || "pcs",
            dueDateLabel: dateLabel(recordText(raw, "berlaku_sampai")),
            createdDateLabel: dateLabel(recordText(raw, "tanggal_rfq")),
            status,
            selectedOfferId: selected ? offer.id : undefined,
            awardReason: recordText(raw, "dasar_pemilihan"),
            offers: price > 0 ? [offer] : [],
          };
        });

        const mappedOrders: PurchaseOrderRecord[] = poDetails.map((raw) => {
          const lines = recordArray(raw, "details").map((line) => {
            const material = recordObject(line, "bahan");
            return {
              id: String(recordNumber(line, "detail_po_id")),
              materialName: recordText(material, "nama_bahan") || mappedMaterials.find((item) => item.id === String(recordNumber(line, "bahan_id")))?.name || `Bahan #${recordNumber(line, "bahan_id")}`,
              quantity: recordNumber(line, "jumlah"),
              unit: (recordText(material, "satuan") || "pcs") as "L" | "kg" | "pcs",
              unitPrice: recordNumber(line, "harga_satuan"),
              totalPrice: recordNumber(line, "total_baris"),
            };
          });
          const rawStatus = recordText(raw, "status_persetujuan");
          const status: PoStatus = recordText(raw, "tanggal_dikirim") ? "Dikirim ke pemasok" : /disetujui/i.test(rawStatus) ? "Disetujui" : /revisi|ditolak/i.test(rawStatus) ? "Perlu revisi" : "Menunggu persetujuan";
          return {
            id: String(recordNumber(raw, "po_id")),
            number: recordText(raw, "no_po") || `PO-${recordNumber(raw, "po_id")}`,
            supplierId: String(recordNumber(raw, "pemasok_id")),
            supplierName: mappedSuppliers.find((supplier) => supplier.id === String(recordNumber(raw, "pemasok_id")))?.name || "Pemasok",
            requestNumber: `FPBB-${recordNumber(raw, "permintaan_id")}`,
            rfqNumber: `RFQ-${recordNumber(raw, "rfq_id")}`,
            dateLabel: dateLabel(recordText(raw, "tanggal_po")),
            warehouseName: recordText(raw, "alamat_pengiriman") || "Gudang",
            paymentTerms: recordText(raw, "termin_pembayaran") || "-",
            deliveryTerms: recordText(raw, "tanggal_pengiriman") || "-",
            totalAmount: recordNumber(raw, "jumlah_total"),
            approvalStageLabel: status === "Disetujui" ? "Disetujui" : "Menunggu persetujuan",
            status,
            revision: 1,
            createdByUserId: String(recordNumber(raw, "dibuat_oleh")),
            createdByName: "Pengguna sistem",
            lines,
            approvalSteps: recordArray(raw, "approval_logs").map((log, index) => ({
              id: String(recordNumber(log, "persetujuan_id")), sequence: index + 1,
              roleTitle: recordText(log, "tingkat_persetujuan") || "Approver",
              actorName: `User #${recordNumber(log, "penyetuju_id")}`,
              status: recordText(log, "keputusan") === "Disetujui" ? "Disetujui" : "Menunggu",
              timestampLabel: dateLabel(recordText(log, "tanggal_keputusan")),
              note: recordText(log, "alasan"),
            })),
            notes: recordText(raw, "alasan_darurat") || "",
          };
        });

        const mappedReceipts: GoodsReceiptRecord[] = receiptDetails.map((raw) => {
          const linkedPo = mappedOrders.find((po) => po.id === String(recordNumber(raw, "po_id")));
          const lines = recordArray(raw, "details").map((line) => {
            const material = recordObject(line, "bahan");
            return {
              id: String(recordNumber(line, "detail_penerimaan_id")),
              materialName: recordText(material, "nama_bahan") || mappedMaterials.find((item) => item.id === String(recordNumber(line, "bahan_id")))?.name || `Bahan #${recordNumber(line, "bahan_id")}`,
              unit: (recordText(material, "satuan") || "pcs") as "L" | "kg" | "pcs",
              orderedQty: recordNumber(line, "jumlah_dipesan"),
              receivedQty: recordNumber(line, "jumlah_diterima"),
              acceptedQty: recordNumber(line, "jumlah_lolos"),
              heldQty: recordNumber(line, "jumlah_ditolak"),
              unitPrice: 0, batchNumber: "-", storageLocation: "Gudang",
            };
          });
          const rawStatus = recordText(raw, "status_qc");
          const qcStatus: QcStatus = /lolos|selesai|diterima/i.test(rawStatus) ? "Lolos QC" : /tahan|tolak/i.test(rawStatus) ? "Ditahan" : "Menunggu Inspeksi";
          return {
            id: String(recordNumber(raw, "penerimaan_id")),
            number: recordText(raw, "no_penerimaan") || `GRN-${recordNumber(raw, "penerimaan_id")}`,
            poId: String(recordNumber(raw, "po_id")), poNumber: `PO-${recordNumber(raw, "po_id")}`,
            supplierId: linkedPo?.supplierId || "", supplierName: linkedPo?.supplierName || "Pemasok", dateLabel: dateLabel(recordText(raw, "tanggal_penerimaan")),
            deliveryNoteNumber: "-", warehouseName: "Gudang", qcStatus,
            qcInspector: recordText(raw, "qc_oleh"), qcNotes: recordText(raw, "catatan_selisih"),
            lines, qcChecks: [],
          };
        });

        const debtRows = apiRows(payableResult);
        const mappedInvoices: VendorInvoiceRecord[] = invoiceDetails.map((raw) => {
          const supplier = recordObject(raw, "pemasok");
          const total = recordNumber(raw, "total_faktur");
          const rawStatus = recordText(raw, "status_pencocokan");
          const debt = debtRows.find((item) => recordNumber(item, "faktur_id") === recordNumber(raw, "faktur_id"));
          const remaining = debt ? recordNumber(debt, "jumlah_sisa") : total;
          const paid = debt ? Math.max(0, recordNumber(debt, "jumlah_utang") - remaining) : 0;
          const status: VendorInvoiceStatus = /ditahan/i.test(rawStatus) ? "Selisih ditahan" : debt && remaining <= 0 ? "Lunas" : debt ? "Siap dibayar" : /cocok/i.test(rawStatus) ? "Siap dicatat utang" : "Perlu pencocokan";
          return {
            id: String(recordNumber(raw, "faktur_id")),
            number: recordText(raw, "nomor_faktur") || `INV-${recordNumber(raw, "faktur_id")}`,
            supplierInvoiceNumber: recordText(raw, "nomor_faktur"),
            supplierId: String(recordNumber(raw, "pemasok_id")), supplierName: recordText(supplier, "nama_pemasok") || "Pemasok",
            poNumber: "-", grnNumber: "-", issuedDateLabel: dateLabel(recordText(raw, "tanggal_faktur")),
            dueDateLabel: dateLabel(recordText(raw, "tanggal_jatuh_tempo")), dueDateIso: recordText(raw, "tanggal_jatuh_tempo"), agingBucket: "Belum jatuh tempo",
            daysFromDue: 0, totalAmount: total, eligibleAmount: total, heldAmount: 0,
            paidAmount: paid, remainingAmount: remaining, status,
            matchingSummary: recordText(raw, "alasan_penahanan") || "Status faktur dari BE; proses pencocokan lanjutan perlu didukung data PO/GRN.",
            lines: [],
          };
        });

        setSuppliers(mappedSuppliers);
        setMaterials(mappedMaterials);
        setPaymentRecords(apiRows(paymentResult).map((item) => ({
          tanggal_pembayaran: item.tanggal_pembayaran,
          jumlah_pembayaran: item.jumlah_pembayaran,
        })));
        setRequests(mappedRequests);
        setRfqs(mappedRfqs);
        setOrders(mappedOrders);
        setReceipts(mappedReceipts);
        setInvoices(mappedInvoices);
      } catch (error) {
        if (!active) return;
        setDataError(error instanceof Error ? error.message : "Gagal memuat data pengeluaran dari server.");
      } finally {
        if (active) setDataLoading(false);
      }
    }
    void loadFromBackend();
    return () => { active = false; };
  }, []);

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

  // Computed live payables snapshot
  const invoicesAtSelectedDate: VendorInvoiceRecord[] = invoices.map((invoice) => {
    const dueDate = invoice.dueDateIso
      ? new Date(`${invoice.dueDateIso.slice(0, 10)}T00:00:00`)
      : new Date(invoice.dueDateLabel);
    const asOfDate = new Date(`${payablesDate}T00:00:00`);
    const daysFromDue = Number.isNaN(dueDate.getTime())
      ? 0
      : Math.floor((asOfDate.getTime() - dueDate.getTime()) / 86_400_000);
    const agingBucket: AgingBucketKey = daysFromDue <= 0 ? "Belum jatuh tempo"
      : daysFromDue <= 30 ? "1–30 hari"
      : daysFromDue <= 60 ? "31–60 hari"
      : daysFromDue <= 90 ? "61–90 hari" : ">90 hari";
    return {
      ...invoice,
      daysFromDue,
      agingBucket,
      status: invoice.status === "Siap dibayar" && daysFromDue > 0 ? "Lewat jatuh tempo" : invoice.status,
    };
  });
  const selectedMonthPayments = paymentRecords.reduce((sum, payment) => {
    const paymentDate = typeof payment.tanggal_pembayaran === "string" ? payment.tanggal_pembayaran : "";
    const amount = typeof payment.jumlah_pembayaran === "number" ? payment.jumlah_pembayaran : Number(payment.jumlah_pembayaran ?? 0);
    return paymentDate.slice(0, 7) === payablesDate.slice(0, 7) && Number.isFinite(amount) ? sum + amount : sum;
  }, 0);
  const payablesSnapshot = computePayablesSnapshot(
    invoicesAtSelectedDate,
    payablesDate,
    selectedMonthPayments,
  );

  // Ringkasan dihitung dari seluruh transaksi yang berhasil dimuat dari BE.
  const livePoValue = orders.reduce((sum, po) => sum + po.totalAmount, 0);
  const liveVendorPayment = invoices.reduce((sum, invoice) => sum + invoice.paidAmount, 0);
  const maxMillions = Math.max(1, Math.ceil(Math.max(livePoValue, liveVendorPayment) / 1_000_000 / 100) * 100);
  const livePeriodDataset: PengeluaranPeriodDataset = {
    key: "30d",
    label: "Seluruh transaksi",
    periodEndLabel: "Akumulasi seluruh transaksi yang dimuat dari server",
    poValue: livePoValue,
    vendorPayment: liveVendorPayment,
    openPayables: payablesSnapshot.totalOpenPayables,
    yMaxMillions: maxMillions,
    yTicksMillions: [0, maxMillions * 0.25, maxMillions * 0.5, maxMillions * 0.75, maxMillions],
    series: [{ label: "Total tercatat", poMillions: livePoValue / 1_000_000, paymentMillions: liveVendorPayment / 1_000_000 }],
  };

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
  const filteredInvoices = invoicesAtSelectedDate.filter((inv) => {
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
    invoicesAtSelectedDate.find((i) => i.id === selectedInvoiceId) ?? null;

  // Mutation handlers
  async function handleCreateRequest(input: {
    materialId: string; materialName: string; quantity: number; unit: "L" | "kg" | "pcs";
    availableStock: number; minimumStock: number; productionRef: string; requiredDateLabel: string;
    priority: RequestPriority; purpose: string;
  }) {
    try {
      await pengeluaranApi.createFpbb({
        tanggal_dibutuhkan: apiDate(input.requiredDateLabel),
        no_perintah_produksi: input.productionRef || null,
        departemen: "Produksi", alasan: input.purpose,
        prioritas: input.priority === "Mendesak" ? "Darurat" : input.priority,
        details: [{ bahan_id: apiId(input.materialId, "Bahan"), jumlah: input.quantity, satuan: input.unit }],
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  async function handleVerifyRequest(requestId: string, outcome: "Terverifikasi" | "Stok mencukupi", note: string) {
    try {
      const id = apiId(requestId, "FPBB");
      const raw = await pengeluaranApi.fpbbById(id);
      const details = recordArray(raw, "details");
      if (!details.length) throw new Error("FPBB ini tidak memiliki detail bahan untuk diverifikasi.");
      await pengeluaranApi.verifyFpbb(id, {
        layak_diproses: outcome === "Terverifikasi",
        details: details.map((detail) => ({
          detail_permintaan_id: recordNumber(detail, "detail_permintaan_id"),
          stok_tersedia: detail.stok_tersedia === null || detail.stok_tersedia === undefined ? recordNumber(recordObject(detail, "bahan"), "stok_saat_ini") : recordNumber(detail, "stok_tersedia"),
        })),
        catatan_perubahan: note,
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  async function handleCreateRfq(input: { requestId: string; invitedSupplierIds: string[] }) {
    let createdAny = false;
    try {
      if (!input.invitedSupplierIds.length) throw new Error("Pilih minimal satu pemasok.");
      const permintaan_id = apiId(input.requestId, "FPBB");
      const request = await pengeluaranApi.fpbbById(permintaan_id);
      if (recordArray(request, "details").length !== 1) {
        throw new Error("Form RFQ saat ini hanya mendukung FPBB dengan satu baris bahan. FPBB multi-bahan tidak dibuat sebagian.");
      }
      const tanggal_rfq = new Date().toISOString().slice(0, 10);
      for (const supplierId of input.invitedSupplierIds) {
        const created = await pengeluaranApi.createRfq({
          permintaan_id, pemasok_id: apiId(supplierId, "Pemasok"), tanggal_rfq,
        });
        createdAny = true;
        const newRfqId = recordNumber(created, "rfq_id");
        if (!newRfqId) throw new Error("BE tidak mengembalikan ID RFQ yang baru dibuat.");
        await pengeluaranApi.sendRfq(newRfqId);
      }
      reloadAuthoritativeData();
    } catch (error) {
      reportMutationError(error);
      if (createdAny) reloadAuthoritativeData();
    }
  }

  async function handleRecordOffer(rfqId: string, offerInput: { supplierId: string; unitPrice: number; evaluationNotes: string }) {
    let offerSaved = false;
    try {
      const id = apiId(rfqId, "RFQ");
      const raw = await pengeluaranApi.rfqById(id);
      if (recordNumber(raw, "pemasok_id") !== apiId(offerInput.supplierId, "Pemasok")) {
        throw new Error("Pemasok penawaran tidak sama dengan pemasok pada RFQ ini.");
      }
      const request = await pengeluaranApi.fpbbById(recordNumber(raw, "permintaan_id"));
      const purchaseQty = recordArray(request, "details").reduce((sum, item) => sum + recordNumber(item, "jumlah_dibeli"), 0);
      if (purchaseQty <= 0) throw new Error("FPBB tidak memiliki kekurangan bahan yang perlu dibeli.");
      const priceTotal = offerInput.unitPrice * purchaseQty;
      await pengeluaranApi.recordOffer(id, {
        tanggal_penawaran: new Date().toISOString().slice(0, 10),
        berlaku_sampai: null,
        nilai_penawaran: priceTotal,
      });
      offerSaved = true;
      const supplier = suppliers.find((item) => item.id === offerInput.supplierId);
      const qualityRaw = supplier?.rating ?? 0;
      const deliveryRaw = supplier?.onTimeRatePercent ?? 0;
      const qualityScore = qualityRaw <= 5 ? qualityRaw * 20 : qualityRaw;
      const deliveryScore = deliveryRaw <= 5 ? deliveryRaw * 20 : deliveryRaw;
      const evaluationScore = Math.max(0, Math.min(100, Math.round((qualityScore + deliveryScore) / 2)));
      await pengeluaranApi.evaluateRfq(id, {
        skor_evaluasi: evaluationScore,
        dasar_pemilihan: offerInput.evaluationNotes.trim().length >= 10 ? offerInput.evaluationNotes : "Evaluasi berdasarkan data kualitas dan ketepatan pengiriman pemasok.",
      });
      reloadAuthoritativeData();
    } catch (error) {
      reportMutationError(error);
      if (offerSaved) reloadAuthoritativeData();
    }
  }

  async function handleSelectWinningOffer(rfqId: string, _offerId: string, awardReason: string) {
    try {
      await pengeluaranApi.selectRfq(apiId(rfqId, "RFQ"), {
        dasar_pemilihan: awardReason.trim().length >= 10 ? awardReason : "Pemasok dipilih berdasarkan hasil evaluasi.",
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  async function handleCreatePo(input: {
    rfqId?: string; supplierId: string; materialName: string; quantity: number;
    unit: "L" | "kg" | "pcs"; unitPrice: number; paymentTerms: string; deliveryTerms: string;
  }) {
    try {
      if (!input.rfqId) throw new Error("PO hanya dapat dibuat dari RFQ yang terhubung ke FPBB.");
      const rfqId = apiId(input.rfqId, "RFQ");
      const rfq = await pengeluaranApi.rfqById(rfqId);
      const requestId = recordNumber(rfq, "permintaan_id");
      if (recordNumber(rfq, "pemasok_id") !== apiId(input.supplierId, "Pemasok")) {
        throw new Error("Pemasok pada form PO tidak sama dengan pemasok yang terpilih di RFQ.");
      }
      const request = await pengeluaranApi.fpbbById(requestId);
      const requestDetails = recordArray(request, "details");
      if (requestDetails.length !== 1) throw new Error("Form PO saat ini hanya mendukung FPBB dengan satu baris bahan. FPBB multi-bahan tidak dibuat sebagian agar jumlah dan nilai PO tidak salah.");
      const detail = requestDetails[0];
      if (!detail) throw new Error("FPBB tidak memiliki detail bahan.");
      const purchaseQty = recordNumber(detail, "jumlah_dibeli");
      if (purchaseQty <= 0) throw new Error("Kebutuhan pembelian pada FPBB adalah nol; PO tidak dapat dibuat.");
      await pengeluaranApi.createPo({
        permintaan_id: requestId, rfq_id: rfqId,
        tanggal_po: new Date().toISOString().slice(0, 10),
        tanggal_pengiriman: null, alamat_pengiriman: input.deliveryTerms,
        termin_pembayaran: input.paymentTerms, jumlah_pajak: 0,
        items: [{ bahan_id: recordNumber(detail, "bahan_id"), jumlah: purchaseQty, harga_satuan: input.unitPrice }],
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  function handleCreatePoFromRfq(rfqId: string) {
    const targetRfq = rfqs.find((r) => r.id === rfqId);
    if (!targetRfq) return;
    const win =
      targetRfq.offers.find((o) => o.isSelected) ?? targetRfq.offers[0];
    if (!win) return;
    handleCreatePo({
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
    try {
      await pengeluaranApi.decidePo(apiId(poId, "PO"), { keputusan: "Disetujui", alasan: note || "Disetujui." });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  function handleRequestRevisionPo(_poId: string, _reason: string) {
    reportMutationError(new Error("BE saat ini belum menyediakan endpoint permintaan revisi PO. Status tidak diubah."));
  }

  function handleResubmitRevisedPo(_poId: string, _note: string) {
    reportMutationError(new Error("BE saat ini belum menyediakan endpoint pengajuan ulang PO. Status tidak diubah."));
  }

  async function handleSendPoToVendor(poId: string) {
    try {
      await pengeluaranApi.sendPo(apiId(poId, "PO"));
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  async function handleRecordReceipt(input: { poId: string; receivedQty: number; note: string }) {
    try {
      const poId = apiId(input.poId, "PO");
      const po = await pengeluaranApi.poById(poId);
      const details = recordArray(po, "details");
      if (details.length !== 1) throw new Error("Form penerimaan saat ini hanya mendukung PO dengan satu baris bahan. PO multi-baris tidak diubah agar jumlah tidak salah diterapkan.");
      await pengeluaranApi.createReceipt({
        po_id: poId, tanggal_penerimaan: new Date().toISOString().slice(0, 10),
        catatan_selisih: input.note || null,
        details: details.map((line) => ({
          bahan_id: recordNumber(line, "bahan_id"),
          jumlah_diterima: input.receivedQty,
        })),
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  async function handleCompleteInspection(receiptId: string, acceptedQty: number, heldQty: number, qcNotes: string) {
    try {
      const id = apiId(receiptId, "Penerimaan");
      const receipt = await pengeluaranApi.receiptById(id);
      const details = recordArray(receipt, "details");
      if (details.length !== 1) throw new Error("Form QC saat ini hanya mendukung satu baris detail penerimaan. Tidak ada perubahan disimpan.");
      let acceptedRemaining = acceptedQty;
      let rejectedRemaining = heldQty;
      await pengeluaranApi.processQc(id, {
        details: details.map((line) => {
          const received = recordNumber(line, "jumlah_diterima");
          const accepted = Math.min(received, acceptedRemaining);
          acceptedRemaining -= accepted;
          const rejected = Math.min(Math.max(0, received - accepted), rejectedRemaining);
          rejectedRemaining -= rejected;
          return { detail_penerimaan_id: recordNumber(line, "detail_penerimaan_id"), jumlah_lolos: accepted, jumlah_ditolak: rejected };
        }),
        catatan_selisih: qcNotes,
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
  }

  function handleMatchInvoice(_invoiceId: string) {
    reportMutationError(new Error("BE belum menyediakan endpoint 3-way matching PO–penerimaan–faktur. Status faktur tidak diubah."));
  }

  function handleResolveDiscrepancy(_invoiceId: string, _resolutionNote: string) {
    reportMutationError(new Error("BE belum menyediakan proses Debit Memo/penyelesaian selisih faktur. Status tidak diubah."));
  }

  function handleRecordPayable(_invoiceId: string) {
    reportMutationError(new Error("BE menyimpan relasi PO dan penerimaan pada transaksi utang, bukan pada faktur. UI belum menyediakan pemilihan PO dan GRN yang cocok, jadi pencatatan utang belum dijalankan agar tidak menghubungkan dokumen yang salah."));
  }

  async function handleProcessPayment(invoiceId: string, paidAmount: number, bankAccount: string, bankRef: string) {
    try {
      const faktur_id = apiId(invoiceId, "Faktur");
      const payables = apiRows(await pengeluaranApi.payables());
      const debt = payables.find((item) => recordNumber(item, "faktur_id") === faktur_id);
      if (!debt) throw new Error("Transaksi utang untuk faktur ini belum ada.");
      await pengeluaranApi.createPayment({
        tanggal_pembayaran: new Date().toISOString().slice(0, 10),
        rekening_bank: bankAccount, referensi_pembayaran: bankRef,
        allocations: [{ utang_id: recordNumber(debt, "utang_id"), jumlah_alokasi: paidAmount }],
      });
      reloadAuthoritativeData();
    } catch (error) { reportMutationError(error); }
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
  const summaryFollowUps = [
    ...requests.filter((r) => r.status === "Menunggu verifikasi").map((r) => ({
      id: `fpbb-${r.id}`, label: "Verifikasi permintaan bahan", sublabel: `${r.number} · ${r.materialName}`,
      actionLabel: "Tinjau FPBB", targetTab: "pembelian" as const, targetDocType: "fpbb" as const,
      reference: r.number, tone: "warning" as const,
    })),
    ...rfqs.filter((r) => r.status === "Perlu evaluasi" || r.status === "Menunggu penawaran").map((r) => ({
      id: `rfq-${r.id}`, label: "Tindak lanjuti RFQ", sublabel: `${r.number} · ${r.materialName}`,
      actionLabel: "Tinjau RFQ", targetTab: "pembelian" as const, targetDocType: "rfq" as const,
      reference: r.number, tone: "info" as const,
    })),
    ...orders.filter((o) => o.status === "Menunggu persetujuan").map((o) => ({
      id: `po-${o.id}`, label: "Persetujuan Purchase Order", sublabel: `${o.number} · ${o.supplierName}`,
      actionLabel: "Tinjau PO", targetTab: "pembelian" as const, targetDocType: "po" as const,
      reference: o.number, tone: "warning" as const,
    })),
  ];
  const todayTaskQueue = [
    ...requests.filter((r) => r.status === "Menunggu verifikasi").map((r) => ({
      id: `task-fpbb-${r.id}`, task: `Verifikasi ${r.number}`, reference: r.number,
      stageLabel: "Verifikasi Gudang", ownerRole: "Gudang", status: "Perlu ditinjau" as const,
      actionLabel: "Tinjau FPBB", targetTab: "pembelian" as const, targetDocType: "fpbb" as const,
      description: `Periksa ketersediaan ${r.materialName} sebelum proses pembelian.`,
    })),
    ...orders.filter((o) => o.status === "Menunggu persetujuan").map((o) => ({
      id: `task-po-${o.id}`, task: `Persetujuan ${o.number}`, reference: o.number,
      stageLabel: "Persetujuan PO", ownerRole: "Approver", status: "Perlu ditinjau" as const,
      actionLabel: "Tinjau PO", targetTab: "pembelian" as const, targetDocType: "po" as const,
      description: `Periksa nilai dan detail PO ${o.number}.`,
    })),
    ...receipts.filter((r) => r.qcStatus === "Menunggu Inspeksi").map((r) => ({
      id: `task-grn-${r.id}`, task: `Inspeksi ${r.number}`, reference: r.number,
      stageLabel: "Penerimaan & QC", ownerRole: "QC", status: "Sedang berjalan" as const,
      actionLabel: "Tinjau QC", targetTab: "penerimaan" as const,
      targetDocType: undefined,
      description: `Lakukan pemeriksaan kualitas penerimaan ${r.number}.`,
    })),
  ];

  return (
    <section className={styles.page}>
      <header className={foundationStyles.banner}>
        <h1>{activeTabMeta.bannerTitle}</h1>
      </header>
      {dataLoading ? <p role="status">Memuat data pengeluaran dari Supabase…</p> : null}
      {dataError ? <p role="alert">Data pengeluaran gagal dimuat: {dataError}</p> : null}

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
                  {summaryFollowUps.map((item) => (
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
                  ))}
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
                    {todayTaskQueue.map((row) => (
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
                    ))}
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
                    <option value="Tidak memenuhi syarat">Tidak memenuhi syarat</option>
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
                    <option value="Tidak dipilih">Tidak dipilih</option>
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
        materials={materials}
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
          (o) => o.status === "Dikirim ke pemasok",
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
