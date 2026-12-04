import type { AdminOrder } from '../services/adminService';
import type { ReportSheet } from './adminReportExport';

export function createOrderPrescriptionReportSheet(orders: AdminOrder[]): ReportSheet {
  return {
    name: 'Prescription Details',
    columns: [
      { label: 'Order Number' }, { label: 'Customer Name' }, { label: 'Prescription ID' },
      { label: 'Prescription Type' }, { label: 'Prescription Source' },
      { label: 'Right Eye (OD) SPH' }, { label: 'Right Eye (OD) CYL' },
      { label: 'Right Eye (OD) AXIS' }, { label: 'Right Eye (OD) ADD' },
      { label: 'Left Eye (OS) SPH' }, { label: 'Left Eye (OS) CYL' },
      { label: 'Left Eye (OS) AXIS' }, { label: 'Left Eye (OS) ADD' },
      { label: 'PD' }, { label: 'Right Eye PD' }, { label: 'Left Eye PD' },
      { label: 'Prescription Notes' }, { label: 'Prescription File Name' },
      { label: 'Prescription PDF URL or File Reference' },
    ],
    rows: orders.flatMap((order) => {
      const seenPrescriptionIds = new Set<string>();
      return order.items.flatMap((item) => {
        const prescription = item.prescription;
        if (!prescription || seenPrescriptionIds.has(prescription.id)) return [];
        seenPrescriptionIds.add(prescription.id);
        const itemPath = `/api/v1/admin/orders/${encodeURIComponent(order.id)}`
          + `/items/${encodeURIComponent(item.id)}`;
        const fileReferences = prescription.files.map((file) => (
          `${itemPath}/prescription-files/${encodeURIComponent(file.id)}`
        ));
        if (prescription.source === 'MANUAL') {
          fileReferences.push(`${itemPath}/prescription-summary.pdf`);
        }
        return [[
          order.orderNumber,
          order.customer?.displayName ?? prescription.patientName ?? '',
          prescription.id,
          prescription.selectedLenses.filter((lens) => lens.category === 'TYPE').map((lens) => lens.name).join(', '),
          prescription.source,
          prescription.rightSph,
          prescription.rightCyl,
          prescription.rightAxis,
          prescription.rightAdd,
          prescription.leftSph,
          prescription.leftCyl,
          prescription.leftAxis,
          prescription.leftAdd,
          prescription.pd,
          prescription.rightPd,
          prescription.leftPd,
          prescription.reviewNote ?? '',
          prescription.files.map((file) => file.originalName).join('\n'),
          fileReferences.join('\n'),
        ]];
      });
    }),
  };
}
