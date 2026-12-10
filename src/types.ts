export type LineItem = {
  id: string;
  name: string;
  amount: number;
}

export type Quotation = {
  id: string;
  clientName: string;
  phone: string;
  address: string;
  /** ISO date string yyyy-mm-dd */
  date: string;
  items: LineItem[];
  /** invoice id once converted, otherwise null */
  invoiceId: string | null;
}

/** 發票收款狀態（三態，由已收金額對總額推斷） */
export type PaymentStatus = 'unpaid' | 'deposit' | 'paid';

export type Invoice = {
  id: string;
  /** e.g. INV-2026-060 */
  number: string;
  clientName: string;
  phone: string;
  address: string;
  date: string;
  items: LineItem[];
  /** 已收金額（累計，含訂金）；0 = 未收 */
  paidAmount: number;
  /** 訂金／首次收款日期，ISO yyyy-mm-dd；未收過錢為 null */
  depositDate: string | null;
  /** 訂金／首次收款參考編號（如轉數快編號）；無則 null */
  depositRef: string | null;
  /** source quotation id; null when the quotation was deleted and this invoice stands alone */
  quotationId: string | null;
  /** receipt id once issued, otherwise null */
  receiptId: string | null;
}

export type Receipt = {
  id: string;
  /** Same year and serial as its invoice, e.g. INV-2026-059 → RCT-2026-059 */
  number: string;
  invoiceId: string;
  invoiceNumber: string;
  clientName: string;
  phone: string;
  address: string;
  /** payment date, ISO yyyy-mm-dd */
  date: string;
  items: LineItem[];
}

export type Counters = {
  /** next invoice sequence (starts at 60, never reused) */
  invoice: number;
  /**
   * Legacy Sheet setting `nextReceipt`. Kept so a full-state save round-trips
   * the cell. New receipts do not read it; their number copies the invoice.
   */
  receipt: number;
}

export type AppData = {
  quotations: Quotation[];
  invoices: Invoice[];
  receipts: Receipt[];
  counters: Counters;
}

export const totalOf = (items: LineItem[]): number =>
  items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

/** 發票收款狀態：已收金額 0 → 未收；追平總額 → 已收齊；中間 → 已收訂金 */
export const invoiceStatus = (inv: Invoice): PaymentStatus => {
  const total = totalOf(inv.items);
  const paid = inv.paidAmount || 0;
  if (paid <= 0) return 'unpaid';
  if (paid >= total) return 'paid';
  return 'deposit';
};

/** 尚欠尾數 = 總額 − 已收金額（唔會負數） */
export const invoiceBalance = (inv: Invoice): number =>
  Math.max(0, totalOf(inv.items) - (inv.paidAmount || 0));

export const paymentStatusLabel = (s: PaymentStatus): string =>
  s === 'paid' ? '已收齊' : s === 'deposit' ? '已收訂金' : '未收';
