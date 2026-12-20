import { useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/Card';
import { formatDate, formatVnd } from '@/lib/format';
import { errorMessage } from '@/lib/api/errors';
import { useSalesOrder } from './api';
import type { OrderStatus } from '@/lib/api/types';
import { OrderStatusBadge } from './badges';

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const orderQuery = useSalesOrder(id);
  const order = orderQuery.data;

  if (orderQuery.isLoading) return <p className="text-sm text-muted">Đang tải đơn hàng…</p>;
  if (orderQuery.error || !order) {
    return <p role="alert" className="text-sm text-danger">{errorMessage(orderQuery.error ?? new Error('Không tìm thấy đơn hàng'))}</p>;
  }

  const approved = !!order.approvedAt || !['DRAFT', 'PENDING_APPROVAL', 'CANCELLED'].includes(order.status);
  const shipped = ['SHIPPED', 'COMPLETED'].includes(order.status);
  const completed = order.status === 'COMPLETED';
  const timeline = [
    { label: 'Đơn hàng được tạo', time: order.createdAt, done: true },
    { label: 'Đã duyệt', time: order.approvedAt ?? null, done: approved },
    { label: 'Đang giao hàng', time: null, done: shipped },
    { label: 'Giao hàng thành công', time: null, done: completed },
  ];

  return (
    <>
      <div className="mb-6">
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="size-4" /> Quay lại danh sách đơn hàng
        </Link>
      </div>

      <PageHeader
        title={order.orderNumber}
        description={`Ngày lập: ${formatDate(order.issueDate ?? order.createdAt)}`}
        actions={<OrderStatusBadge status={order.status as OrderStatus} />}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Chi tiết sản phẩm" />
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-xs text-muted">
                    <th className="px-4 py-3 text-left font-medium">Sản phẩm</th>
                    <th className="px-4 py-3 text-left font-medium">Đơn vị</th>
                    <th className="px-4 py-3 text-right font-medium">Đơn giá</th>
                    <th className="px-4 py-3 text-right font-medium">Số lượng</th>
                    <th className="px-4 py-3 text-right font-medium">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium">{item.productName ?? item.sku?.product?.name ?? item.skuCode ?? item.sku?.code}</p>
                        <p className="text-xs text-muted font-mono">{item.skuCode ?? item.sku?.code}</p>
                      </td>
                      <td className="px-4 py-3 text-muted">{item.unit ?? item.sku?.unit}</td>
                      <td className="px-4 py-3 text-right tabular">{formatVnd(item.unitPrice)}</td>
                      <td className="px-4 py-3 text-right tabular">{item.quantity}</td>
                      <td className="px-4 py-3 text-right tabular font-medium">{formatVnd(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-surface-2">
                    <td colSpan={4} className="px-4 py-3 text-right text-sm font-semibold">Tổng cộng</td>
                    <td className="px-4 py-3 text-right tabular text-base font-bold">{formatVnd(order.totalAmount)}</td>
                  </tr>
                  <tr className="border-t border-line bg-surface-2/60">
                    <td colSpan={4} className="px-4 py-2 text-right text-xs text-muted">Đã trả</td>
                    <td className="px-4 py-2 text-right tabular text-sm font-medium text-success">{formatVnd(order.paidAmount ?? 0)}</td>
                  </tr>
                  <tr className="border-t border-line bg-surface-2/60">
                    <td colSpan={4} className="px-4 py-2 text-right text-xs text-muted">Còn lại</td>
                    <td className="px-4 py-2 text-right tabular text-sm font-semibold">{formatVnd(order.remainingAmount ?? (order.totalAmount - (order.paidAmount ?? 0)))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          {order.notes && (
            <Card className="p-4">
              <p className="text-xs text-muted mb-1">Ghi chú</p>
              <p className="text-sm">{order.notes}</p>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Tiến trình đơn hàng" />
            <div className="p-5">
              <ol className="relative space-y-4 border-l border-line pl-5">
                {timeline.map((step, i) => (
                  <li key={i} className="relative">
                    <div className={`absolute -left-[21px] flex size-4 items-center justify-center rounded-full border-2 ${step.done ? 'border-brand bg-brand' : 'border-line bg-surface'}`}>
                      {step.done && <div className="size-1.5 rounded-full bg-white" />}
                    </div>
                    <p className={`text-sm font-medium ${step.done ? 'text-ink' : 'text-muted'}`}>{step.label}</p>
                    {step.time && <p className="text-xs text-muted">{formatDate(step.time)}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </Card>

          <Card className="p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Trạng thái</span>
              <OrderStatusBadge status={order.status as OrderStatus} />
            </div>
            {order.approvedAt && (
              <div className="flex justify-between">
                <span className="text-muted">Ngày duyệt</span>
                <span>{formatDate(order.approvedAt)}</span>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
