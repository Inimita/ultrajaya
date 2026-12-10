/** HTTP client untuk seluruh transaksi Siklus Pengeluaran. Semua request
 * melewati FE proxy /api/backend dan diproses oleh API BE (Supabase).
 */
export type ApiRecord = Record<string, unknown>;

export class PengeluaranApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "PengeluaranApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/backend/siklus-pengeluaran/${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const payload = (await response.json().catch(() => null)) as
    | { success?: boolean; message?: string; data?: T }
    | null;

  if (!response.ok || payload?.success === false) {
    throw new PengeluaranApiError(
      payload?.message || `Permintaan gagal (${response.status})`,
      response.status,
    );
  }

  return (payload?.data ?? payload) as T;
}

const json = (value: unknown): RequestInit => ({
  method: "POST",
  body: JSON.stringify(value),
});

export const pengeluaranApi = {
  bahan: () => request<{ items: ApiRecord[] }>("bahan"),
  pemasok: () => request<{ items: ApiRecord[] }>("pemasok?limit=100"),
  fpbb: () => request<{ items: ApiRecord[] }>("permintaan-bahan?limit=100"),
  fpbbById: (id: number) => request<ApiRecord>(`permintaan-bahan/${id}`),
  createFpbb: (body: unknown) => request<ApiRecord>("permintaan-bahan", json(body)),
  verifyFpbb: (id: number, body: unknown) => request<ApiRecord>(`permintaan-bahan/${id}/verify`, json(body)),
  rfq: () => request<{ items: ApiRecord[] }>("rfq?limit=100"),
  rfqById: (id: number) => request<ApiRecord>(`rfq/${id}`),
  createRfq: (body: unknown) => request<ApiRecord>("rfq", json(body)),
  sendRfq: (id: number) => request<ApiRecord>(`rfq/${id}/send`, json({})),
  recordOffer: (id: number, body: unknown) => request<ApiRecord>(`rfq/${id}/offers`, json(body)),
  evaluateRfq: (id: number, body: unknown) => request<ApiRecord>(`rfq/${id}/evaluate`, json(body)),
  selectRfq: (id: number, body: unknown) => request<ApiRecord>(`rfq/${id}/select`, json(body)),
  po: () => request<{ items: ApiRecord[] }>("pesanan-pembelian?limit=100"),
  poById: (id: number) => request<ApiRecord>(`pesanan-pembelian/${id}`),
  createPo: (body: unknown) => request<ApiRecord>("pesanan-pembelian", json(body)),
  decidePo: (id: number, body: unknown) => request<ApiRecord>(`pesanan-pembelian/${id}/approval`, json(body)),
  sendPo: (id: number) => request<ApiRecord>(`pesanan-pembelian/${id}/send`, json({})),
  receipts: () => request<{ items: ApiRecord[] }>("penerimaan-barang?limit=100"),
  receiptById: (id: number) => request<ApiRecord>(`penerimaan-barang/${id}`),
  createReceipt: (body: unknown) => request<ApiRecord>("penerimaan-barang", json(body)),
  processQc: (id: number, body: unknown) => request<ApiRecord>(`penerimaan-barang/${id}/qc`, json(body)),
  invoices: () => request<{ items: ApiRecord[] }>("faktur-pemasok?limit=100"),
  invoiceById: (id: number) => request<ApiRecord>(`faktur-pemasok/${id}`),
  createInvoice: (body: unknown) => request<ApiRecord>("faktur-pemasok", json(body)),
  holdInvoice: (id: number, body: unknown) => request<ApiRecord>(`faktur-pemasok/${id}/hold`, json(body)),
  payables: () => request<{ items: ApiRecord[] }>("transaksi-utang?limit=100"),
  payableById: (id: number) => request<ApiRecord>(`transaksi-utang/${id}`),
  createPayable: (body: unknown) => request<ApiRecord>("transaksi-utang", json(body)),
  payments: () => request<{ items: ApiRecord[] }>("pembayaran?limit=100"),
  paymentById: (id: number) => request<ApiRecord>(`pembayaran/${id}`),
  createPayment: (body: unknown) => request<ApiRecord>("pembayaran", json(body)),
};

export function apiRows(result: { items?: ApiRecord[] } | ApiRecord[] | null): ApiRecord[] {
  if (Array.isArray(result)) return result;
  return Array.isArray(result?.items) ? result.items : [];
}

export function apiId(value: string, label: string): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`${label} tidak memiliki ID database yang valid. Muat ulang data dari server.`);
  }
  return id;
}

export function apiDate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Tanggal tidak valid.");
  return parsed.toISOString().slice(0, 10);
}

export function recordText(record: ApiRecord, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
    if (typeof value === "number") return String(value);
  }
  return "";
}

export function recordNumber(record: ApiRecord, ...keys: string[]): number {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return 0;
}

export function recordObject(record: ApiRecord, key: string): ApiRecord {
  const value = record[key];
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as ApiRecord
    : {};
}

export function recordArray(record: ApiRecord, key: string): ApiRecord[] {
  const value = record[key];
  return Array.isArray(value) ? value as ApiRecord[] : [];
}

export function dateLabel(value: string): string {
  if (!value) return "-";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit", month: "short", year: "numeric",
  }).format(date);
}
