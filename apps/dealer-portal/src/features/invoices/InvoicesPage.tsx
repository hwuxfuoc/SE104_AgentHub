import { useState } from 'react';
import { Card, PageHeader, Badge } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Select } from '@/components/ui/Fields';
import { formatDate, formatVnd } from '@/lib/format';
import { errorMessage } from '@/lib/api/errors';
import { useInvoices } from './api';
import type { Invoice, InvoiceStatus } from '@/lib/api/types';

const STATUS_LABEL: Record<InvoiceStatus, string> = {
  UNPAID:         'Chưa thanh toán',
  PARTIALLY_PAID: 'Thanh toán một phần',
  PAID:           'Đã thanh toán',
  CANCELLED:      'Đã hủy',
};
const STATUS_TONE: Record<InvoiceStatus, 'danger' | 'warning' | 'success' | 'neutral'> = {
  UNPAID:         'danger',
  PARTIALLY_PAID: 'warning',
  PAID:           'success',
  CANCELLED:      'neutral',
};
const isInvoiceStatus = (value: string): value is InvoiceStatus =>
  value === 'UNPAID' || value === 'PARTIALLY_PAID' || value === 'PAID' || value === 'CANCELLED';

export default function InvoicesPage() {
  const [status, setStatus] = useState<InvoiceStatus | ''>('');
  const invoices = useInvoices(status);
  const rows = invoices.data?.items ?? [];

  const columns: Column<Invoice>[] = [
    {
      key: 'stt', header: 'STT',
      cell: (_, i) => <span className="text-muted tabular">{i + 1}</span>,
      className: 'w-14',
    },
    {
      key: 'no', header: 'Số hóa đơn',
      cell: (inv) => <span className="font-mono text-xs font-medium">{inv.invoiceNumber}</span>,
    },
    {
      key: 'order', header: 'Đơn hàng',
      cell: (inv) => inv.orderNumber ? <span className="font-mono text-xs text-muted">{inv.orderNumber}</span> : <span className="text-muted">—</span>,
    },
    { key: 'date',   header: 'Ngày lập', cell: (inv) => formatDate(inv.issueDate) },
    { key: 'total',  header: 'Tổng tiền',    align: 'right', cell: (inv) => <span className="tabular">{formatVnd(inv.totalAmount)}</span> },
    { key: 'paid',   header: 'Đã thanh toán', align: 'right', cell: (inv) => <span className="tabular text-success">{formatVnd(inv.paidAmount)}</span> },
    {
      key: 'remain', header: 'Còn lại', align: 'right',
      cell: (inv) => (
        <span className={`tabular font-semibold ${inv.remainingAmount > 0 ? 'text-danger' : 'text-muted'}`}>
          {formatVnd(inv.remainingAmount)}
        </span>
      ),
    },
    {
      key: 'status', header: 'Trạng thái',
      cell: (inv) => <Badge tone={STATUS_TONE[inv.status]}>{STATUS_LABEL[inv.status]}</Badge>,
    },
  ];

  return (
    <>
      <PageHeader title="Hóa đơn" description="Danh sách hóa đơn từ các đơn hàng đã được xử lý." />

      <Card>
        <div className="flex gap-3 border-b border-line p-4">
          <div className="w-52">
            <Select value={status} onChange={(e) => setStatus(isInvoiceStatus(e.target.value) ? e.target.value : '')} aria-label="Lọc trạng thái">
              <option value="">Mọi trạng thái</option>
              <option value="UNPAID">Chưa thanh toán</option>
              <option value="PARTIALLY_PAID">Thanh toán một phần</option>
              <option value="PAID">Đã thanh toán</option>
            </Select>
          </div>
        </div>
        {invoices.error && <p role="alert" className="px-4 py-3 text-sm text-danger">{errorMessage(invoices.error)}</p>}
        <DataTable
          columns={columns}
          rows={rows}
          loading={invoices.isLoading}
          rowKey={(inv) => inv.id}
          emptyTitle="Không có hóa đơn"
          emptyDescription="Hóa đơn sẽ được tạo khi đơn hàng được giao thành công."
        />
      </Card>
    </>
  );
}
