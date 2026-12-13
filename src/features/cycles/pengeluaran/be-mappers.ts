import type {
  GoodsReceiptRecord,
  PayablesDateOption,
  PengeluaranFollowUpItem,
  PengeluaranPeriodDataset,
  PengeluaranQueueTask,
  PeriodOption,
  PoStatus,
  PurchaseOrderRecord,
  PurchaseRequestRecord,
  QcStatus,
  RequestPriority,
  RequestStatus,
  RfqRecord,
  RfqStatus,
  SupplierRecord,
  VendorInvoiceRecord,
  VendorInvoiceStatus,
} from "./data";

export function extractItems<T>(json: unknown): T[] {
  if (!json || typeof json !== "object") return [];
  const obj = json as { data?: unknown };
  if (Array.isArray(obj.data)) return obj.data as T[];
  if (obj.data && typeof obj.data === "object") {
    const inner = obj.data as { items?: unknown };
    if (Array.isArray(inner.items)) return inner.items as T[];
  }
  return [];
}

function formatDateId(raw: string | null | undefined): string {
  if (!raw) return "—";
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function normalizeUnit(raw: string | null | undefined): "L" | "kg" | "pcs" {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "l" || s === "liter") return "L";
  if (s === "pcs" || s === "buah" || s === "unit") return "pcs";
  return "kg";
}

export interface PemasokDbRow {
  pemasok_id: number;
  kode_pemasok?: string | null;
  nama_pemasok: string;
  jenis_pemasok?: string | null;
  status?: string | null;
  status_kualifikasi?: string | null;
  legalitas_berlaku_sampai?: string | null;
  skor_kualitas?: number | null;
  skor_pengiriman?: number | null;
  npwp?: string | null;
  alamat?: string | null;
  syarat_pembayaran?: number | null;
}

export interface BahanDbRow {
  bahan_id: number;
  kode_bahan: string;
  nama_bahan: string;
  jenis_bahan?: string | null;
  satuan?: string | null;
  stok_minimum?: number | null;
  stok_saat_ini?: number | null;
  status?: string | null;
}

export interface PermintaanBahanDbRow {
  permintaan_id: number;
  no_permintaan: string;
  tanggal_permintaan?: string | null;
  tanggal_dibutuhkan?: string | null;
  no_perintah_produksi?: string | null;
  departemen?: string | null;
  alasan?: string | null;
  prioritas?: string | null;
  catatan_perubahan?: string | null;
  status?: string | null;
  details?: Array<{
    detail_permintaan_id: number;
    bahan_id: number;
    jumlah: number;
    satuan?: string | null;
    stok_tersedia?: number | null;
    jumlah_dibeli?: number | null;
  }>;
}

export interface RfqDbRow {
  rfq_id: number;
  no_rfq: string;
  permintaan_id?: number | null;
  pemasok_id?: number | null;
  tanggal_rfq?: string | null;
  tanggal_penawaran?: string | null;
  berlaku_sampai?: string | null;
  nilai_penawaran?: number | null;
  skor_evaluasi?: number | null;
  status_pemilihan?: string | null;
  dasar_pemilihan?: string | null;
  status?: string | null;
}

export interface PoDbRow {
  po_id: number;
  no_po: string;
  permintaan_id?: number | null;
  rfq_id?: number | null;
  pemasok_id: number;
  dibuat_oleh?: number | null;
  tanggal_po?: string | null;
  tanggal_pengiriman?: string | null;
  alamat_pengiriman?: string | null;
  termin_pembayaran?: string | null;
  subtotal?: number | null;
  jumlah_pajak?: number | null;
  jumlah_total?: number | null;
  status_persetujuan?: string | null;
  alasan_darurat?: string | null;
  tanggal_dikirim?: string | null;
  details?: Array<{
    detail_po_id: number;
    bahan_id: number;
    jumlah: number;
    harga_satuan: number;
    total_baris?: number | null;
  }>;
}

export interface PenerimaanDbRow {
  penerimaan_id: number;
  no_penerimaan: string;
  po_id: number;
  tanggal_penerimaan?: string | null;
  diterima_oleh?: number | null;
  status_qc?: string | null;
  qc_oleh?: number | null;
  tanggal_qc?: string | null;
  catatan_selisih?: string | null;
  details?: Array<{
    detail_penerimaan_id: number;
    bahan_id: number;
    jumlah_dipesan: number;
    jumlah_diterima: number;
    jumlah_lolos?: number | null;
    jumlah_ditolak?: number | null;
  }>;
}

export interface FakturPemasokDbRow {
  faktur_id: number;
  pemasok_id: number;
  nomor_faktur: string;
  tanggal_faktur?: string | null;
  tanggal_jatuh_tempo?: string | null;
  subtotal?: number | null;
  jumlah_pajak?: number | null;
  total_faktur?: number | null;
  status_pencocokan?: string | null;
  alasan_penahanan?: string | null;
}

export interface TransaksiUtangDbRow {
  utang_id?: number;
  id_utang?: number;
  faktur_id: number;
  pemasok_id?: number;
  jumlah_utang?: number | null;
  sisa_utang?: number | null;
  status?: string | null;
  tanggal_jatuh_tempo?: string | null;
}

export interface PembayaranDbRow {
  pembayaran_id: number;
  utang_id?: number | null;
  tanggal_pembayaran?: string | null;
  jumlah_bayar?: number | null;
  metode_pembayaran?: string | null;
  referensi_bank?: string | null;
}

export function mapPemasokToSupplier(row: PemasokDbRow): SupplierRecord {
  const qual = (row.status_kualifikasi ?? "").toLowerCase();
  return {
    id: String(row.pemasok_id),
    code: row.kode_pemasok ?? `SUP-${String(row.pemasok_id).padStart(3, "0")}`,
    name: row.nama_pemasok,
    city: row.alamat ?? "Indonesia",
    npwp: row.npwp ?? "—",
    qualificationStatus: qual.includes("perlu")
      ? "Perlu pembaruan dokumen"
      : "Terkualifikasi",
    legalValidUntil: formatDateId(row.legalitas_berlaku_sampai),
    riskLevel: qual.includes("perlu") ? "Sedang" : "Rendah",
    rating: Number(row.skor_kualitas ?? 92),
    onTimeRatePercent: Number(row.skor_pengiriman ?? 95),
    paymentTermsDays: Number(row.syarat_pembayaran ?? 30),
  };
}

function mapRequestStatus(raw: string | null | undefined): RequestStatus {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("rfq")) return "Sudah dibuat RFQ";
  if (s.includes("cukup") || s.includes("tersedia")) return "Stok mencukupi";
  if (s.includes("verifikasi") && !s.includes("menunggu")) return "Terverifikasi";
  if (s.includes("disetujui") || s.includes("layak")) return "Terverifikasi";
  return "Menunggu verifikasi";
}

function mapPriority(raw: string | null | undefined): RequestPriority {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("darurat") || s.includes("mendesak")) return "Mendesak";
  if (s.includes("tinggi")) return "Tinggi";
  return "Normal";
}

export function mapPermintaanToRequest(
  row: PermintaanBahanDbRow,
  bahanMap: Map<number, BahanDbRow>,
): PurchaseRequestRecord {
  const first = row.details?.[0];
  const bahan = first ? bahanMap.get(first.bahan_id) : undefined;
  return {
    id: String(row.permintaan_id),
    number: row.no_permintaan,
    materialId: first ? String(first.bahan_id) : "",
    materialName:
      bahan?.nama_bahan ??
      (first ? `Bahan #${first.bahan_id}` : "Permintaan Bahan"),
    quantity: Number(first?.jumlah ?? 0),
    unit: normalizeUnit(first?.satuan ?? bahan?.satuan),
    warehouseName: "Bandung RM",
    availableStock: Number(
      first?.stok_tersedia ?? bahan?.stok_saat_ini ?? 0,
    ),
    minimumStock: Number(bahan?.stok_minimum ?? 0),
    productionRef: row.no_perintah_produksi ?? "—",
    requiredDateLabel: formatDateId(row.tanggal_dibutuhkan),
    createdDateLabel: formatDateId(row.tanggal_permintaan),
    priority: mapPriority(row.prioritas),
    status: mapRequestStatus(row.status),
    purpose: row.alasan ?? "Kebutuhan produksi",
    verificationNote:
      row.catatan_perubahan ??
      "Menunggu verifikasi ketersediaan stok Gudang (Segara Alam).",
  };
}

function mapRfqStatus(raw: string | null | undefined): RfqStatus {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("po")) return "PO diterbitkan";
  if (s.includes("pilih") || s.includes("menang") || s.includes("selesai"))
    return "Pemasok terpilih";
  if (s.includes("penawaran") || s.includes("evaluasi")) return "Perlu evaluasi";
  return "Menunggu penawaran";
}

export function mapRfqRowToRecord(
  row: RfqDbRow,
  supMap: Map<number, SupplierRecord>,
  reqMap: Map<number, PurchaseRequestRecord>,
): RfqRecord {
  const linkedReq = row.permintaan_id ? reqMap.get(row.permintaan_id) : undefined;
  const sup = row.pemasok_id ? supMap.get(row.pemasok_id) : undefined;
  const qty = linkedReq?.quantity ?? 1;
  const nilai = Number(row.nilai_penawaran ?? 0);
  const unitPrice = qty > 0 && nilai > 0 ? Math.round(nilai / qty) : 0;

  return {
    id: String(row.rfq_id),
    number: row.no_rfq,
    requestId: linkedReq?.id ?? String(row.permintaan_id ?? ""),
    requestNumber: linkedReq?.number ?? "—",
    materialId: linkedReq?.materialId ?? "",
    materialName: linkedReq?.materialName ?? "Bahan Baku",
    quantity: qty,
    unit: linkedReq?.unit ?? "kg",
    dueDateLabel: formatDateId(row.berlaku_sampai),
    createdDateLabel: formatDateId(row.tanggal_rfq),
    status: mapRfqStatus(row.status),
    awardReason: row.dasar_pemilihan ?? undefined,
    offers: sup
      ? [
          {
            id: `off-${row.rfq_id}-${sup.id}`,
            quotationNumber: `QUO-${row.no_rfq}`,
            supplierId: sup.id,
            supplierName: sup.name,
            unitPrice,
            totalPrice: nilai,
            leadTimeDays: 3,
            validUntilLabel: formatDateId(row.berlaku_sampai),
            paymentTerms: `Net ${sup.paymentTermsDays} Hari`,
            qualityScore: sup.rating,
            deliveryScore: sup.onTimeRatePercent,
            priceScore: Number(row.skor_evaluasi ?? 90),
            overallScore: Number(row.skor_evaluasi ?? 90),
            qualificationStatus: sup.qualificationStatus,
            riskLevel: sup.riskLevel,
            evaluationNotes:
              row.dasar_pemilihan ?? "Penawaran pemasok tercatat di sistem.",
            isSelected:
              (row.status_pemilihan ?? "").toLowerCase().includes("terpilih") ||
              mapRfqStatus(row.status) === "Pemasok terpilih",
          },
        ]
      : [],
  };
}

function mapPoStatus(
  statusPersetujuan: string | null | undefined,
  tglDikirim: string | null | undefined,
): PoStatus {
  if (tglDikirim) return "Dikirim ke pemasok";
  const s = (statusPersetujuan ?? "").toLowerCase();
  if (s.includes("kirim")) return "Dikirim ke pemasok";
  if (s.includes("setuju")) return "Disetujui";
  if (s.includes("revisi") || s.includes("tolak")) return "Perlu revisi";
  return "Menunggu persetujuan";
}

export function mapPoRowToRecord(
  row: PoDbRow,
  supMap: Map<number, SupplierRecord>,
  bahanMap: Map<number, BahanDbRow>,
  reqMap: Map<number, PurchaseRequestRecord>,
  rfqMap: Map<number, RfqRecord>,
): PurchaseOrderRecord {
  const sup = supMap.get(row.pemasok_id);
  const status = mapPoStatus(row.status_persetujuan, row.tanggal_dikirim);
  const linkedReq = row.permintaan_id ? reqMap.get(row.permintaan_id) : undefined;
  const linkedRfq = row.rfq_id ? rfqMap.get(row.rfq_id) : undefined;

  return {
    id: String(row.po_id),
    number: row.no_po,
    supplierId: String(row.pemasok_id),
    supplierName: sup?.name ?? `Pemasok #${row.pemasok_id}`,
    requestNumber: linkedReq?.number ?? "—",
    rfqNumber: linkedRfq?.number ?? "—",
    dateLabel: formatDateId(row.tanggal_po),
    warehouseName: row.alamat_pengiriman ?? "Gudang Bandung RM",
    paymentTerms: row.termin_pembayaran ?? `Net ${sup?.paymentTermsDays ?? 30} Hari`,
    deliveryTerms: "Franco Gudang Bandung RM",
    totalAmount: Number(row.jumlah_total ?? row.subtotal ?? 0),
    approvalStageLabel:
      status === "Dikirim ke pemasok"
        ? "Selesai"
        : status === "Disetujui"
          ? "Siap Dikirim"
          : status === "Perlu revisi"
            ? "Perlu Revisi"
            : "Menunggu Persetujuan",
    status,
    revision: 1,
    createdByUserId: row.dibuat_oleh ? String(row.dibuat_oleh) : "",
    createdByName: row.dibuat_oleh ? `User #${row.dibuat_oleh}` : "Purchasing",
    notes:
      row.alasan_darurat ??
      `Pesanan pembelian ${row.no_po} tercatat di database.`,
    lines: (row.details ?? []).map((d) => {
      const b = bahanMap.get(d.bahan_id);
      return {
        id: String(d.detail_po_id),
        materialName: b?.nama_bahan ?? `Bahan #${d.bahan_id}`,
        quantity: Number(d.jumlah ?? 0),
        unit: normalizeUnit(b?.satuan),
        unitPrice: Number(d.harga_satuan ?? 0),
        totalPrice: Number(d.total_baris ?? d.jumlah * d.harga_satuan),
      };
    }),
    approvalSteps: [
      {
        id: `po-step-${row.po_id}`,
        sequence: 1,
        roleTitle: "Manager Pengeluaran",
        actorName: "Bagas Pratama",
        status:
          status === "Disetujui" || status === "Dikirim ke pemasok"
            ? "Disetujui"
            : status === "Perlu revisi"
              ? "Perlu revisi"
              : "Menunggu",
        timestampLabel: formatDateId(row.tanggal_po),
        note: row.status_persetujuan ?? "Menunggu keputusan persetujuan PO.",
      },
    ],
  };
}

function mapQcStatus(raw: string | null | undefined): QcStatus {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("lolos") || s.includes("lulus")) return "Lolos QC";
  if (s.includes("tahan") || s.includes("tolak")) return "Ditahan";
  return "Menunggu Inspeksi";
}

export function mapPenerimaanToReceipt(
  row: PenerimaanDbRow,
  poMap: Map<number, PurchaseOrderRecord>,
  bahanMap: Map<number, BahanDbRow>,
): GoodsReceiptRecord {
  const po = poMap.get(row.po_id);
  const qcStatus = mapQcStatus(row.status_qc);

  return {
    id: String(row.penerimaan_id),
    number: row.no_penerimaan,
    poId: String(row.po_id),
    poNumber: po?.number ?? `PO-${row.po_id}`,
    supplierId: po?.supplierId ?? "",
    supplierName: po?.supplierName ?? "Pemasok",
    dateLabel: formatDateId(row.tanggal_penerimaan),
    deliveryNoteNumber: `SJ-${row.no_penerimaan}`,
    warehouseName: po?.warehouseName ?? "Bandung RM",
    qcStatus,
    qcInspector: row.qc_oleh ? `QC #${row.qc_oleh}` : undefined,
    qcNotes:
      row.catatan_selisih ??
      (qcStatus === "Lolos QC"
        ? "Barang telah lolos pemeriksaan kualitas QC."
        : "Menunggu pemeriksaan kualitas QC."),
    lines: (row.details ?? []).map((d) => {
      const b = bahanMap.get(d.bahan_id);
      const poLine = po?.lines[0];
      return {
        id: String(d.detail_penerimaan_id),
        materialName: b?.nama_bahan ?? poLine?.materialName ?? `Bahan #${d.bahan_id}`,
        unit: normalizeUnit(b?.satuan ?? poLine?.unit),
        orderedQty: Number(d.jumlah_dipesan ?? 0),
        receivedQty: Number(d.jumlah_diterima ?? 0),
        acceptedQty: Number(d.jumlah_lolos ?? 0),
        heldQty: Number(d.jumlah_ditolak ?? 0),
        unitPrice: poLine?.unitPrice ?? 0,
        batchNumber: `RM-${row.no_penerimaan}`,
        storageLocation: "Rak Bahan Baku A",
      };
    }),
    qcChecks: [
      {
        parameter: "Pemeriksaan Fisik & Dokumen",
        result: row.status_qc ?? "Menunggu Inspeksi",
        passed: qcStatus !== "Ditahan",
      },
    ],
  };
}

function mapInvoiceStatus(
  statusPencocokan: string | null | undefined,
  utang: TransaksiUtangDbRow | undefined,
  dueDateStr: string | null | undefined,
): VendorInvoiceStatus {
  if (utang) {
    const sisa = Number(utang.sisa_utang ?? 0);
    if (sisa <= 0 || (utang.status ?? "").toLowerCase().includes("lunas")) {
      return "Lunas";
    }
    if (dueDateStr) {
      const due = new Date(dueDateStr);
      if (!Number.isNaN(due.getTime()) && due.getTime() < Date.now()) {
        return "Lewat jatuh tempo";
      }
    }
    return "Siap dibayar";
  }

  const s = (statusPencocokan ?? "").toLowerCase();
  if (s.includes("tahan") || s.includes("selisih")) return "Selisih ditahan";
  if (s.includes("cocok") || s.includes("siap")) return "Siap dicatat utang";
  return "Perlu pencocokan";
}

export function mapFakturToVendorInvoice(
  row: FakturPemasokDbRow,
  supMap: Map<number, SupplierRecord>,
  utangMap: Map<number, TransaksiUtangDbRow>,
): VendorInvoiceRecord {
  const sup = supMap.get(row.pemasok_id);
  const utang = utangMap.get(row.faktur_id);
  const total = Number(row.total_faktur ?? row.subtotal ?? 0);
  const remaining = utang ? Number(utang.sisa_utang ?? total) : total;
  const paid = Math.max(0, total - remaining);
  const status = mapInvoiceStatus(
    row.status_pencocokan,
    utang,
    row.tanggal_jatuh_tempo,
  );

  const daysFromDue = row.tanggal_jatuh_tempo
    ? Math.floor(
        (Date.now() - new Date(row.tanggal_jatuh_tempo).getTime()) /
          86_400_000,
      )
    : 0;
  const agingBucket =
    daysFromDue <= 0
      ? ("Belum jatuh tempo" as const)
      : daysFromDue <= 30
        ? ("1–30 hari" as const)
        : daysFromDue <= 60
          ? ("31–60 hari" as const)
          : daysFromDue <= 90
            ? ("61–90 hari" as const)
            : (">90 hari" as const);

  return {
    id: String(row.faktur_id),
    number: row.nomor_faktur,
    supplierInvoiceNumber: row.nomor_faktur,
    supplierId: String(row.pemasok_id),
    supplierName: sup?.name ?? `Pemasok #${row.pemasok_id}`,
    poNumber: "—",
    grnNumber: "—",
    issuedDateLabel: formatDateId(row.tanggal_faktur),
    dueDateLabel: formatDateId(row.tanggal_jatuh_tempo),
    agingBucket,
    daysFromDue,
    totalAmount: total,
    eligibleAmount: status === "Selisih ditahan" ? 0 : total,
    heldAmount: status === "Selisih ditahan" ? total : 0,
    paidAmount: paid,
    remainingAmount: remaining,
    status,
    matchingSummary:
      row.alasan_penahanan ??
      `Status pencocokan: ${row.status_pencocokan ?? "Perlu pencocokan"}.`,
    lines: [
      {
        id: `invl-${row.faktur_id}`,
        materialName: `Tagihan Faktur ${row.nomor_faktur}`,
        unit: "pcs",
        poOrderedQty: 1,
        grnReceivedQty: 1,
        grnAcceptedQty: status === "Selisih ditahan" ? 0 : 1,
        grnHeldQty: status === "Selisih ditahan" ? 1 : 0,
        invoiceBilledQty: 1,
        poUnitPrice: total,
        invoiceUnitPrice: total,
        eligibleSubtotal: total,
        billedSubtotal: total,
        discrepancyType: status === "Selisih ditahan" ? "QUANTITY" : "NONE",
        discrepancyAmount: 0,
        discrepancyNote: row.alasan_penahanan ?? "Sesuai faktur.",
      },
    ],
  };
}

export function buildPengeluaranSummaryBundle(params: {
  period: PeriodOption;
  payablesDate: PayablesDateOption;
  requests: PurchaseRequestRecord[];
  rfqs: RfqRecord[];
  orders: PurchaseOrderRecord[];
  receipts: GoodsReceiptRecord[];
  invoices: VendorInvoiceRecord[];
  payments: PembayaranDbRow[];
}): {
  periodDataset: PengeluaranPeriodDataset;
  followUps: PengeluaranFollowUpItem[];
  taskQueue: PengeluaranQueueTask[];
} {
  const { period, payablesDate, requests, rfqs, orders, receipts, invoices, payments } =
    params;

  const poValue = orders.reduce((s, o) => s + o.totalAmount, 0);
  const vendorPayment = payments.reduce(
    (s, p) => s + Number(p.jumlah_bayar ?? 0),
    0,
  );
  const openPayables = invoices
    .filter((i) => i.status !== "Lunas")
    .reduce((s, i) => s + i.remainingAmount, 0);

  const poMillions = Number((poValue / 1_000_000).toFixed(1));
  const payMillions = Number((vendorPayment / 1_000_000).toFixed(1));
  const maxMil = Math.max(100, poMillions, payMillions);
  const step = Math.ceil(maxMil / 4 / 50) * 50;

  const periodDataset: PengeluaranPeriodDataset = {
    key: period,
    label:
      period === "7d"
        ? "7 hari terakhir"
        : period === "90d"
          ? "90 hari terakhir"
          : "30 hari terakhir",
    periodEndLabel: `Per ${payablesDate}`,
    poValue,
    vendorPayment,
    openPayables,
    yMaxMillions: step * 4,
    yTicksMillions: [0, step, step * 2, step * 3, step * 4],
    series: [
      {
        label: "Total Periode",
        poMillions,
        paymentMillions: payMillions,
      },
    ],
  };

  const followUps: PengeluaranFollowUpItem[] = [];
  const pendingReq = requests.filter((r) => r.status === "Menunggu verifikasi");
  if (pendingReq.length > 0) {
    followUps.push({
      id: "fu-fpbb",
      label: `${pendingReq.length} FPBB menunggu verifikasi Gudang`,
      sublabel: pendingReq[0].number,
      actionLabel: "Verifikasi FPBB",
      targetTab: "pembelian",
      targetDocType: "fpbb",
      reference: pendingReq[0].number,
      tone: "warning",
    });
  }
  const pendingPo = orders.filter((o) => o.status === "Menunggu persetujuan");
  if (pendingPo.length > 0) {
    followUps.push({
      id: "fu-po",
      label: `${pendingPo.length} PO menunggu persetujuan`,
      sublabel: pendingPo[0].number,
      actionLabel: "Tinjau PO",
      targetTab: "pembelian",
      targetDocType: "po",
      reference: pendingPo[0].number,
      tone: "info",
    });
  }
  const pendingQc = receipts.filter((g) => g.qcStatus === "Menunggu Inspeksi");
  if (pendingQc.length > 0) {
    followUps.push({
      id: "fu-grn",
      label: `${pendingQc.length} penerimaan menunggu inspeksi QC`,
      sublabel: pendingQc[0].number,
      actionLabel: "Periksa QC",
      targetTab: "penerimaan",
      reference: pendingQc[0].number,
      tone: "warning",
    });
  }
  const overdueInv = invoices.filter((i) => i.status === "Lewat jatuh tempo");
  if (overdueInv.length > 0) {
    followUps.push({
      id: "fu-inv-overdue",
      label: `${overdueInv.length} faktur lewat jatuh tempo`,
      sublabel: overdueInv[0].number,
      actionLabel: "Bayar Faktur",
      targetTab: "utang",
      reference: overdueInv[0].number,
      tone: "danger",
    });
  }

  const taskQueue: PengeluaranQueueTask[] = [
    ...pendingReq.slice(0, 2).map((r) => ({
      id: `tq-req-${r.id}`,
      task: `Verifikasi stok FPBB ${r.materialName}`,
      reference: r.number,
      stageLabel: "Pembelian · FPBB",
      ownerRole: "Warehouse (Segara Alam)",
      status: "Perlu ditinjau" as const,
      actionLabel: "Verifikasi",
      targetTab: "pembelian" as const,
      targetDocType: "fpbb" as const,
      description: r.purpose,
    })),
    ...rfqs
      .filter((r) => r.status === "Perlu evaluasi" || r.status === "Menunggu penawaran")
      .slice(0, 2)
      .map((r) => ({
        id: `tq-rfq-${r.id}`,
        task: `Evaluasi RFQ ${r.materialName}`,
        reference: r.number,
        stageLabel: "Pembelian · RFQ",
        ownerRole: "Purchasing",
        status: "Sedang berjalan" as const,
        actionLabel: "Evaluasi",
        targetTab: "pembelian" as const,
        targetDocType: "rfq" as const,
        description: `Permintaan ${r.requestNumber}`,
      })),
    ...pendingPo.slice(0, 2).map((p) => ({
      id: `tq-po-${p.id}`,
      task: `Persetujuan PO ${p.supplierName}`,
      reference: p.number,
      stageLabel: "Pembelian · PO",
      ownerRole: "Manager Pengeluaran",
      status: "Perlu ditinjau" as const,
      actionLabel: "Setujui PO",
      targetTab: "pembelian" as const,
      targetDocType: "po" as const,
      description: p.notes,
    })),
  ];

  return { periodDataset, followUps, taskQueue };
}
