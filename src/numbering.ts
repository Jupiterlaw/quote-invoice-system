import type {AppData, Invoice, Receipt} from './types';

/**
 * Receipt numbers follow the invoice they belong to.
 * INV-2026-059 → RCT-2026-059. The legacy nextReceipt counter is not an input.
 */
const INVOICE_NUMBER = /^INV-(\d{4})-(\d+)$/;

export function receiptNumberForInvoice(invoiceNumber: string): string {
  const match = INVOICE_NUMBER.exec(invoiceNumber.trim());
  if (!match) {
    throw new Error(
      `Invoice number must look like INV-YYYY-XXX, got ${JSON.stringify(invoiceNumber)}`,
    );
  }
  return `RCT-${match[1]}-${match[2]}`;
}

/** Receipt that already carries the number this invoice would receive, if any. */
export function receiptUsingNumber(
  receipts: readonly Receipt[],
  invoiceNumber: string,
): Receipt | undefined {
  const number = receiptNumberForInvoice(invoiceNumber);
  return receipts.find(receipt => receipt.number === number);
}

/**
 * Attach one new receipt. Does not change counters, paid, or amounts.
 * If that receipt number is already used, returns the same state.
 */
export function applyIssuedReceipt(
  prev: AppData,
  inv: Invoice,
  date: string,
  id: string,
): AppData {
  if (receiptUsingNumber(prev.receipts, inv.number)) return prev;
  const receipt: Receipt = {
    id,
    number: receiptNumberForInvoice(inv.number),
    invoiceId: inv.id,
    invoiceNumber: inv.number,
    clientName: inv.clientName,
    phone: inv.phone,
    address: inv.address,
    date,
    items: inv.items.map(item => ({...item})),
  };
  return {
    ...prev,
    receipts: [receipt, ...prev.receipts],
    invoices: prev.invoices.map(invoice =>
      invoice.id === inv.id ? {...invoice, receiptId: receipt.id} : invoice,
    ),
  };
}
