import assert from 'node:assert/strict';
import test from 'node:test';
import {applyIssuedReceipt, receiptNumberForInvoice} from '../src/numbering.ts';
import type {AppData, Invoice, Receipt} from '../src/types.ts';

test('a receipt uses the same year and serial as its invoice', () => {
  assert.equal(receiptNumberForInvoice('INV-2026-059'), 'RCT-2026-059');
  assert.equal(receiptNumberForInvoice('INV-2026-060'), 'RCT-2026-060');
  assert.equal(receiptNumberForInvoice('INV-2027-003'), 'RCT-2027-003');
});

test('the receipt serial is copied, not taken from an independent counter', () => {
  // nextReceipt = 2 would have issued RCT-2026-002. The invoice serial wins.
  assert.equal(receiptNumberForInvoice('INV-2026-059'), 'RCT-2026-059');
  assert.notEqual(receiptNumberForInvoice('INV-2026-059'), 'RCT-2026-002');
});

test('serial width is preserved, including values past 999', () => {
  assert.equal(receiptNumberForInvoice('INV-2026-001'), 'RCT-2026-001');
  assert.equal(receiptNumberForInvoice('INV-2026-1000'), 'RCT-2026-1000');
});

test('surrounding whitespace does not change the derived number', () => {
  assert.equal(receiptNumberForInvoice('  INV-2026-059  '), 'RCT-2026-059');
});

test('issuing a receipt ignores nextReceipt and leaves payment and amounts alone', () => {
  const invoice: Invoice = {
    id: 'inv1',
    number: 'INV-2026-059',
    clientName: 'A',
    phone: '1',
    address: 'x',
    date: '2026-12-01',
    items: [{id: 'line', name: 'work', amount: 1500}],
    paid: false,
    quotationId: null,
    receiptId: null,
  };
  const prev: AppData = {
    quotations: [],
    invoices: [invoice],
    receipts: [],
    counters: {invoice: 60, receipt: 2},
  };

  const next = applyIssuedReceipt(prev, invoice, '2026-12-06', 'rct1');

  assert.equal(next.receipts[0]?.number, 'RCT-2026-059');
  assert.equal(next.receipts[0]?.invoiceNumber, 'INV-2026-059');
  assert.equal(next.counters.receipt, 2);
  assert.equal(next.counters.invoice, 60);
  assert.equal(next.invoices[0]?.paid, false);
  assert.equal(next.invoices[0]?.items[0]?.amount, 1500);
  assert.equal(next.invoices[0]?.receiptId, 'rct1');
});

test('a legacy receipt that already holds the derived number is left unchanged', () => {
  const invoice: Invoice = {
    id: 'inv-060',
    number: 'INV-2026-060',
    clientName: 'New client',
    phone: '2',
    address: 'y',
    date: '2026-12-06',
    items: [{id: 'line', name: 'work', amount: 800}],
    paid: true,
    quotationId: null,
    receiptId: null,
  };
  const legacy: Receipt = {
    id: 'old',
    number: 'RCT-2026-060',
    invoiceId: 'inv-120',
    invoiceNumber: 'INV-2026-120',
    clientName: 'Legacy client',
    phone: '9',
    address: 'z',
    date: '2026-11-01',
    items: [{id: 'old-line', name: 'earlier', amount: 400}],
  };
  const prev: AppData = {
    quotations: [],
    invoices: [invoice],
    receipts: [legacy],
    counters: {invoice: 121, receipt: 61},
  };

  const next = applyIssuedReceipt(prev, invoice, '2026-12-06', 'new-id');

  assert.equal(next, prev);
  assert.equal(next.receipts.length, 1);
  assert.equal(next.receipts[0]?.invoiceId, 'inv-120');
  assert.equal(next.receipts[0]?.items[0]?.amount, 400);
  assert.equal(next.invoices[0]?.receiptId, null);
  assert.equal(next.invoices[0]?.paid, true);
  assert.equal(next.invoices[0]?.items[0]?.amount, 800);
  assert.equal(next.counters.receipt, 61);
});

test('a number that is not INV-YYYY-serial is rejected', () => {
  for (const bad of ['RCT-2026-059', 'INV-2026', 'INV-26-059', 'INV-2026-059-1', '']) {
    assert.throws(() => receiptNumberForInvoice(bad), /INV-YYYY-XXX/);
  }
});
