import { describe, expect, it } from 'vitest';
import type { AdminOrder } from '../services/adminService';
import { createOrderPrescriptionReportSheet } from './orderPrescriptionReport';

const makeOrder = (orderNumber: string, itemPrescriptions: AdminOrder['items']): AdminOrder => ({
  id: `id-${orderNumber}`,
  orderNumber,
  status: 'PROCESSING',
  paymentStatus: 'PAID',
  subtotal: 100,
  discount: 0,
  shipping: 0,
  total: 100,
  couponCode: null,
  createdAt: '2026-12-01T10:00:00Z',
  customer: { id: 'customer-1', displayName: 'Customer One', email: null, phone: null },
  shippingAddress: null,
  items: itemPrescriptions,
  history: [],
});

const prescription = (id: string, source: 'UPLOAD' | 'MANUAL') => ({
  id,
  patientName: 'Patient One',
  prescriptionDate: null,
  expiryDate: null,
  rightSph: -1.25,
  rightCyl: null,
  rightAxis: null,
  rightAdd: null,
  leftSph: -1,
  leftCyl: null,
  leftAxis: null,
  leftAdd: null,
  pd: 62,
  rightPd: null,
  leftPd: null,
  source,
  reviewNote: 'Verified',
  files: source === 'UPLOAD'
    ? [{ id: 'file-1', originalName: 'rx.pdf', contentType: 'application/pdf', sizeBytes: 1200 }]
    : [],
  selectedLenses: [{ code: 'SINGLE_VISION', name: 'Single Vision', category: 'TYPE', preparationDays: null }],
  preparationDays: null,
});

const item = (id: string, value: AdminOrder['items'][number]['prescription']): AdminOrder['items'][number] => ({
  id,
  productName: 'Frame',
  sku: 'FRAME-1',
  unitPrice: 100,
  quantity: 1,
  lineTotal: 100,
  lensAdditionalPrice: 0,
  selectedLensCodes: [],
  prescription: value,
  lensPreparation: null,
});

describe('order prescription report sheet', () => {
  it('links all distinct prescriptions to their order and omits orders without prescriptions', () => {
    const report = createOrderPrescriptionReportSheet([
      makeOrder('DS-1', [item('item-1', prescription('rx-upload', 'UPLOAD')), item('item-2', prescription('rx-manual', 'MANUAL'))]),
      makeOrder('DS-2', []),
    ]);

    expect(report.rows).toHaveLength(2);
    expect(report.rows[0][0]).toBe('DS-1');
    expect(report.rows[0][2]).toBe('rx-upload');
    expect(report.rows[0][3]).toBe('Single Vision');
    expect(report.rows[0][4]).toBe('UPLOAD');
    expect(report.rows[0][16]).toBe('Verified');
    expect(report.rows[0][17]).toBe('rx.pdf');
    expect(report.rows[0][18]).toContain('/items/item-1/prescription-files/file-1');
    expect(report.rows[1][0]).toBe('DS-1');
    expect(report.rows[1][2]).toBe('rx-manual');
    expect(report.rows[1][18]).toContain('/items/item-2/prescription-summary.pdf');
  });

  it('does not duplicate a prescription associated with multiple order items', () => {
    const samePrescription = prescription('rx-shared', 'UPLOAD');
    const report = createOrderPrescriptionReportSheet([
      makeOrder('DS-3', [item('item-a', samePrescription), item('item-b', samePrescription)]),
    ]);

    expect(report.rows).toHaveLength(1);
  });
});
