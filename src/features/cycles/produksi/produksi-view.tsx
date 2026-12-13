"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Search } from "lucide-react";
import type { User } from "@/shared/contracts/auth";
import { can } from "@/lib/auth/permissions";
import foundationStyles from "@/components/foundation.module.css";
import { CycleTaxJournalPanel } from "../cycle-tax-journal-panel";
import {
  INITIAL_BATCHES,
  INITIAL_MRP_SUMMARY,
  INITIAL_PRODUCTION_ORDERS,
  PRODUCT_CATALOG,
  PRODUKSI_TABS,
  computeBatchTotalCost,
  computeBatchUnitHpp,
  formatNumberId,
  formatQuantityWithUnit,
  formatRupiahCompact,
  formatRupiahFull,
  mapProductionOrderFromApi,
  mapProductionBatchFromApi,
  mapMrpRequirementFromApi,
  type BatchStatus,
  type GudangHppViewOption,
  type HppAuditStatus,
  type MrpRequirementItem,
  type PeriodOption,
  type PlanningViewOption,
  type ProductFilterOption,
  type ProductionBatchRecord,
  type ProductionOrderRecord,
  type ProductionOrderStatus,
  type ProductionTaskItem,
  type SummarySeriesDataset,
  type ProduksiTab,
  type StorageState,
} from "./data";
import {
  BatchStageBreakdownVisual,
  CostBreakdownVisual,
  MaterialReadinessPanel,
  TargetVsRealisasiChart,
  WarehouseSyncFlowVisual,
} from "./visuals";
import {
  BatchDetailDrawer,
  BatchStatusPill,
  HppBatchDrawer,
  HppStatusPill,
  OrderStatusPill,
  ProductionOrderDetailDrawer,
  QcReleasePill,
  StorageStatePill,
  SyncStatePill,
  TaskStatusPill,
  WarehouseBatchDrawer,
} from "./drawers";
import styles from "./produksi.module.css";

function normalizeTab(raw?: string): ProduksiTab {
  if (
    raw === "perencanaan" ||
    raw === "batch" ||
    raw === "gudang-hpp" ||
    raw === "ringkasan"
  ) {
    return raw;
  }
  return "ringkasan";
}

function normalizeGudangHppView(raw?: string): GudangHppViewOption {
  if (raw === "hpp") return "hpp";
  return "gudang";
}

function normalizePlanningView(raw?: string): PlanningViewOption {
  if (raw === "mps" || raw === "mrp") return raw;
  return "orders";
}

function actionLabelForOrder(status: ProductionOrderStatus): string {
  switch (status) {
    case "Kekurangan bahan":
      return "Tinjau Kebutuhan Bahan";
    case "Menunggu bahan (FPBB)":
      return "Konfirmasi Bahan";
    case "Siap dirilis":
      return "Rilis Order";
    case "Dirilis ke produksi":
      return "Lihat order";
  }
}

type RencanaBomOption = {
  id_bom: string;
  versi: string;
  status_bom: string;
  products?: {
    product_id: string;
    product_name: string;
  } | null;
};

type RencanaProduksiRecord = {
  id_rencana: number;
  id_bom: string;
  periode: string;
  target_produksi: number;
  status_rencana: string;
  bom?: RencanaBomOption | null;
};

function actionLabelForBatch(batch: ProductionBatchRecord): string {
  switch (batch.nextAction) {
    case "CATAT_HASIL":
      return "Catat Hasil Produksi";
    case "TINJAU_UJI":
      return "Tinjau Hasil Uji";
    case "RILIS_BATCH":
      return "Rilis Batch";
    case "NONE":
      return batch.status === "Ditahan" ? "Lihat alasan hold" : "Lihat batch";
  }
}

type OrderBahanDetail = {
  bahan_id: string;
  jumlah: number;
  satuan: string;
  nama_bahan?: string;
};

type OrderBahanRecord = {
  id: string;
  noPermintaan: string;
  tanggalDibutuhkan: string;
  noPerintahProduksi: string;
  departemen: string;
  alasan: string;
  prioritas: string;
  status: string;
  details: OrderBahanDetail[];
};

function mapOrderBahanRecord(raw: unknown, index: number): OrderBahanRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const item = raw as Record<string, unknown>;
  const noPermintaan = String(item.no_permintaan ?? item.noPermintaan ?? item.nomor_fpbb ?? "").trim();
  if (!noPermintaan) return null;
  const detailRows = item.details ?? item.detail ?? item.items;
  const details: OrderBahanDetail[] = Array.isArray(detailRows)
    ? detailRows.map((entry) => {
        const detail = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
        return {
          bahan_id: String(detail.bahan_id ?? detail.material_id ?? detail.id_bahan ?? ""),
          jumlah: Number(detail.jumlah ?? detail.quantity ?? detail.qty ?? 0) || 0,
          satuan: String(detail.satuan ?? detail.unit ?? "-"),
          nama_bahan: String(detail.nama_bahan ?? detail.material_name ?? detail.name ?? ""),
        };
      })
    : [];
  return {
    id: String(item.id ?? item.id_permintaan ?? noPermintaan ?? index),
    noPermintaan,
    tanggalDibutuhkan: String(item.tanggal_dibutuhkan ?? item.tanggalDibutuhkan ?? "-"),
    noPerintahProduksi: String(item.no_perintah_produksi ?? item.noPerintahProduksi ?? "-"),
    departemen: String(item.departemen ?? "-"),
    alasan: String(item.alasan ?? "-"),
    prioritas: String(item.prioritas ?? "Normal"),
    status: String(item.status ?? item.status_permintaan ?? "Menunggu Verifikasi Gudang"),
    details,
  };
}

function localDateValue(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseProductionDate(label: string): Date | null {
  if (!label || label === "-") return null;
  const parsed = new Date(label);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const match = label.match(/^(\d{1,2})\s+([A-Za-z\u00C0-\u024F]+)\s+(\d{4})$/);
  if (!match) return null;
  const months: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, agu: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11 };
  const month = months[match[2].slice(0, 3).toLowerCase()];
  if (month === undefined) return null;
  return new Date(Number(match[3]), month, Number(match[1]));
}

function buildLiveSummaryDataset(
  period: PeriodOption,
  product: ProductFilterOption,
  orders: ProductionOrderRecord[],
  batches: ProductionBatchRecord[],
): SummarySeriesDataset {
  const periodDays = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  const periodLabel = period === "7d" ? "7 hari terakhir" : period === "30d" ? "30 hari terakhir" : "90 hari terakhir";
  const productLabel = product === "ALL"
    ? "Semua produk"
    : PRODUCT_CATALOG.find((entry) => entry.id === product)?.shortName ?? product;
  const labels = period === "7d"
    ? ["Periode 1", "Periode 2", "Periode 3", "Periode 4"]
    : period === "30d"
      ? ["Pekan 1", "Pekan 2", "Pekan 3", "Pekan 4"]
      : ["Rentang 1", "Rentang 2", "Rentang 3", "Rentang 4"];
  const points = labels.map((label) => ({ label, targetKarton: 0, actualKarton: 0 }));
  const now = new Date();
  const start = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);
  const bucketFor = (label: string): number | null => {
    const date = parseProductionDate(label);
    if (!date || date < start || date > now) return null;
    return Math.min(3, Math.floor(((date.getTime() - start.getTime()) / (periodDays * 24 * 60 * 60 * 1000)) * 4));
  };
  for (const order of orders) {
    if (product !== "ALL" && order.productId !== product) continue;
    const bucket = bucketFor(order.scheduleDateLabel);
    if (bucket !== null) points[bucket].targetKarton += order.plannedQty;
  }
  for (const batch of batches) {
    if (product !== "ALL" && batch.productId !== product) continue;
    const bucket = bucketFor(batch.dateLabel);
    if (bucket !== null) points[bucket].actualKarton += batch.actualQty;
  }
  const targetTotal = points.reduce((sum, point) => sum + point.targetKarton, 0);
  const actualTotal = points.reduce((sum, point) => sum + point.actualKarton, 0);
  const maxValue = Math.max(100, ...points.flatMap((point) => [point.targetKarton, point.actualKarton]));
  const step = Math.max(1, Math.ceil(maxValue / 4 / 100) * 100);
  const yMax = step * 4;
  return {
    period,
    periodLabel,
    product,
    productLabel,
    unit: "karton",
    targetTotal,
    actualTotal,
    yMax,
    yTicks: [0, step, step * 2, step * 3, step * 4],
    points,
  };
}

function buildLiveProductionTasks(
  orders: ProductionOrderRecord[],
  batches: ProductionBatchRecord[],
): ProductionTaskItem[] {
  const orderTasks: ProductionTaskItem[] = orders.flatMap((order) => {
    if (order.status === "Kekurangan bahan" || order.status === "Menunggu bahan (FPBB)") {
      return [{
        id: `order-${order.id}`,
        task: "Tinjau kebutuhan bahan baku",
        reference: order.number,
        referenceType: "order",
        stage: "Perencanaan / MRP",
        status: order.status === "Kekurangan bahan" ? "Perlu ditinjau" : "Sedang berjalan",
        actionLabel: order.status === "Kekurangan bahan" ? "Tinjau order" : "Lihat FPBB",
        targetTab: "perencanaan",
        targetSubView: "orders",
        ownerRole: "PPIC / Gudang",
        description: order.planningNote,
      }];
    }
    if (order.status === "Siap dirilis") {
      return [{
        id: `order-release-${order.id}`,
        task: "Rilis order ke produksi",
        reference: order.number,
        referenceType: "order",
        stage: "Persiapan produksi",
        status: "Perlu ditinjau",
        actionLabel: "Rilis order",
        targetTab: "perencanaan",
        targetSubView: "orders",
        ownerRole: "PPIC / Plant Manager",
        description: order.planningNote,
      }];
    }
    return [];
  });
  const batchTasks: ProductionTaskItem[] = batches.flatMap((batch) => {
    if (batch.nextAction === "NONE") return [];
    const isRecord = batch.nextAction === "CATAT_HASIL";
    const isQc = batch.nextAction === "TINJAU_UJI";
    return [{
      id: `batch-${batch.id}`,
      task: isRecord ? "Catat hasil produksi" : isQc ? "Tinjau hasil uji QC" : "Rilis batch QC",
      reference: batch.batchNumber,
      referenceType: "batch",
      stage: isRecord ? "Produksi" : "Quality Control",
      status: isRecord ? "Sedang berjalan" : "Menunggu QC",
      actionLabel: isRecord ? "Catat hasil" : isQc ? "Tinjau QC" : "Rilis batch",
      targetTab: "batch",
      ownerRole: isRecord ? "Operator Produksi" : "QC / QA",
      description: batch.holdReason ?? batch.productName,
    }];
  });
  return [...orderTasks, ...batchTasks];
}

export function ProduksiView({
  user,
  initialTab,
  initialView,
}: {
  user: User;
  initialTab?: string;
  initialView?: string;
}) {
  const [activeTab, setActiveTab] = useState<ProduksiTab>(() =>
    normalizeTab(initialTab),
  );
  const [planningView, setPlanningView] = useState<PlanningViewOption>(() =>
    normalizePlanningView(initialView),
  );
  const [gudangHppView, setGudangHppView] = useState<GudangHppViewOption>(() =>
    normalizeGudangHppView(initialView),
  );

  // Ringkasan filters
  const [period, setPeriod] = useState<PeriodOption>("30d");
  const [productFilter, setProductFilter] =
    useState<ProductFilterOption>("ALL");

  // Shared domain records across all 4 tabs
  const [orders, setOrders] = useState<ProductionOrderRecord[]>(() => [...INITIAL_PRODUCTION_ORDERS]);
  const [ordersUsingFallback, setOrdersUsingFallback] = useState(true);
  useEffect(() => {
    let cancelled = false;

    async function fetchProductionOrders() {
      try {
        const response = await fetch("/api/backend/produksi/orders", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(
            `Gagal mengambil Order Produksi: HTTP ${response.status}`,
          );
        }

        const result = await response.json();

        if (!Array.isArray(result.data)) {
          throw new Error("Format response Order Produksi dari BE tidak valid.");
        }

        const mappedOrders = result.data
          .map(mapProductionOrderFromApi)
          .filter(
            (order: ProductionOrderRecord | null): order is ProductionOrderRecord =>
              order !== null,
          );

        if (!cancelled) {
          setOrders(mappedOrders);
          setOrdersUsingFallback(false);
        }
      } catch (error) {
        console.error("Fetch Production Orders Error:", error);
        if (!cancelled) setOrdersUsingFallback(true);
      }
    }

    fetchProductionOrders();

    return () => {
      cancelled = true;
    };
  }, []);

  const [mrpItems, setMrpItems] = useState<MrpRequirementItem[]>(() => [...INITIAL_MRP_SUMMARY]);
  const [mrpUsingFallback, setMrpUsingFallback] = useState(true);
  useEffect(() => {
    let cancelled = false;

    async function fetchMrpSummary() {
      try {
        const response = await fetch("/api/backend/produksi/mrp", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(`Gagal mengambil ringkasan MRP: HTTP ${response.status}`);
        }

        const result = await response.json();
        if (!Array.isArray(result.data)) {
          throw new Error("Format response MRP dari BE tidak valid.");
        }

        const mappedItems = result.data.map(mapMrpRequirementFromApi);
        if (!cancelled) {
          setMrpItems(mappedItems);
          setMrpUsingFallback(false);
        }
      } catch (error) {
        console.error("Fetch Production MRP Error:", error);
        if (!cancelled) setMrpUsingFallback(true);
      }
    }

    fetchMrpSummary();
    return () => {
      cancelled = true;
    };
  }, []);

  const [batches, setBatches] = useState<ProductionBatchRecord[]>(() => [...INITIAL_BATCHES]);
  const [batchesUsingFallback, setBatchesUsingFallback] = useState(true);
  useEffect(() => {
    let cancelled = false;

    async function fetchProductionBatches() {
      try {
        const response = await fetch("/api/backend/produksi/batches", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(
            `Gagal mengambil Batch Produksi: HTTP ${response.status}`,
          );
        }

        const result = await response.json();

console.log("Response Batch Produksi dari BE:", result);

if (!Array.isArray(result.data)) {
  throw new Error("Format response Batch Produksi dari BE tidak valid.");
}

const mappedBatches = result.data
  .map((item: unknown) => {
    const mapped = mapProductionBatchFromApi(item);

    if (!mapped) {
      console.warn("Batch gagal dipetakan:", item);
    }

    return mapped;
  })
  .filter(
    (batch: ProductionBatchRecord | null): batch is ProductionBatchRecord =>
      batch !== null,
  );

console.log("Hasil mapping Batch Produksi:", mappedBatches);

        if (!cancelled) {
          setBatches(mappedBatches);
          setBatchesUsingFallback(false);
        }
      } catch (error) {
        console.error("Fetch Production Batches Error:", error);
        if (!cancelled) setBatchesUsingFallback(true);
      }
    }

    fetchProductionBatches();

    return () => {
      cancelled = true;
    };
  }, []);


  // Search & filters per tab
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    "ALL" | ProductionOrderStatus
  >("ALL");

  const [batchSearch, setBatchSearch] = useState("");
  const [batchStatusFilter, setBatchStatusFilter] = useState<
    "ALL" | BatchStatus
  >("ALL");

  const [gudangSearch, setGudangSearch] = useState("");
  const [gudangFilter, setGudangFilter] = useState<"ALL" | StorageState>("ALL");

  const [hppSearch, setHppSearch] = useState("");
  const [hppFilter, setHppFilter] = useState<"ALL" | HppAuditStatus>("ALL");

  // Active detail drawers
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [selectedWarehouseBatchId, setSelectedWarehouseBatchId] = useState<
    string | null
  >(null);
  const [selectedHppBatchId, setSelectedHppBatchId] = useState<string | null>(
    null,
  );
  const [orderBahanItems, setOrderBahanItems] = useState<OrderBahanRecord[]>([]);
  const [orderBahanTotal, setOrderBahanTotal] = useState(0);
  const [orderBahanNextCursor, setOrderBahanNextCursor] = useState<string | null>(null);
  const [orderBahanLoading, setOrderBahanLoading] = useState(false);
  const [orderBahanError, setOrderBahanError] = useState("");
  const [orderBahanFormOpen, setOrderBahanFormOpen] = useState(false);
  const [orderBahanSubmitting, setOrderBahanSubmitting] = useState(false);
  const [orderBahanSubmitError, setOrderBahanSubmitError] = useState("");
  const [orderBahanForm, setOrderBahanForm] = useState({
    tanggal_dibutuhkan: localDateValue(),
    no_perintah_produksi: "",
    departemen: "Produksi",
    alasan: "",
    prioritas: "Normal",
    details: [{ bahan_id: "", jumlah: "", satuan: "kg" }],
  });
  const canCreateOrderBahan = can(user, "ppic:manage");
  const selectableMrpItems = mrpItems.filter((material) => material.materialId.trim().length > 0);

  const fetchOrderBahan = useCallback(async (cursor?: string, append = false) => {
    setOrderBahanLoading(true);
    setOrderBahanError("");
    try {
      const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
      const response = await fetch(`/api/backend/produksi/order-bahan${query}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || `Gagal mengambil Order Bahan (HTTP ${response.status})`);
      const page = result.data;
      const rawItems = Array.isArray(page?.items) ? page.items : Array.isArray(page) ? page : [];
      const mapped = rawItems.map(mapOrderBahanRecord).filter((entry: OrderBahanRecord | null): entry is OrderBahanRecord => entry !== null);
      setOrderBahanItems((previous) => append ? [...previous, ...mapped] : mapped);
      setOrderBahanTotal(Number(page?.total ?? mapped.length) || 0);
      setOrderBahanNextCursor(page?.nextCursor ? String(page.nextCursor) : null);
    } catch (error) {
      console.error("Fetch Order Bahan Error:", error);
      setOrderBahanError(error instanceof Error ? error.message : "Gagal memuat daftar Order Bahan.");
    } finally {
      setOrderBahanLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchOrderBahan();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchOrderBahan]);

  // Rencana Produksi (MPS) & BOM Aktif
  const [rencanaList, setRencanaList] = useState<RencanaProduksiRecord[]>([]);
  const [activeBoms, setActiveBoms] = useState<RencanaBomOption[]>([]);
  const [rencanaFormOpen, setRencanaFormOpen] = useState(false);
  const [rencanaSubmitting, setRencanaSubmitting] = useState(false);
  const [rencanaError, setRencanaError] = useState("");
  const [rencanaForm, setRencanaForm] = useState({
    id_bom: "",
    periode: localDateValue().slice(0, 7),
    target_produksi: "",
  });

  const fetchRencanaAndBoms = useCallback(async () => {
    try {
      const response = await fetch("/api/backend/produksi/rencana", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) return;
      const result = (await response.json()) as {
        data?: { items?: RencanaProduksiRecord[]; boms?: RencanaBomOption[] };
      };
      if (Array.isArray(result.data?.items)) {
        setRencanaList(result.data.items);
      }
      if (Array.isArray(result.data?.boms)) {
        setActiveBoms(result.data.boms);
      }
    } catch (error) {
      console.error("Fetch Rencana Produksi Error:", error);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        void fetchRencanaAndBoms();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchRencanaAndBoms]);

  function updateOrderBahanDetail(index: number, patch: Partial<(typeof orderBahanForm.details)[number]>) {
    setOrderBahanForm((current) => ({
      ...current,
      details: current.details.map((detail, detailIndex) => detailIndex === index ? { ...detail, ...patch } : detail),
    }));
  }


async function submitOrderBahan(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();

  if (!canCreateOrderBahan) return;

  if (mrpUsingFallback || selectableMrpItems.length === 0) {
    setOrderBahanSubmitError(
      "Data bahan MRP dari backend belum tersedia. Permintaan belum dapat dikirim."
    );
    return;
  }

  setOrderBahanSubmitError("");

  const details = orderBahanForm.details.map((detail) => {
    const bahanId = Number(detail.bahan_id);
    const jumlah = Number(detail.jumlah);

    const material = selectableMrpItems.find(
      (entry) => Number(entry.materialId) === bahanId
    );

    return {
      bahan_id: bahanId,
      jumlah,
      satuan: material?.unit ?? detail.satuan,
    };
  });

  if (
    details.length === 0 ||
    details.some(
      (detail) =>
        !Number.isInteger(detail.bahan_id) ||
        detail.bahan_id <= 0 ||
        !Number.isFinite(detail.jumlah) ||
        detail.jumlah <= 0
    )
  ) {
    setOrderBahanSubmitError(
      "Pilih bahan dan isi jumlah lebih besar dari 0 untuk setiap baris."
    );
    return;
  }

  setOrderBahanSubmitting(true);

  try {
    const payload = {
      tanggal_dibutuhkan: orderBahanForm.tanggal_dibutuhkan,
      no_perintah_produksi:
        orderBahanForm.no_perintah_produksi.trim() || null,
      departemen: orderBahanForm.departemen.trim() || "Produksi",
      alasan: orderBahanForm.alasan.trim() || null,
      prioritas: orderBahanForm.prioritas,
      details,
    };

    console.log("CREATE FPBB PAYLOAD:", payload);

    const response = await fetch(
      "/api/backend/produksi/order-bahan",
      {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      }
    );

    const responseText = await response.text();

    let result: {
      message?: string;
      data?: { no_permintaan?: string; nomor_fpbb?: string };
    } = {};

    try {
      result = responseText
        ? (JSON.parse(responseText) as {
            message?: string;
            data?: { no_permintaan?: string; nomor_fpbb?: string };
          })
        : {};
    } catch {
      throw new Error(
        `Response BE bukan JSON. HTTP ${response.status}: ${responseText}`
      );
    }

    if (!response.ok) {
      throw new Error(
        result.message ||
          `Gagal membuat Order Bahan (HTTP ${response.status})`
      );
    }

    setOrderBahanForm({
      tanggal_dibutuhkan: localDateValue(),
      no_perintah_produksi: "",
      departemen: "Produksi",
      alasan: "",
      prioritas: "Normal",
      details: [
        { bahan_id: "", jumlah: "", satuan: "kg" },
      ],
    });

    setOrderBahanFormOpen(false);

    await fetchOrderBahan();

    const created =
      result.data?.no_permintaan ??
      result.data?.nomor_fpbb;

    window.alert(
      created
        ? `Order Bahan berhasil dibuat. Nomor FPBB: ${created}`
        : "Order Bahan berhasil dibuat."
    );
  } catch (error) {
    console.error("Create Order Bahan Error:", error);

    setOrderBahanSubmitError(
      error instanceof Error
        ? error.message
        : "Terjadi kesalahan saat membuat Order Bahan."
    );
  } finally {
    setOrderBahanSubmitting(false);
  }
}


  const activeTabMeta =
    PRODUKSI_TABS.find((t) => t.key === activeTab) ?? PRODUKSI_TABS[0];

  function syncUrl(
    nextTab: ProduksiTab,
    nextSubView?: PlanningViewOption | GudangHppViewOption,
  ) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (nextTab === "ringkasan") {
      url.searchParams.delete("tab");
      url.searchParams.delete("view");
    } else {
      url.searchParams.set("tab", nextTab);
      if (nextSubView) {
        url.searchParams.set("view", nextSubView);
      } else {
        url.searchParams.delete("view");
      }
    }
    window.history.replaceState(null, "", url.toString());
  }

  function selectTab(next: ProduksiTab) {
    setActiveTab(next);
    if (next === "perencanaan") {
      syncUrl(next, planningView);
    } else if (next === "gudang-hpp") {
      syncUrl(next, gudangHppView);
    } else {
      syncUrl(next);
    }
  }

  function selectPlanningView(next: PlanningViewOption) {
    setPlanningView(next);
    syncUrl("perencanaan", next);
  }

  function selectGudangHppView(next: GudangHppViewOption) {
    setGudangHppView(next);
    syncUrl("gudang-hpp", next);
  }

  // Navigation helpers that open a specific Order or Batch drawer directly
  function openOrderRecord(
    orderNumber: string,
    switchTab: boolean = true,
  ): void {
    const found = orders.find((o) => o.number === orderNumber);
    if (switchTab) {
      setActiveTab("perencanaan");
      setPlanningView("orders");
      syncUrl("perencanaan", "orders");
    }
    if (found) {
      setSelectedOrderId(found.id);
    }
  }

  function openBatchRecord(
    batchNumber: string,
    destination: "batch" | "gudang" | "hpp" = "batch",
  ): void {
    const found = batches.find((b) => b.batchNumber === batchNumber);
    if (!found) return;
    if (destination === "batch") {
      setActiveTab("batch");
      syncUrl("batch");
      setSelectedBatchId(found.id);
    } else if (destination === "gudang") {
      setActiveTab("gudang-hpp");
      setGudangHppView("gudang");
      syncUrl("gudang-hpp", "gudang");
      setSelectedWarehouseBatchId(found.id);
    } else {
      setActiveTab("gudang-hpp");
      setGudangHppView("hpp");
      syncUrl("gudang-hpp", "hpp");
      setSelectedHppBatchId(found.id);
    }
  }

  // Workflow Mutations
  async function handleReviewMaterials(orderId: string, note: string) {
    const targetOrder = orders.find((order) => order.id === orderId);
    if (!targetOrder) {
      window.alert("Order tidak ditemukan di FE.");
      return;
    }

    try {
      const response = await fetch(
        `/api/backend/produksi/orders/${encodeURIComponent(orderId)}/review`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            planning_note: note,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || `Gagal meninjau bahan (HTTP ${response.status})`,
        );
      }

      const updatedOrder = result.data
        ? mapProductionOrderFromApi(result.data)
        : null;

      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId
            ? updatedOrder ?? {
                ...order,
                status: "Menunggu bahan (FPBB)",
                planningNote: note,
              }
            : order,
        ),
      );

      window.alert("Review kebutuhan bahan berhasil disimpan ke BE.");
    } catch (error) {
      console.error("Review Production Order Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat meninjau kebutuhan bahan.",
      );
    }
  }

  async function handleConfirmMaterials(orderId: string, note: string) {
    try {
      const response = await fetch(
        `/api/backend/produksi/orders/${encodeURIComponent(orderId)}/konfirmasi-bahan`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planning_note: note }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result.message || `Gagal konfirmasi bahan (HTTP ${response.status})`,
        );
      }
      const updatedOrder = result.data
        ? mapProductionOrderFromApi(result.data)
        : null;
      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId
            ? updatedOrder ?? {
                ...order,
                status: "Siap dirilis",
                planningNote: note || order.planningNote,
              }
            : order,
        ),
      );
      window.alert("Bahan dikonfirmasi tersedia. Order kini berstatus Siap dirilis.");
    } catch (error) {
      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mengonfirmasi bahan.",
      );
    }
  }

  async function handleCreateRencanaSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreateOrderBahan) return;
    const qty = Number(rencanaForm.target_produksi);
    if (!rencanaForm.id_bom || !rencanaForm.periode.trim() || !Number.isFinite(qty) || qty <= 0) {
      setRencanaError("Pilih BOM aktif, periode, dan target produksi (> 0).");
      return;
    }
    setRencanaSubmitting(true);
    setRencanaError("");
    try {
      const response = await fetch("/api/backend/produksi/rencana", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_bom: rencanaForm.id_bom,
          periode: rencanaForm.periode.trim(),
          target_produksi: qty,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Gagal membuat rencana produksi.");
      }
      setRencanaForm({ id_bom: "", periode: localDateValue().slice(0, 7), target_produksi: "" });
      setRencanaFormOpen(false);
      await fetchRencanaAndBoms();
    } catch (error) {
      setRencanaError(error instanceof Error ? error.message : "Gagal membuat rencana produksi.");
    } finally {
      setRencanaSubmitting(false);
    }
  }

  async function handleCreateOrderFromRencana(rencana: RencanaProduksiRecord) {
    if (!canCreateOrderBahan) return;
    try {
      const suffix = `${rencana.id_rencana}-${String(orders.length + 1).padStart(3, "0")}`;
      const idOrder = `PO-${localDateValue().replaceAll("-", "")}-${suffix}`;
      const response = await fetch("/api/backend/produksi/orders", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id_order: idOrder,
          id_rencana: rencana.id_rencana,
          tanggal_order: localDateValue(),
          target_quantity: rencana.target_produksi,
          status_order: "Kekurangan bahan",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Gagal membuat order produksi.");
      }
      const refreshRes = await fetch("/api/backend/produksi/orders", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (refreshRes.ok) {
        const refreshed = await refreshRes.json();
        if (Array.isArray(refreshed.data)) {
          setOrders(
            refreshed.data
              .map(mapProductionOrderFromApi)
              .filter((o: ProductionOrderRecord | null): o is ProductionOrderRecord => o !== null),
          );
        }
      }
      setPlanningView("orders");
      syncUrl("perencanaan", "orders");
      window.alert(`Production Order ${idOrder} berhasil dibuat.`);
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Gagal membuat order produksi.",
      );
    }
  }

  async function handleReleaseOrder(orderId: string) {
    const targetOrder = orders.find((order) => order.id === orderId);
    if (!targetOrder) return;

    try {
      const response = await fetch(
        `/api/backend/produksi/orders/${encodeURIComponent(orderId)}/rilis`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({}),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || `Gagal merilis order (HTTP ${response.status})`,
        );
      }

      const releasedOrder = result.data;

      if (!releasedOrder?.linked_batch_number) {
        throw new Error(
          "Order berhasil diproses, tetapi BE belum mengembalikan nomor batch.",
        );
      }

      setOrders((prev) =>
        prev.map((order) =>
          order.id === orderId
            ? {
                ...order,
                status:
                  releasedOrder.status_order ?? "Dirilis ke produksi",
                linkedBatchNumber: releasedOrder.linked_batch_number,
                planningNote:
                  releasedOrder.planning_note ?? order.planningNote,
              }
            : order,
        ),
      );

      // Nomor batch dan record batch hanya dibuat oleh BE. FE hanya mengambil ulang hasilnya.
      try {
        const batchResponse = await fetch("/api/backend/produksi/batches", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });
        if (batchResponse.ok) {
          const batchResult = await batchResponse.json();
          if (Array.isArray(batchResult.data)) {
            const mappedBatches = batchResult.data
              .map(mapProductionBatchFromApi)
              .filter((batch: ProductionBatchRecord | null): batch is ProductionBatchRecord => batch !== null);
            setBatches(mappedBatches);
            setBatchesUsingFallback(false);
          }
        }
      } catch (refreshError) {
        console.error("Refresh batches after order release failed:", refreshError);
      }

      window.alert(
        `Order berhasil dirilis dengan nomor batch ${releasedOrder.linked_batch_number}.`,
      );
    } catch (error) {
      console.error("Release Production Order Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat merilis order.",
      );
    }
  }

  async function handleRecordProductionResult(
    batchId: string,
    actualQty: number,
    rejectQty: number,
    processNote: string,
  ) {
    const target = batches.find((b) => b.id === batchId);

    if (!target) {
      window.alert("Batch tidak ditemukan.");
      return;
    }

    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/hasil`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            actual_qty: actualQty,
            reject_qty: rejectQty,
            process_note: processNote,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Gagal mencatat hasil produksi (HTTP ${response.status})`,
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Hasil produksi tersimpan, tetapi gagal memuat ulang data batch.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error("Format data batch dari BE tidak valid.");
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (batch: ProductionBatchRecord | null): batch is ProductionBatchRecord =>
            batch !== null,
        );

      setBatches(updatedBatches);

      window.alert("Hasil produksi berhasil dicatat.");
    } catch (error) {
      console.error("Record Production Result Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mencatat hasil produksi.",
      );
    }
  }

  async function handleReviewQcTests(batchId: string, qcNote: string) {
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/qc`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "review",
            qc_note: qcNote,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Gagal menyimpan tinjauan QC (HTTP ${response.status})`,
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Tinjauan QC tersimpan, tetapi gagal memuat ulang data batch.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error("Format data batch dari BE tidak valid.");
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (batch: ProductionBatchRecord | null): batch is ProductionBatchRecord =>
            batch !== null,
        )
        .map((batch: ProductionBatchRecord) =>
          batch.id === batchId ? { ...batch, nextAction: "RILIS_BATCH" as const } : batch,
        );

      setBatches(updatedBatches);

      window.alert("Catatan tinjauan QC berhasil disimpan. Status batch tetap Menunggu QC sampai QC memilih Rilis atau Tahan.");
    } catch (error) {
      console.error("Review QC Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan tinjauan QC.",
      );
    }
  }

  async function handleReleaseBatch(batchId: string) {
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/qc`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "rilis",
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Gagal merilis batch (HTTP ${response.status})`,
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Batch berhasil dirilis, tetapi gagal memuat ulang data.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error("Format data batch dari BE tidak valid.");
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (batch: ProductionBatchRecord | null): batch is ProductionBatchRecord =>
            batch !== null,
        );

      setBatches(updatedBatches);

      window.alert("Batch berhasil dirilis oleh QC.");
    } catch (error) {
      console.error("Release Batch Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat merilis batch.",
      );
    }
  }

  async function handleHoldBatch(batchId: string, holdReason: string) {
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/qc`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "tahan",
            hold_reason: holdReason,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Gagal menahan batch (HTTP ${response.status})`,
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Batch berhasil ditahan, tetapi gagal memuat ulang data.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error("Format data batch dari BE tidak valid.");
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (batch: ProductionBatchRecord | null): batch is ProductionBatchRecord =>
            batch !== null,
        );

      setBatches(updatedBatches);

      window.alert("Batch berhasil ditahan oleh QC.");
    } catch (error) {
      console.error("Hold Batch Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menahan batch.",
      );
    }
  }

  async function handleConfirmStorage(
    batchId: string,
    asrsLocation: string,
  ) {
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/gudang`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            asrs_location: asrsLocation,
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Gagal mengonfirmasi penyimpanan batch.",
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Penyimpanan berhasil, tetapi data batch gagal diperbarui. Silakan refresh halaman.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error(
          "Penyimpanan berhasil, tetapi format data batch dari BE tidak valid.",
        );
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (
            batch: ProductionBatchRecord | null,
          ): batch is ProductionBatchRecord => batch !== null,
        );

      setBatches(updatedBatches);

      window.alert("Konfirmasi penyimpanan batch berhasil.");
    } catch (error) {
      console.error("Confirm Storage Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat mengonfirmasi penyimpanan.",
      );
    }
  }

  async function handleSaveHppCosts(
    batchId: string,
    costs: { material_cost: number; labor_cost: number; overhead_cost: number },
  ) {
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/hpp/biaya`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(costs),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result.message || `Gagal menyimpan komponen biaya (HTTP ${response.status})`,
        );
      }
      const refreshResponse = await fetch("/api/backend/produksi/batches", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (refreshResponse.ok) {
        const refreshResult = await refreshResponse.json();
        if (Array.isArray(refreshResult.data)) {
          setBatches(
            refreshResult.data
              .map(mapProductionBatchFromApi)
              .filter((b: ProductionBatchRecord | null): b is ProductionBatchRecord => b !== null),
          );
        }
      }
      window.alert("Komponen biaya HPP berhasil disimpan ke backend.");
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : "Gagal menyimpan komponen biaya HPP.",
      );
    }
  }

  async function handleReviewHpp(
    batchId: string,
    controllerNote: string,
  ) {
    const targetBatch = batches.find((batch) => batch.id === batchId);
    if (!targetBatch || targetBatch.actualQty <= 0) {
      window.alert("HPP belum dapat ditinjau karena kuantitas aktual batch belum tercatat.");
      return;
    }
    try {
      const response = await fetch(
        `/api/backend/produksi/batches/${encodeURIComponent(batchId)}/hpp`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            controller_note:
              controllerNote ||
              "Perhitungan HPP dan alokasi biaya telah ditinjau serta disahkan oleh Akuntan Biaya / Financial Controller.",
          }),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Gagal melakukan review HPP (HTTP ${response.status})`,
        );
      }

      const refreshResponse = await fetch(
        "/api/backend/produksi/batches",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      if (!refreshResponse.ok) {
        throw new Error(
          "Review HPP berhasil, tetapi gagal memuat ulang data batch.",
        );
      }

      const refreshResult = await refreshResponse.json();

      if (!Array.isArray(refreshResult.data)) {
        throw new Error(
          "Review HPP berhasil, tetapi format data batch dari BE tidak valid.",
        );
      }

      const updatedBatches = refreshResult.data
        .map(mapProductionBatchFromApi)
        .filter(
          (
            batch: ProductionBatchRecord | null,
          ): batch is ProductionBatchRecord => batch !== null,
        );

      setBatches(updatedBatches);

      window.alert("Review HPP berhasil disimpan.");
    } catch (error) {
      console.error("Review HPP Error:", error);

      window.alert(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat melakukan review HPP.",
      );
    }
  }

  // Computed datasets & filtered lists
  const summaryDataset = buildLiveSummaryDataset(
    period,
    productFilter,
    orders,
    batches,
  );
  const productionTasks = buildLiveProductionTasks(orders, batches);

  const waitingQcBatchesForSummary = batches.filter(
    (b) =>
      b.status === "Menunggu QC" &&
      (productFilter === "ALL" || b.productId === productFilter),
  );

  const shortageOrders = orders.filter(
    (o) =>
      o.status === "Kekurangan bahan" || o.status === "Menunggu bahan (FPBB)",
  );
  const readyOrders = orders.filter((o) => o.status === "Siap dirilis");
  const waitingQcBatches = batches.filter((b) => b.status === "Menunggu QC");
  const readyStorageBatches = batches.filter(
    (b) =>
      b.qcReleaseState === "Dirilis QC" && b.storageState === "Siap disimpan",
  );
  const heldBatches = batches.filter((b) => b.status === "Ditahan");

  // Dynamic follow-ups for Ringkasan
  const summaryFollowUps = [
    ...shortageOrders.map((ord) => {
      const shortMat = ord.materials.find((m) => m.shortQty > 0);
      return {
        id: `fu-ord-${ord.id}`,
        title: `Kekurangan bahan pada order ${ord.productName}`,
        meta: shortMat
          ? `Kurang ${formatQuantityWithUnit(shortMat.shortQty, shortMat.unit)} ${shortMat.name}`
          : "Menunggu pemenuhan bahan baku",
        reference: ord.number,
        actionLabel: "Tinjau order",
        onClick: () => openOrderRecord(ord.number, true),
      };
    }),
    ...waitingQcBatches.map((b) => ({
      id: `fu-qc-${b.id}`,
      title: `Batch menunggu rilis QC (${b.productName})`,
      meta: `${formatQuantityWithUnit(b.actualQty, b.unit)} · ${
        b.nextAction === "TINJAU_UJI"
          ? "Menunggu tinjauan hasil uji lab"
          : "Siap keputusan rilis batch"
      }`,
      reference: b.batchNumber,
      actionLabel: "Buka batch QC",
      onClick: () => openBatchRecord(b.batchNumber, "batch"),
    })),
    ...readyStorageBatches.map((b) => ({
      id: `fu-wh-${b.id}`,
      title: `Batch rilis QC siap disimpan ke AS/RS`,
      meta: `${b.productName} · ${formatQuantityWithUnit(b.actualQty, b.unit)} menuju ${b.asrsLocation}`,
      reference: b.batchNumber,
      actionLabel: "Konfirmasi simpan",
      onClick: () => openBatchRecord(b.batchNumber, "gudang"),
    })),
  ];

  // Filtered Orders (Tab 2)
  const filteredOrders = orders.filter((ord) => {
    if (orderStatusFilter !== "ALL" && ord.status !== orderStatusFilter) {
      return false;
    }
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ord.number.toLowerCase().includes(q) ||
      ord.mpsCode.toLowerCase().includes(q) ||
      ord.productName.toLowerCase().includes(q) ||
      ord.productionLine.toLowerCase().includes(q)
    );
  });

  // Filtered Batches (Tab 3)
  const filteredBatches = batches.filter((b) => {
    if (batchStatusFilter !== "ALL" && b.status !== batchStatusFilter) {
      return false;
    }
    const q = batchSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.batchNumber.toLowerCase().includes(q) ||
      b.orderNumber.toLowerCase().includes(q) ||
      b.productName.toLowerCase().includes(q) ||
      b.productionLine.toLowerCase().includes(q)
    );
  });

  // Filtered Gudang Batches (Tab 4A)
  const filteredGudangBatches = batches.filter((b) => {
    if (gudangFilter !== "ALL" && b.storageState !== gudangFilter) {
      return false;
    }
    const q = gudangSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.batchNumber.toLowerCase().includes(q) ||
      b.productName.toLowerCase().includes(q) ||
      b.asrsLocation.toLowerCase().includes(q)
    );
  });

  // Filtered HPP Batches (Tab 4B)
  const filteredHppBatches = batches.filter((b) => {
    if (hppFilter !== "ALL" && b.hppAuditStatus !== hppFilter) {
      return false;
    }
    const q = hppSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      b.batchNumber.toLowerCase().includes(q) ||
      b.productName.toLowerCase().includes(q) ||
      b.hppJournalRef.toLowerCase().includes(q)
    );
  });

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) ?? null;
  const selectedBatch =
    batches.find((b) => b.id === selectedBatchId) ?? null;
  const selectedWarehouseBatch =
    batches.find((b) => b.id === selectedWarehouseBatchId) ?? null;
  const selectedHppBatch =
    batches.find((b) => b.id === selectedHppBatchId) ?? null;

  const attainmentPct =
    summaryDataset.targetTotal > 0
      ? ((summaryDataset.actualTotal / summaryDataset.targetTotal) * 100).toFixed(
          1,
        )
      : "0.0";

  return (
    <section className={styles.page}>
      <header className={foundationStyles.banner}>
        <h1>{activeTabMeta.bannerTitle}</h1>
      </header>

      <div
        className={styles.tabBar}
        role="tablist"
        aria-label="Submenu Siklus Produksi"
        onKeyDown={(e) => {
          if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
          e.preventDefault();
          const idx = PRODUKSI_TABS.findIndex((t) => t.key === activeTab);
          const next =
            PRODUKSI_TABS[
              (idx +
                (e.key === "ArrowRight" ? 1 : PRODUKSI_TABS.length - 1)) %
                PRODUKSI_TABS.length
            ];
          selectTab(next.key);
          document.getElementById(`produksi-tab-${next.key}`)?.focus();
        }}
      >
        {PRODUKSI_TABS.map((tab) => (
          <button
            key={tab.key}
            id={`produksi-tab-${tab.key}`}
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
        aria-labelledby={`produksi-tab-${activeTab}`}
        className={styles.page}
      >
        <nav
          aria-label="Alur Kerja Siklus Produksi"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: 8,
            padding: "10px 12px",
            background: "#f8fafc",
            border: "1px solid #dbe4f0",
            borderRadius: 12,
          }}
        >
          {[
            {
              step: "1. Rencana & Order",
              count: orders.filter((o) => o.status === "Kekurangan bahan" || o.status === "Siap dirilis").length,
              onClick: () => {
                setActiveTab("perencanaan");
                setPlanningView("orders");
                syncUrl("perencanaan", "orders");
              },
              active: activeTab === "perencanaan" && planningView !== "mrp",
            },
            {
              step: "2. Bahan (MRP/FPBB)",
              count: orders.filter((o) => o.status === "Menunggu bahan (FPBB)").length,
              onClick: () => {
                setActiveTab("perencanaan");
                setPlanningView("mrp");
                syncUrl("perencanaan", "mrp");
              },
              active: activeTab === "perencanaan" && planningView === "mrp",
            },
            {
              step: "3. Eksekusi Batch",
              count: batches.filter((b) => b.status === "Dalam Proses").length,
              onClick: () => {
                setActiveTab("batch");
                syncUrl("batch");
              },
              active: activeTab === "batch",
            },
            {
              step: "4. QC Release",
              count: batches.filter((b) => b.status === "Menunggu QC" || b.status === "Ditahan").length,
              onClick: () => {
                setActiveTab("batch");
                syncUrl("batch");
              },
              active: false,
            },
            {
              step: "5. Gudang AS/RS",
              count: batches.filter((b) => b.storageState === "Siap disimpan").length,
              onClick: () => {
                setActiveTab("gudang-hpp");
                setGudangHppView("gudang");
                syncUrl("gudang-hpp", "gudang");
              },
              active: activeTab === "gudang-hpp" && gudangHppView === "gudang",
            },
            {
              step: "6. Biaya & HPP",
              count: batches.filter((b) => b.hppAuditStatus === "Perlu tinjauan HPP").length,
              onClick: () => {
                setActiveTab("gudang-hpp");
                setGudangHppView("hpp");
                syncUrl("gudang-hpp", "hpp");
              },
              active: activeTab === "gudang-hpp" && gudangHppView === "hpp",
            },
          ].map((item) => (
            <button
              key={item.step}
              type="button"
              onClick={item.onClick}
              style={{
                textAlign: "left",
                padding: "8px 10px",
                borderRadius: 8,
                border: item.active ? "1px solid #1d4ed8" : "1px solid #e2e8f0",
                background: item.active ? "#eff6ff" : "#ffffff",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: item.active ? "#1d4ed8" : "#1e293b" }}>
                {item.step}
              </span>
              <span style={{ fontSize: 11, color: "#64748b" }}>
                {item.count} antrean aktif
              </span>
            </button>
          ))}
        </nav>
        {/* ================= TAB 1: RINGKASAN ================= */}
        {activeTab === "ringkasan" && (
          <>
            <div className={styles.filterBar}>
              <span className={styles.unitBadge}>
                Satuan kuantitas: Karton (Aseptik)
              </span>
              <div className={styles.filterGroup}>
                <label
                  htmlFor="produksi-product-filter"
                  className={styles.filterLabel}
                >
                  Produk
                </label>
                <div className={styles.selectControl}>
                  <select
                    id="produksi-product-filter"
                    value={productFilter}
                    onChange={(e) =>
                      setProductFilter(e.target.value as ProductFilterOption)
                    }
                  >
                    <option value="ALL">Semua produk</option>
                    {PRODUCT_CATALOG.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label
                  htmlFor="produksi-period-filter"
                  className={styles.filterLabel}
                >
                  Periode
                </label>
                <div className={styles.selectControl}>
                  <select
                    id="produksi-period-filter"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as PeriodOption)}
                  >
                    <option value="30d">30 hari terakhir</option>
                    <option value="7d">7 hari terakhir</option>
                    <option value="90d">90 hari terakhir</option>
                  </select>
                </div>
              </div>
            </div>

            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Target Produksi</span>
                <strong className={styles.kpiValue}>
                  {formatQuantityWithUnit(
                    summaryDataset.targetTotal,
                    summaryDataset.unit,
                  )}
                </strong>
                <span className={styles.kpiSub}>
                  {summaryDataset.productLabel} · {summaryDataset.periodLabel}
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Realisasi Produksi</span>
                <strong className={styles.kpiValue}>
                  {formatQuantityWithUnit(
                    summaryDataset.actualTotal,
                    summaryDataset.unit,
                  )}
                </strong>
                <span className={styles.kpiSub}>
                  Pencapaian {attainmentPct}% dari target ({summaryDataset.unit})
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>
                  Batch Menunggu Rilis QC
                </span>
                <strong className={styles.kpiValue}>
                  {waitingQcBatchesForSummary.length} batch
                </strong>
                <span className={styles.kpiSub}>
                  {formatQuantityWithUnit(
                    waitingQcBatchesForSummary.reduce(
                      (acc, b) => acc + b.actualQty,
                      0,
                    ),
                    "karton",
                  )}{" "}
                  menunggu verifikasi mutu
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleGroup}>
                    <h2 className={styles.cardTitle}>
                      Target vs Realisasi Produksi
                    </h2>
                    <span className={styles.unitBadge}>
                      Satuan: {summaryDataset.unit}
                    </span>
                  </div>
                  <span className={`${styles.pill} ${styles.pillInfo}`}>
                    Realisasi {attainmentPct}%
                  </span>
                </div>
                <TargetVsRealisasiChart dataset={summaryDataset} />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>Perlu Ditindaklanjuti</h2>
                  <span className={styles.unitBadge}>
                    {summaryFollowUps.length} item
                  </span>
                </div>
                {summaryFollowUps.length === 0 ? (
                  <p className={styles.emptyRow}>
                    Seluruh order dan batch produksi telah ditindaklanjuti.
                  </p>
                ) : (
                  <ul className={styles.followUpList}>
                    {summaryFollowUps.map((item) => (
                      <li className={styles.followUpItem} key={item.id}>
                        <div className={styles.followUpMain}>
                          <span className={styles.followUpTitle}>
                            {item.title}
                          </span>
                          <span className={styles.followUpMeta}>
                            {item.meta}
                          </span>
                        </div>
                        <div className={styles.followUpRight}>
                          <button
                            type="button"
                            className={styles.codeLink}
                            onClick={item.onClick}
                          >
                            {item.reference}
                          </button>
                          <button
                            type="button"
                            className={styles.textLink}
                            onClick={item.onClick}
                          >
                            {item.actionLabel}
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
                <h2 className={styles.cardTitle}>Antrean Tugas Hari Ini</h2>
                <span className={styles.unitBadge}>
                  Klik nomor referensi atau aksi untuk membuka dokumen
                </span>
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
                    {productionTasks.length === 0 ? (
                      <tr><td colSpan={5} className={styles.emptyRow}>Belum ada tugas yang perlu ditindaklanjuti dari data backend.</td></tr>
                    ) : productionTasks.map((task) => {
                      const handleTaskOpen = () => {
                        if (task.referenceType === "order") {
                          openOrderRecord(task.reference, true);
                        } else if (task.targetSubView === "gudang") {
                          openBatchRecord(task.reference, "gudang");
                        } else if (task.targetSubView === "hpp") {
                          openBatchRecord(task.reference, "hpp");
                        } else {
                          openBatchRecord(task.reference, "batch");
                        }
                      };
                      return (
                        <tr key={task.id}>
                          <td>
                            <strong>{task.task}</strong>
                            <span className={styles.cellSub}>
                              {task.ownerRole}
                            </span>
                          </td>
                          <td className={styles.tabular}>
                            <button
                              type="button"
                              className={styles.codeLink}
                              onClick={handleTaskOpen}
                            >
                              {task.reference}
                            </button>
                          </td>
                          <td>{task.stage}</td>
                          <td>
                            <TaskStatusPill status={task.status} />
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.textLink}
                              onClick={handleTaskOpen}
                            >
                              {task.actionLabel}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {/* ================= TAB 2: PERENCANAAN ================= */}
        {activeTab === "perencanaan" && (
          <>
            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>
                  Jadwal Order Produksi (MPS)
                </span>
                <strong className={styles.kpiValue}>
                  {orders.length} order
                </strong>
                <span className={styles.kpiSub}>
                  Total rencana:{" "}
                  {formatQuantityWithUnit(
                    orders.reduce((acc, o) => acc + o.plannedQty, 0),
                    "karton",
                  )}
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>
                  Order Siap Dirilis (Bahan Lengkap)
                </span>
                <strong className={styles.kpiValue}>
                  {readyOrders.length} order
                </strong>
                <span className={styles.kpiSub}>
                  {
                    orders.filter((o) => o.status === "Dirilis ke produksi")
                      .length
                  }{" "}
                  order telah berjalan di lini UHT
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>
                  Order Kekurangan Bahan (MRP)
                </span>
                <strong className={styles.kpiValue}>
                  {shortageOrders.length} order
                </strong>
                <span className={styles.kpiSub}>
                  Perlu tinjauan kebutuhan bahan & FPBB
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Kesiapan Bahan (Ringkasan MRP)
                  </h2>
                  <span className={styles.unitBadge}>Gudang: Bandung RM</span>
                </div>
                <MaterialReadinessPanel
                  items={mrpItems}
                  onSelectOrder={(orderNumber) =>
                    openOrderRecord(orderNumber, false)
                  }
                />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Prioritas Tindak Lanjut PPIC
                  </h2>
                </div>
                <ul className={styles.followUpList}>
                  {orders
                    .filter((o) => o.status !== "Dirilis ke produksi")
                    .map((ord) => (
                      <li className={styles.followUpItem} key={ord.id}>
                        <div className={styles.followUpMain}>
                          <span className={styles.followUpTitle}>
                            {ord.productName} ({formatNumberId(ord.plannedQty)}{" "}
                            {ord.unit})
                          </span>
                          <span className={styles.followUpMeta}>
                            {ord.scheduleDateLabel} · {ord.productionLine}
                          </span>
                          <div>
                            <OrderStatusPill status={ord.status} />
                          </div>
                        </div>
                        <div className={styles.followUpRight}>
                          <button
                            type="button"
                            className={styles.codeLink}
                            onClick={() => setSelectedOrderId(ord.id)}
                          >
                            {ord.number}
                          </button>
                          <button
                            type="button"
                            className={styles.textLink}
                            onClick={() => setSelectedOrderId(ord.id)}
                          >
                            {actionLabelForOrder(ord.status)}
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              </section>
            </div>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitleGroup}>
                  <h2 className={styles.cardTitle}>
                    Jadwal MPS, Kebutuhan MRP, dan Order Produksi
                  </h2>
                </div>

                <div
                  className={styles.viewSwitcher}
                  role="group"
                  aria-label="Pemilih tampilan perencanaan"
                >
                  <button
                    type="button"
                    className={styles.viewSwitchBtn}
                    aria-pressed={planningView === "orders"}
                    onClick={() => selectPlanningView("orders")}
                  >
                    Order Produksi
                    <span className={styles.viewCount}>{orders.length}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.viewSwitchBtn}
                    aria-pressed={planningView === "mps"}
                    onClick={() => selectPlanningView("mps")}
                  >
                    Jadwal Produksi (MPS)
                    <span className={styles.viewCount}>{orders.length}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.viewSwitchBtn}
                    aria-pressed={planningView === "mrp"}
                    onClick={() => selectPlanningView("mrp")}
                  >
                    Kebutuhan Bahan (MRP)
                    <span className={styles.viewCount}>{mrpItems.length}</span>
                  </button>
                </div>
              </div>

              {planningView !== "mrp" && (
                <div className={styles.toolbar} style={{ marginBottom: 14 }}>
                  <label className={styles.searchBox}>
                    <Search aria-hidden />
                    <span className="sr-only">
                      Cari nomor order, kode MPS, produk, atau lini
                    </span>
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Cari nomor order, kode MPS, produk, atau lini"
                    />
                  </label>
                  <div className={styles.selectControl}>
                    <label htmlFor="plan-status-filter" className="sr-only">
                      Filter status order produksi
                    </label>
                    <select
                      id="plan-status-filter"
                      value={orderStatusFilter}
                      onChange={(e) =>
                        setOrderStatusFilter(
                          e.target.value as "ALL" | ProductionOrderStatus,
                        )
                      }
                    >
                      <option value="ALL">Semua status order</option>
                      <option value="Kekurangan bahan">Kekurangan bahan</option>
                      <option value="Menunggu bahan (FPBB)">
                        Menunggu bahan (FPBB)
                      </option>
                      <option value="Siap dirilis">Siap dirilis</option>
                      <option value="Dirilis ke produksi">
                        Dirilis ke produksi
                      </option>
                    </select>
                  </div>
                </div>
              )}

              {planningView === "orders" && (
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Tabel Order Produksi"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">No. Order</th>
                        <th scope="col">Produk</th>
                        <th scope="col">Jadwal & Lini</th>
                        <th scope="col">Kuantitas Rencana</th>
                        <th scope="col">Kesiapan Bahan</th>
                        <th scope="col">Status</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={7} className={styles.emptyRow}>
                            Tidak ada Order Produksi yang cocok dengan filter.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const shortItem = ord.materials.find(
                            (m) => m.shortQty > 0,
                          );
                          return (
                            <tr key={ord.id}>
                              <td className={styles.tabular}>
                                <button
                                  type="button"
                                  className={styles.codeLink}
                                  onClick={() => setSelectedOrderId(ord.id)}
                                >
                                  {ord.number}
                                </button>
                                <span className={styles.cellSub}>
                                  {ord.mpsCode}
                                </span>
                              </td>
                              <td>{ord.productName}</td>
                              <td>
                                {ord.scheduleDateLabel}
                                <span className={styles.cellSub}>
                                  {ord.productionLine} · {ord.shiftLabel}
                                </span>
                              </td>
                              <td className={styles.tabular}>
                                {formatQuantityWithUnit(
                                  ord.plannedQty,
                                  ord.unit,
                                )}
                              </td>
                              <td>
                                {shortItem ? (
                                  <span style={{ color: "#9e1c2e" }}>
                                    Kurang{" "}
                                    {formatQuantityWithUnit(
                                      shortItem.shortQty,
                                      shortItem.unit,
                                    )}{" "}
                                    {shortItem.code}
                                  </span>
                                ) : (
                                  <span style={{ color: "#0d663f" }}>
                                    Lengkap ({ord.materials.length} bahan)
                                  </span>
                                )}
                              </td>
                              <td>
                                <OrderStatusPill status={ord.status} />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className={styles.textLink}
                                  onClick={() => setSelectedOrderId(ord.id)}
                                >
                                  {actionLabelForOrder(ord.status)}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {planningView === "mps" && (
                <>
                  {canCreateOrderBahan && (
                    <div style={{ marginBottom: 14, padding: 12, border: "1px solid #dbe4f0", borderRadius: 10, background: "#f8fafc" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                        <div>
                          <strong style={{ fontSize: 13.5 }}>Rencana Produksi (MPS) dari BOM Aktif ({rencanaList.length})</strong>
                          <p style={{ margin: "2px 0 0", fontSize: 12, color: "#475569" }}>
                            Buat rencana produksi terlebih dahulu, lalu terbitkan Production Order ke tahap cek bahan.
                          </p>
                        </div>
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={() => {
                            setRencanaError("");
                            setRencanaFormOpen((v) => !v);
                          }}
                        >
                          {rencanaFormOpen ? "Tutup Form MPS" : "Buat Rencana Produksi"}
                        </button>
                      </div>

                      {rencanaFormOpen && (
                        <form onSubmit={handleCreateRencanaSubmit} style={{ marginTop: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, alignItems: "end" }}>
                          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                            BOM Produk Aktif
                            <select
                              value={rencanaForm.id_bom}
                              onChange={(e) => setRencanaForm((p) => ({ ...p, id_bom: e.target.value }))}
                              required
                            >
                              <option value="">Pilih BOM aktif</option>
                              {activeBoms.map((b) => (
                                <option key={b.id_bom} value={b.id_bom}>
                                  {b.id_bom} · {b.products?.product_name ?? "Produk"} (v{b.versi})
                                </option>
                              ))}
                            </select>
                          </label>
                          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                            Periode (YYYY-MM)
                            <input
                              type="text"
                              value={rencanaForm.periode}
                              onChange={(e) => setRencanaForm((p) => ({ ...p, periode: e.target.value }))}
                              placeholder="2026-12"
                              required
                            />
                          </label>
                          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                            Target Produksi (Karton)
                            <input
                              type="number"
                              min={1}
                              value={rencanaForm.target_produksi}
                              onChange={(e) => setRencanaForm((p) => ({ ...p, target_produksi: e.target.value }))}
                              placeholder="1000"
                              required
                            />
                          </label>
                          <button type="submit" className={styles.primaryButton} disabled={rencanaSubmitting}>
                            {rencanaSubmitting ? "Menyimpan..." : "Simpan Rencana"}
                          </button>
                          {rencanaError && <p style={{ gridColumn: "1 / -1", color: "#b91c1c", fontSize: 12, margin: 0 }}>{rencanaError}</p>}
                        </form>
                      )}

                      {rencanaList.length > 0 && (
                        <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {rencanaList.slice(0, 6).map((ren) => (
                            <div key={ren.id_rencana} style={{ padding: "8px 10px", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, fontSize: 12, display: "flex", alignItems: "center", gap: 10 }}>
                              <span>
                                <strong>#{ren.id_rencana}</strong> · {ren.bom?.products?.product_name ?? ren.id_bom} ({ren.periode}) · {formatQuantityWithUnit(ren.target_produksi, "karton")}
                              </span>
                              <button
                                type="button"
                                className={styles.textLink}
                                onClick={() => void handleCreateOrderFromRencana(ren)}
                              >
                                + Buat Order
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div
                    className={styles.tableWrap}
                    role="region"
                    tabIndex={0}
                    aria-label="Tabel Jadwal Induk Produksi (MPS)"
                  >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Kode MPS</th>
                        <th scope="col">Tanggal & Shift</th>
                        <th scope="col">Lini Produksi</th>
                        <th scope="col">Produk</th>
                        <th scope="col">Target MPS</th>
                        <th scope="col">Order Produksi</th>
                        <th scope="col">Status</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={8} className={styles.emptyRow}>
                            Tidak ada jadwal MPS yang cocok dengan pencarian.
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => (
                          <tr key={`mps-${ord.id}`}>
                            <td className={styles.tabular}>
                              <strong>{ord.mpsCode}</strong>
                            </td>
                            <td>
                              {ord.scheduleDateLabel}
                              <span className={styles.cellSub}>
                                {ord.shiftLabel}
                              </span>
                            </td>
                            <td>{ord.productionLine}</td>
                            <td>{ord.productName}</td>
                            <td className={styles.tabular}>
                              {formatQuantityWithUnit(ord.plannedQty, ord.unit)}
                            </td>
                            <td className={styles.tabular}>
                              <button
                                type="button"
                                className={styles.codeLink}
                                onClick={() => setSelectedOrderId(ord.id)}
                              >
                                {ord.number}
                              </button>
                            </td>
                            <td>
                              <OrderStatusPill status={ord.status} />
                            </td>
                            <td>
                              <button
                                type="button"
                                className={styles.textLink}
                                onClick={() => setSelectedOrderId(ord.id)}
                              >
                                {actionLabelForOrder(ord.status)}
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  </div>
                </>
              )}

              {planningView === "mrp" && (
                <div
                  className={styles.tableWrap}
                  role="region"
                  tabIndex={0}
                  aria-label="Tabel Kebutuhan Bahan Baku (MRP)"
                >
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Kode & Bahan Baku</th>
                        <th scope="col">Kebutuhan Total</th>
                        <th scope="col">Stok Tersedia</th>
                        <th scope="col">Kekurangan (Shortage)</th>
                        <th scope="col">Order Terkait</th>
                        <th scope="col">Status MRP</th>
                        <th scope="col">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mrpItems.map((item) => {
                        const primaryOrderNo = item.affectedOrderNumbers[0];
                        return (
                          <tr key={item.id}>
                            <td>
                              <strong>
                                {item.code} · {item.name}
                              </strong>
                              <span className={styles.cellSub}>
                                Gudang: {item.warehouseName}
                              </span>
                            </td>
                            <td className={styles.tabular}>
                              {formatQuantityWithUnit(
                                item.requiredTotal,
                                item.unit,
                              )}
                            </td>
                            <td className={styles.tabular}>
                              {formatQuantityWithUnit(
                                item.availableStock,
                                item.unit,
                              )}
                            </td>
                            <td className={styles.tabular}>
                              {item.shortageQty > 0 ? (
                                <strong style={{ color: "#9e1c2e" }}>
                                  {formatQuantityWithUnit(
                                    item.shortageQty,
                                    item.unit,
                                  )}
                                </strong>
                              ) : (
                                `0 ${item.unit}`
                              )}
                            </td>
                            <td>
                              <div
                                style={{
                                  display: "flex",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                {item.affectedOrderNumbers.map((ordNo) => (
                                  <button
                                    key={ordNo}
                                    type="button"
                                    className={styles.codeLink}
                                    onClick={() =>
                                      openOrderRecord(ordNo, false)
                                    }
                                  >
                                    {ordNo}
                                  </button>
                                ))}
                              </div>
                            </td>
                            <td>
                              <span
                                className={`${styles.pill} ${
                                  item.status === "Tersedia lengkap"
                                    ? styles.pillSuccess
                                    : item.status === "FPBB diajukan"
                                      ? styles.pillWarning
                                      : styles.pillDanger
                                }`}
                              >
                                {item.status}
                              </span>
                            </td>
                            <td>
                              {primaryOrderNo ? (
                                <button
                                  type="button"
                                  className={styles.textLink}
                                  onClick={() =>
                                    openOrderRecord(primaryOrderNo, false)
                                  }
                                >
                                  {item.shortageQty > 0
                                    ? "Tinjau Kebutuhan Bahan"
                                    : "Lihat order"}
                                </button>
                              ) : (
                                <span className={styles.mutedAction}>—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <div className={styles.cardTitleGroup}>
                  <h2 className={styles.cardTitle}>Order Bahan / FPBB</h2>
                  <span className={styles.unitBadge}>{orderBahanTotal} permintaan</span>
                </div>
                {canCreateOrderBahan && (
                  <button type="button" className={styles.primaryButton} disabled={mrpUsingFallback || selectableMrpItems.length === 0} title={mrpUsingFallback ? "Menunggu data bahan dari backend MRP" : undefined} onClick={() => { setOrderBahanSubmitError(""); setOrderBahanFormOpen((open) => !open); }}>
                    {orderBahanFormOpen ? "Tutup Form" : "Buat Order Bahan"}
                  </button>
                )}
              </div>

              {orderBahanFormOpen && canCreateOrderBahan && (
                <form className={styles.orderBahanSection} onSubmit={submitOrderBahan}>
                  <div className={styles.orderBahanFormCard}>
                    <div className={styles.orderBahanFormGrid}>
                      <label className={styles.orderBahanField}>Tanggal Dibutuhkan
                        <input type="date" required value={orderBahanForm.tanggal_dibutuhkan} onChange={(event) => setOrderBahanForm((current) => ({ ...current, tanggal_dibutuhkan: event.target.value }))} />
                      </label>
                      <label className={styles.orderBahanField}>No. Perintah Produksi
                        <input required value={orderBahanForm.no_perintah_produksi} onChange={(event) => setOrderBahanForm((current) => ({ ...current, no_perintah_produksi: event.target.value }))} placeholder="Contoh: PRD-2612-001" />
                      </label>
                      <label className={styles.orderBahanField}>Departemen
                        <input required value={orderBahanForm.departemen} onChange={(event) => setOrderBahanForm((current) => ({ ...current, departemen: event.target.value }))} />
                      </label>
                      <label className={styles.orderBahanField}>Prioritas
                        <input required value={orderBahanForm.prioritas} onChange={(event) => setOrderBahanForm((current) => ({ ...current, prioritas: event.target.value }))} placeholder="Contoh: Normal" />
                      </label>
                      <label className={`${styles.orderBahanField} ${styles.orderBahanWide}`}>Alasan Permintaan
                        <textarea required rows={2} value={orderBahanForm.alasan} onChange={(event) => setOrderBahanForm((current) => ({ ...current, alasan: event.target.value }))} placeholder="Jelaskan kebutuhan bahan untuk produksi" />
                      </label>
                    </div>
                    <div className={styles.orderBahanDetailHeader}>
                      <strong>Rincian Bahan</strong>
                      <button type="button" className={styles.secondaryButton} onClick={() => setOrderBahanForm((current) => ({ ...current, details: [...current.details, { bahan_id: "", jumlah: "", satuan: "kg" }] }))}>Tambah Bahan</button>
                    </div>
                    {(mrpUsingFallback || selectableMrpItems.length === 0) && <p className={styles.orderBahanError}>Data bahan MRP dari backend belum tersedia. Pembuatan dinonaktifkan agar ID bahan contoh tidak terkirim.</p>}
                    <div className={styles.orderBahanDetailList}>
                      {orderBahanForm.details.map((detail, index) => {
                        const selectedMaterial = mrpItems.find((material) => material.materialId === detail.bahan_id);
                        return (
                          <div className={styles.orderBahanDetailRow} key={`order-bahan-detail-${index}`}>
                            <label className={styles.orderBahanField}>Bahan
                              <select required value={detail.bahan_id} onChange={(event) => {
                                const material = mrpItems.find((entry) => entry.materialId === event.target.value);
                                updateOrderBahanDetail(index, { bahan_id: event.target.value, satuan: material?.unit ?? "kg" });
                              }}>
                                <option value="">Pilih bahan dari MRP</option>
                                {selectableMrpItems.map((material) => <option key={material.materialId} value={material.materialId}>{material.code} · {material.name}</option>)}
                              </select>
                            </label>
                            <label className={styles.orderBahanField}>Jumlah
                              <input type="number" min="0.01" step="any" required value={detail.jumlah} onChange={(event) => updateOrderBahanDetail(index, { jumlah: event.target.value })} placeholder="0" />
                            </label>
                            <div className={styles.orderBahanUnit}>Satuan<strong>{selectedMaterial?.unit ?? detail.satuan}</strong></div>
                            <button type="button" className={styles.dangerButton} disabled={orderBahanForm.details.length === 1} onClick={() => setOrderBahanForm((current) => ({ ...current, details: current.details.filter((_, detailIndex) => detailIndex !== index) }))}>Hapus</button>
                          </div>
                        );
                      })}
                    </div>
                    {orderBahanSubmitError && <p className={styles.orderBahanError} role="alert">{orderBahanSubmitError}</p>}
                    <div className={styles.drawerActions}>
                      <button type="button" className={styles.secondaryButton} onClick={() => setOrderBahanFormOpen(false)}>Batal</button>
                      <button type="submit" className={styles.primaryButton} disabled={orderBahanSubmitting || mrpUsingFallback || selectableMrpItems.length === 0}>{orderBahanSubmitting ? "Menyimpan..." : "Kirim Permintaan"}</button>
                    </div>
                  </div>
                </form>
              )}

              {orderBahanError && <p className={styles.orderBahanError} role="alert">{orderBahanError}</p>}
              <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Daftar Order Bahan dan FPBB">
                <table>
                  <thead><tr><th>No. FPBB</th><th>Tanggal Dibutuhkan</th><th>No. Perintah Produksi</th><th>Departemen</th><th>Rincian</th><th>Prioritas</th><th>Status</th></tr></thead>
                  <tbody>
                    {orderBahanItems.length === 0 ? (
                      <tr><td colSpan={7} className={styles.emptyRow}>{orderBahanLoading ? "Memuat daftar Order Bahan..." : "Belum ada permintaan bahan."}</td></tr>
                    ) : orderBahanItems.map((request) => (
                      <tr key={request.id}>
                        <td className={styles.tabular}><strong>{request.noPermintaan}</strong></td>
                        <td>{request.tanggalDibutuhkan}</td>
                        <td>{request.noPerintahProduksi}</td>
                        <td>{request.departemen}</td>
                        <td>{request.details.length ? request.details.map((detail, index) => <span className={styles.cellSub} key={`${request.id}-${index}`}>{detail.nama_bahan || detail.bahan_id}: {formatNumberId(detail.jumlah)} {detail.satuan}</span>) : "-"}</td>
                        <td>{request.prioritas}</td>
                        <td><span className={`${styles.pill} ${request.status === "Disetujui" || request.status === "Selesai" ? styles.pillSuccess : request.status.toLowerCase().includes("tolak") ? styles.pillDanger : styles.pillWarning}`}>{request.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {orderBahanNextCursor && <div className={styles.drawerActions}><button type="button" className={styles.secondaryButton} disabled={orderBahanLoading} onClick={() => void fetchOrderBahan(orderBahanNextCursor, true)}>{orderBahanLoading ? "Memuat..." : "Muat Lebih Banyak"}</button></div>}
            </section>
          </>
        )}

        {/* ================= TAB 3: BATCH PRODUKSI ================= */}
        {activeTab === "batch" && (
          <>
            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Dalam Proses</span>
                <strong className={styles.kpiValue}>
                  {batches.filter((b) => b.status === "Dalam Proses").length}
                </strong>
                <span className={styles.kpiSub}>
                  Pengolahan UHT & pengemasan aseptik aktif
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Menunggu QC</span>
                <strong className={styles.kpiValue}>
                  {batches.filter((b) => b.status === "Menunggu QC").length}
                </strong>
                <span className={styles.kpiSub}>
                  Menunggu tinjauan hasil uji atau rilis batch
                </span>
              </article>

              <article className={styles.kpiCard}>
                <span className={styles.kpiLabel}>Ditahan</span>
                <strong className={styles.kpiValue}>
                  {batches.filter((b) => b.status === "Ditahan").length}
                </strong>
                <span className={styles.kpiSub}>
                  Dikarantina oleh QC karena deviasi mutu
                </span>
              </article>
            </div>

            <div className={styles.splitGrid}>
              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Ringkasan Status Batch & Tahapan Produksi
                  </h2>
                </div>
                <BatchStageBreakdownVisual batches={batches} />
              </section>

              <section className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    Perhatian QC & Penahanan Batch
                  </h2>
                </div>
                <div className={styles.drawerStack}>
                  {heldBatches.map((hb) => (
                    <div className={styles.holdAlertBox} key={hb.id}>
                      <div className={styles.holdAlertHeader}>
                        <span className={styles.holdAlertTitle}>
                          <AlertTriangle
                            size={15}
                            style={{
                              display: "inline",
                              verticalAlign: "text-bottom",
                              marginRight: 5,
                            }}
                            aria-hidden
                          />
                          QC Hold: {hb.batchNumber} ({hb.productName})
                        </span>
                        <button
                          type="button"
                          className={styles.codeLink}
                          onClick={() => setSelectedBatchId(hb.id)}
                        >
                          Buka detail hold
                        </button>
                      </div>
                      <p className={styles.holdAlertBody}>
                        {hb.holdReason ??
                          "Batch ditahan untuk pemeriksaan lebih lanjut."}
                      </p>
                    </div>
                  ))}

                  <ul className={styles.followUpList}>
                    {waitingQcBatches.map((wb) => (
                      <li className={styles.followUpItem} key={wb.id}>
                        <div className={styles.followUpMain}>
                          <span className={styles.followUpTitle}>
                            {wb.batchNumber} · {wb.productName}
                          </span>
                          <span className={styles.followUpMeta}>
                            {wb.productionLine} ·{" "}
                            {formatQuantityWithUnit(wb.actualQty, wb.unit)}
                          </span>
                        </div>
                        <div className={styles.followUpRight}>
                          <button
                            type="button"
                            className={styles.textLink}
                            onClick={() => setSelectedBatchId(wb.id)}
                          >
                            {actionLabelForBatch(wb)}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </div>

            <section className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>Daftar Batch Produksi</h2>
                <div className={styles.headerControls}>
                  <label className={styles.searchBox}>
                    <Search aria-hidden />
                    <span className="sr-only">
                      Cari nomor batch, produk, atau lini produksi
                    </span>
                    <input
                      type="search"
                      value={batchSearch}
                      onChange={(e) => setBatchSearch(e.target.value)}
                      placeholder="Cari nomor batch, produk, atau lini"
                    />
                  </label>
                  <div className={styles.selectControl}>
                    <label htmlFor="batch-status-filter" className="sr-only">
                      Filter status batch
                    </label>
                    <select
                      id="batch-status-filter"
                      value={batchStatusFilter}
                      onChange={(e) =>
                        setBatchStatusFilter(
                          e.target.value as "ALL" | BatchStatus,
                        )
                      }
                    >
                      <option value="ALL">Semua status</option>
                      <option value="Dalam Proses">Dalam Proses</option>
                      <option value="Menunggu QC">Menunggu QC</option>
                      <option value="Ditahan">Ditahan</option>
                      <option value="Dirilis QC">Dirilis QC</option>
                    </select>
                  </div>
                </div>
              </div>

              <div
                className={styles.tableWrap}
                role="region"
                tabIndex={0}
                aria-label="Daftar Batch Produksi"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">No. Batch</th>
                      <th scope="col">Produk</th>
                      <th scope="col">Lini Produksi</th>
                      <th scope="col">Tanggal</th>
                      <th scope="col">Status</th>
                      <th scope="col">Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBatches.length === 0 ? (
                      <tr>
                        <td colSpan={6} className={styles.emptyRow}>
                          Tidak ada batch produksi yang cocok dengan pencarian
                          atau filter.
                        </td>
                      </tr>
                    ) : (
                      filteredBatches.map((batch) => (
                        <tr
                          key={batch.id}
                          className={
                            batch.status === "Ditahan"
                              ? styles.holdRow
                              : undefined
                          }
                        >
                          <td className={styles.tabular}>
                            <button
                              type="button"
                              className={styles.codeLink}
                              onClick={() => setSelectedBatchId(batch.id)}
                            >
                              {batch.batchNumber}
                            </button>
                            <span className={styles.cellSub}>
                              Order: {batch.orderNumber} ·{" "}
                              {formatQuantityWithUnit(
                                batch.actualQty,
                                batch.unit,
                              )}
                            </span>
                          </td>
                          <td>
                            {batch.productName}
                            {batch.status === "Ditahan" && batch.holdReason && (
                              <span
                                className={styles.cellSub}
                                style={{ color: "#9e1c2e", fontWeight: 600 }}
                              >
                                Hold: {batch.holdReason.slice(0, 68)}…
                              </span>
                            )}
                          </td>
                          <td>{batch.productionLine}</td>
                          <td>
                            {batch.dateLabel}
                            <span className={styles.cellSub}>
                              {batch.shiftLabel}
                            </span>
                          </td>
                          <td>
                            <BatchStatusPill status={batch.status} />
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.textLink}
                              onClick={() => setSelectedBatchId(batch.id)}
                            >
                              {actionLabelForBatch(batch)}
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

        {/* ================= TAB 4: GUDANG & HPP ================= */}
        {activeTab === "gudang-hpp" && (
          <>
            <div className={styles.toolbar}>
              <div
                className={styles.viewSwitcher}
                role="group"
                aria-label="Pemilih tampilan Gudang dan HPP"
              >
                <button
                  type="button"
                  className={styles.viewSwitchBtn}
                  aria-pressed={gudangHppView === "gudang"}
                  onClick={() => selectGudangHppView("gudang")}
                >
                  Gudang
                  <span className={styles.viewCount}>{batches.length}</span>
                </button>
                <button
                  type="button"
                  className={styles.viewSwitchBtn}
                  aria-pressed={gudangHppView === "hpp"}
                  onClick={() => selectGudangHppView("hpp")}
                >
                  HPP
                  <span className={styles.viewCount}>{batches.length}</span>
                </button>
              </div>

              <span className={styles.unitBadge}>
                Referensi batch konsisten di seluruh tampilan Produksi, Gudang,
                dan HPP
              </span>
            </div>

            {gudangHppView === "gudang" ? (
              <>
                <div className={styles.kpiGrid}>
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>Batch Lolos Rilis QC</span>
                    <strong className={styles.kpiValue}>
                      {
                        batches.filter((b) => b.qcReleaseState === "Dirilis QC")
                          .length
                      }{" "}
                      batch
                    </strong>
                    <span className={styles.kpiSub}>
                      Layak masuk penyimpanan barang jadi AS/RS
                    </span>
                  </article>

                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>
                      Tersimpan & Tersinkron di AS/RS
                    </span>
                    <strong className={styles.kpiValue}>
                      {
                        batches.filter(
                          (b) => b.storageState === "Tersimpan di AS/RS",
                        ).length
                      }{" "}
                      batch
                    </strong>
                    <span className={styles.kpiSub}>
                      {formatQuantityWithUnit(
                        batches
                          .filter(
                            (b) => b.storageState === "Tersimpan di AS/RS",
                          )
                          .reduce((acc, b) => acc + b.storedQty, 0),
                        "karton",
                      )}{" "}
                      aktif di stok ERP
                    </span>
                  </article>

                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>
                      Menunggu Konfirmasi Penyimpanan
                    </span>
                    <strong className={styles.kpiValue}>
                      {readyStorageBatches.length} batch
                    </strong>
                    <span className={styles.kpiSub}>
                      Telah rilis QC, siap konfirmasi rak AS/RS
                    </span>
                  </article>
                </div>

                <div className={styles.splitGrid}>
                  <section className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h2 className={styles.cardTitle}>
                        Status Rilis QC, Penyimpanan AS/RS, dan Sinkronisasi
                        Stok
                      </h2>
                    </div>
                    <WarehouseSyncFlowVisual batches={batches} />
                  </section>

                  <section className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h2 className={styles.cardTitle}>
                        Antrean Penerimaan Gudang AS/RS
                      </h2>
                    </div>
                    {readyStorageBatches.length === 0 ? (
                      <p className={styles.emptyRow}>
                        Seluruh batch yang telah dirilis QC sudah dikonfirmasi
                        di AS/RS.
                      </p>
                    ) : (
                      <ul className={styles.followUpList}>
                        {readyStorageBatches.map((b) => (
                          <li className={styles.followUpItem} key={b.id}>
                            <div className={styles.followUpMain}>
                              <span className={styles.followUpTitle}>
                                {b.batchNumber} · {b.productName}
                              </span>
                              <span className={styles.followUpMeta}>
                                Lokasi tujuan: {b.asrsLocation} ·{" "}
                                {formatQuantityWithUnit(b.actualQty, b.unit)}
                              </span>
                            </div>
                            <div className={styles.followUpRight}>
                              <button
                                type="button"
                                className={styles.textLink}
                                onClick={() => setSelectedWarehouseBatchId(b.id)}
                              >
                                Konfirmasi Penyimpanan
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
                    <h2 className={styles.cardTitle}>
                      Daftar Batch Gudang AS/RS & Sinkronisasi Persediaan
                    </h2>
                    <div className={styles.headerControls}>
                      <label className={styles.searchBox}>
                        <Search aria-hidden />
                        <span className="sr-only">
                          Cari nomor batch, produk, atau lokasi AS/RS
                        </span>
                        <input
                          type="search"
                          value={gudangSearch}
                          onChange={(e) => setGudangSearch(e.target.value)}
                          placeholder="Cari batch, produk, atau rak AS/RS"
                        />
                      </label>
                      <div className={styles.selectControl}>
                        <label
                          htmlFor="gudang-storage-filter"
                          className="sr-only"
                        >
                          Filter status penyimpanan
                        </label>
                        <select
                          id="gudang-storage-filter"
                          value={gudangFilter}
                          onChange={(e) =>
                            setGudangFilter(
                              e.target.value as "ALL" | StorageState,
                            )
                          }
                        >
                          <option value="ALL">Semua status penyimpanan</option>
                          <option value="Siap disimpan">Siap disimpan</option>
                          <option value="Tersimpan di AS/RS">
                            Tersimpan di AS/RS
                          </option>
                          <option value="Karantina QC">Karantina QC</option>
                          <option value="Belum di gudang">
                            Belum di gudang
                          </option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div
                    className={styles.tableWrap}
                    role="region"
                    tabIndex={0}
                    aria-label="Tabel Penyimpanan Gudang AS/RS dan Sinkronisasi Stok"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">No. Batch</th>
                          <th scope="col">Produk</th>
                          <th scope="col">Lokasi AS/RS</th>
                          <th scope="col">Kuantitas Disimpan</th>
                          <th scope="col">Rilis QC</th>
                          <th scope="col">Penyimpanan</th>
                          <th scope="col">Sinkronisasi Stok</th>
                          <th scope="col">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredGudangBatches.length === 0 ? (
                          <tr>
                            <td colSpan={8} className={styles.emptyRow}>
                              Tidak ada data gudang batch yang cocok dengan
                              filter.
                            </td>
                          </tr>
                        ) : (
                          filteredGudangBatches.map((batch) => {
                            const canConfirm =
                              batch.qcReleaseState === "Dirilis QC" &&
                              batch.storageState === "Siap disimpan";
                            return (
                              <tr key={`wh-${batch.id}`}>
                                <td className={styles.tabular}>
                                  <button
                                    type="button"
                                    className={styles.codeLink}
                                    onClick={() =>
                                      setSelectedWarehouseBatchId(batch.id)
                                    }
                                  >
                                    {batch.batchNumber}
                                  </button>
                                  <span className={styles.cellSub}>
                                    Order: {batch.orderNumber}
                                  </span>
                                </td>
                                <td>{batch.productName}</td>
                                <td className={styles.tabular}>
                                  <strong>{batch.asrsLocation}</strong>
                                  <span className={styles.cellSub}>
                                    {batch.asrsZone}
                                  </span>
                                </td>
                                <td className={styles.tabular}>
                                  {batch.storageState ===
                                  "Tersimpan di AS/RS" ? (
                                    formatQuantityWithUnit(
                                      batch.storedQty,
                                      batch.unit,
                                    )
                                  ) : batch.storageState === "Siap disimpan" ? (
                                    <span>
                                      0 /{" "}
                                      {formatQuantityWithUnit(
                                        batch.actualQty,
                                        batch.unit,
                                      )}{" "}
                                      siap simpan
                                    </span>
                                  ) : (
                                    `0 ${batch.unit}`
                                  )}
                                </td>
                                <td>
                                  <QcReleasePill state={batch.qcReleaseState} />
                                </td>
                                <td>
                                  <StorageStatePill
                                    state={batch.storageState}
                                  />
                                </td>
                                <td>
                                  <SyncStatePill
                                    state={batch.inventorySyncState}
                                  />
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.textLink}
                                    onClick={() =>
                                      setSelectedWarehouseBatchId(batch.id)
                                    }
                                  >
                                    {canConfirm
                                      ? "Konfirmasi Penyimpanan"
                                      : "Lihat gudang"}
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
              </>
            ) : (
              /* ================= SUBVIEW: HPP ================= */
              <>
                <div className={styles.kpiGrid}>
                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>
                      Total Biaya Produksi (HPP)
                    </span>
                    <strong className={styles.kpiValue}>
                      {formatRupiahFull(
                        batches.reduce(
                          (acc, b) => acc + computeBatchTotalCost(b),
                          0,
                        ),
                      )}
                    </strong>
                    <span className={styles.kpiSub}>
                      Akumulasi Bahan Baku, Tenaga Kerja, dan Overhead (
                      {batches.length} batch)
                    </span>
                  </article>

                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>
                      Rata-rata HPP per Unit (Karton)
                    </span>
                    <strong className={styles.kpiValue}>
                      {formatRupiahFull(
                        Math.round(
                          batches.reduce(
                            (acc, b) => acc + computeBatchTotalCost(b),
                            0,
                          ) /
                            Math.max(
                              1,
                              batches.reduce((acc, b) => acc + b.actualQty, 0),
                            ),
                        ),
                      )}
                    </strong>
                    <span className={styles.kpiSub}>
                      Total output terhitung:{" "}
                      {formatQuantityWithUnit(
                        batches.reduce((acc, b) => acc + b.actualQty, 0),
                        "karton",
                      )}
                    </span>
                  </article>

                  <article className={styles.kpiCard}>
                    <span className={styles.kpiLabel}>
                      Batch Perlu Tinjauan HPP
                    </span>
                    <strong className={styles.kpiValue}>
                      {
                        batches.filter(
                          (b) => b.hppAuditStatus === "Perlu tinjauan HPP",
                        ).length
                      }{" "}
                      batch
                    </strong>
                    <span className={styles.kpiSub}>
                      {
                        batches.filter(
                          (b) => b.hppAuditStatus === "Terverifikasi Audit",
                        ).length
                      }{" "}
                      batch telah terverifikasi audit biaya
                    </span>
                  </article>
                </div>

                <div className={styles.splitGrid}>
                  <section className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h2 className={styles.cardTitle}>
                        Rincian Komposisi Biaya Produksi (HPP)
                      </h2>
                      <span className={styles.unitBadge}>
                        Bahan Baku · Tenaga Kerja · Overhead
                      </span>
                    </div>
                    <CostBreakdownVisual batches={batches} />
                  </section>

                  <section className={styles.card}>
                    <div className={styles.cardHeader}>
                      <h2 className={styles.cardTitle}>
                        Antrean Tinjauan HPP & Audit Biaya
                      </h2>
                    </div>
                    <ul className={styles.followUpList}>
                      {batches
                        .filter(
                          (b) => b.hppAuditStatus === "Perlu tinjauan HPP",
                        )
                        .map((b) => (
                          <li className={styles.followUpItem} key={b.id}>
                            <div className={styles.followUpMain}>
                              <span className={styles.followUpTitle}>
                                {b.batchNumber} · {b.productName}
                              </span>
                              <span className={styles.followUpMeta}>
                                Total {formatRupiahCompact(computeBatchTotalCost(b))}{" "}
                                · HPP {formatRupiahFull(computeBatchUnitHpp(b))}
                                /karton
                              </span>
                            </div>
                            <div className={styles.followUpRight}>
                              <button
                                type="button"
                                className={styles.textLink}
                                onClick={() => setSelectedHppBatchId(b.id)}
                              >
                                Tinjau HPP
                              </button>
                            </div>
                          </li>
                        ))}
                    </ul>
                  </section>
                </div>

                <section className={styles.card}>
                  <div className={styles.cardHeader}>
                    <h2 className={styles.cardTitle}>
                      Tabel Perhitungan HPP per Batch & Status Audit
                    </h2>
                    <div className={styles.headerControls}>
                      <label className={styles.searchBox}>
                        <Search aria-hidden />
                        <span className="sr-only">
                          Cari nomor batch, produk, atau jurnal HPP
                        </span>
                        <input
                          type="search"
                          value={hppSearch}
                          onChange={(e) => setHppSearch(e.target.value)}
                          placeholder="Cari nomor batch, produk, atau jurnal"
                        />
                      </label>
                      <div className={styles.selectControl}>
                        <label htmlFor="hpp-audit-filter" className="sr-only">
                          Filter status tinjauan HPP
                        </label>
                        <select
                          id="hpp-audit-filter"
                          value={hppFilter}
                          onChange={(e) =>
                            setHppFilter(
                              e.target.value as "ALL" | HppAuditStatus,
                            )
                          }
                        >
                          <option value="ALL">Semua status audit HPP</option>
                          <option value="Perlu tinjauan HPP">
                            Perlu tinjauan HPP
                          </option>
                          <option value="Terverifikasi Audit">
                            Terverifikasi Audit
                          </option>
                          <option value="Menunggu penyelesaian batch">
                            Menunggu penyelesaian batch
                          </option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div
                    className={styles.tableWrap}
                    role="region"
                    tabIndex={0}
                    aria-label="Tabel Perhitungan HPP per Batch"
                  >
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">No. Batch</th>
                          <th scope="col">Produk & Output</th>
                          <th scope="col">Biaya Bahan Baku</th>
                          <th scope="col">Tenaga Kerja</th>
                          <th scope="col">Overhead Pabrik</th>
                          <th scope="col">HPP per Unit</th>
                          <th scope="col">Status Audit</th>
                          <th scope="col">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredHppBatches.length === 0 ? (
                          <tr>
                            <td colSpan={8} className={styles.emptyRow}>
                              Tidak ada catatan HPP batch yang cocok dengan
                              filter.
                            </td>
                          </tr>
                        ) : (
                          filteredHppBatches.map((batch) => {
                            const unitHpp = computeBatchUnitHpp(batch);
                            const canReview =
                              batch.hppAuditStatus === "Perlu tinjauan HPP";
                            return (
                              <tr key={`hpp-${batch.id}`}>
                                <td className={styles.tabular}>
                                  <button
                                    type="button"
                                    className={styles.codeLink}
                                    onClick={() =>
                                      setSelectedHppBatchId(batch.id)
                                    }
                                  >
                                    {batch.batchNumber}
                                  </button>
                                  <span className={styles.cellSub}>
                                    {batch.hppJournalRef}
                                  </span>
                                </td>
                                <td>
                                  {batch.productName}
                                  <span className={styles.cellSub}>
                                    Output:{" "}
                                    {formatQuantityWithUnit(
                                      batch.actualQty,
                                      batch.unit,
                                    )}
                                  </span>
                                </td>
                                <td className={styles.tabular}>
                                  {formatRupiahFull(batch.materialCost)}
                                </td>
                                <td className={styles.tabular}>
                                  {formatRupiahFull(batch.laborCost)}
                                </td>
                                <td className={styles.tabular}>
                                  {formatRupiahFull(batch.overheadCost)}
                                </td>
                                <td className={styles.tabular}>
                                  <strong>{formatRupiahFull(unitHpp)}</strong>
                                  <span className={styles.cellSub}>
                                    Std:{" "}
                                    {formatRupiahFull(batch.standardHppPerUnit)}
                                    /karton
                                  </span>
                                </td>
                                <td>
                                  <HppStatusPill
                                    status={batch.hppAuditStatus}
                                  />
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.textLink}
                                    onClick={() =>
                                      setSelectedHppBatchId(batch.id)
                                    }
                                  >
                                    {canReview ? "Tinjau HPP" : "Lihat HPP"}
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
              </>
            )}
          </>
        )}

        <CycleTaxJournalPanel cycle="produksi" />
      </div>

      {/* Drawers */}
      <ProductionOrderDetailDrawer
        order={selectedOrder}
        onOpenChange={(open) => {
          if (!open) setSelectedOrderId(null);
        }}
        user={user}
        onReviewMaterials={handleReviewMaterials}
        onConfirmMaterials={handleConfirmMaterials}
        onReleaseOrder={handleReleaseOrder}
        onOpenBatch={(batchNumber) => openBatchRecord(batchNumber, "batch")}
      />

      <BatchDetailDrawer
        batch={selectedBatch}
        onOpenChange={(open) => {
          if (!open) setSelectedBatchId(null);
        }}
        user={user}
        onRecordProductionResult={handleRecordProductionResult}
        onReviewQcTests={handleReviewQcTests}
        onReleaseBatch={handleReleaseBatch}
        onHoldBatch={handleHoldBatch}
        onOpenOrder={(orderNumber) => openOrderRecord(orderNumber, true)}
      />

      <WarehouseBatchDrawer
        batch={selectedWarehouseBatch}
        onOpenChange={(open) => {
          if (!open) setSelectedWarehouseBatchId(null);
        }}
        user={user}
        onConfirmStorage={handleConfirmStorage}
      />

      <HppBatchDrawer
        batch={selectedHppBatch}
        onOpenChange={(open) => {
          if (!open) setSelectedHppBatchId(null);
        }}
        user={user}
        onSaveHppCosts={handleSaveHppCosts}
        onReviewHpp={handleReviewHpp}
      />
    </section>
  );
}