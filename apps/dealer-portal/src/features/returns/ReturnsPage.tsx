import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Card, PageHeader, Badge } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Button } from '@/components/ui/Button';
import { Input, Select, Textarea } from '@/components/ui/Fields';
import { formatDate, formatVnd } from '@/lib/format';
import { errorMessage } from '@/lib/api/errors';
import { useSalesOrder, useSalesOrders } from '@/features/orders/api';
import { useCreateReturn, useReturns } from './api';
import type { ReturnRequest, ReturnStatus } from '@/lib/api/types';

const STATUS_LABEL: Record<ReturnStatus, string> = {
  REQUESTED: 'Đang chờ',
  APPROVED:  'Đã duyệt',
  REJECTED:  'Từ chối',
  COMPLETED: 'Hoàn tất',
  RECEIVED:  'Hoàn tất',
};
const STATUS_TONE: Record<ReturnStatus, 'warning' | 'brand' | 'danger' | 'success'> = {
  REQUESTED: 'warning',
  APPROVED:  'brand',
  REJECTED:  'danger',
  COMPLETED: 'success',
  RECEIVED:  'success',
};

const columns: Column<ReturnRequest>[] = [
  { key: 'no',    header: 'Số phiếu',    cell: (r) => <span className="font-mono text-xs font-medium">{r.returnNumber}</span> },
  { key: 'order', header: 'Đơn hàng',   cell: (r) => <span className="font-mono text-xs text-muted">{r.orderNumber ?? '—'}</span> },
  { key: 'date',  header: 'Ngày tạo',    cell: (r) => formatDate(r.createdAt) },
  { key: 'reason', header: 'Lý do',     cell: (r) => <span className="line-clamp-1 max-w-[200px]">{r.reason}</span> },
  { key: 'credit', header: 'Giảm nợ', align: 'right', cell: (r) => r.debtCreditAmount > 0 ? <span className="tabular font-medium text-success">{formatVnd(r.debtCreditAmount)}</span> : <span className="text-muted">—</span> },
  { key: 'status', header: 'Trạng thái', cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge> },
];

export default function ReturnsPage() {
  const [showForm, setShowForm] = useState(false);
  const [reason, setReason]     = useState('');
  const [orderId, setOrderId]   = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const returns = useReturns();
  const orders = useSalesOrders();
  const selectedOrder = useSalesOrder(orderId || undefined);
  const createReturn = useCreateReturn();
  const eligibleOrders = (orders.data?.items ?? []).filter((order) => ['SHIPPED', 'COMPLETED'].includes(order.status));
  const returnItems = (selectedOrder.data?.items ?? [])
    .map((item) => ({ orderItemId: item.id, quantity: quantities[item.id] ?? 0 }))
    .filter((item) => item.quantity > 0);
  const error = returns.error ?? orders.error ?? selectedOrder.error ?? createReturn.error;

  const submitReturn = () => {
    if (!orderId || !reason.trim() || returnItems.length === 0) return;
    createReturn.mutate(
      { salesOrderId: orderId, reason: reason.trim(), items: returnItems },
      { onSuccess: () => { setShowForm(false); setReason(''); setOrderId(''); setQuantities({}); } },
    );
  };

  return (
    <>
      <PageHeader
        title="Yêu cầu trả hàng"
        description="Gửi và theo dõi yêu cầu trả hàng."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setShowForm(true)}>
            Yêu cầu trả hàng
          </Button>
        }
      />

      {error && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{errorMessage(error)}</p>}
      {showForm && (
        <Card className="mb-5">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[15px] font-semibold">Tạo yêu cầu trả hàng mới</h2>
            <p className="mt-0.5 text-xs text-muted">Điền thông tin bên dưới. Nhân viên sẽ liên hệ xác nhận sau.</p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Select label="Đơn hàng cần trả" required value={orderId} onChange={(e) => { setOrderId(e.target.value); setQuantities({}); }}>
              <option value="">— Chọn đơn hàng —</option>
              {eligibleOrders.map((order) => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
            </Select>
            <div className="sm:col-span-2">
              <Textarea
                label="Lý do trả hàng"
                required
                placeholder="Mô tả chi tiết lý do trả hàng (hỏng hóc, không đúng quy cách…)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
              />
            </div>
            {orderId && (
              <div className="sm:col-span-2">
                {selectedOrder.isLoading && <p className="text-sm text-muted">Đang tải mặt hàng…</p>}
                {selectedOrder.data?.items.map((item) => (
                  <div key={item.id} className="grid grid-cols-[1fr_8rem] items-center gap-3 border-t border-line py-3">
                    <div>
                      <p className="text-sm font-medium">{item.productName ?? item.sku?.product?.name ?? item.skuCode ?? item.sku?.code}</p>
                      <p className="text-xs text-muted">Đã giao: {item.quantity} {item.unit}</p>
                    </div>
                    <Input
                      label="Số lượng trả"
                      type="number"
                      min={0}
                      max={item.quantity}
                      step={1}
                      value={quantities[item.id] ?? 0}
                      onChange={(e) => setQuantities((current) => ({
                        ...current,
                        [item.id]: Math.min(item.quantity, Math.max(0, Math.floor(Number(e.target.value) || 0))),
                      }))}
                    />
                  </div>
                ))}
                {selectedOrder.data?.items.length === 0 && <p className="text-sm text-muted">Đơn hàng không có dòng hàng để trả.</p>}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3 border-t border-line px-5 py-4">
            <Button variant="secondary" onClick={() => { setShowForm(false); setReason(''); setOrderId(''); setQuantities({}); }}>Hủy</Button>
            <Button loading={createReturn.isPending} disabled={!orderId || !reason.trim() || returnItems.length === 0} onClick={submitReturn}>Gửi yêu cầu</Button>
          </div>
        </Card>
      )}

      <Card>
        <DataTable
          columns={columns}
          rows={returns.data ?? []}
          loading={returns.isLoading}
          rowKey={(r) => r.id}
          emptyTitle="Chưa có yêu cầu trả hàng"
          emptyDescription="Nhấn nút trên để tạo yêu cầu trả hàng mới."
        />
      </Card>
    </>
  );
}
