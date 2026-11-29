import { AlertTriangle, ClipboardList, Package, ShoppingCart, Wallet } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/auth/AuthContext';
import { Card, PageHeader, Badge } from '@/components/ui/Card';
import { formatVnd, formatDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import type { SalesOrder } from '@/lib/api/types';
import { useInvoices } from '@/features/invoices/api';
import { useSalesOrders } from '@/features/orders/api';

interface StatCardProps {
  icon: typeof Wallet;
  label: string;
  value: string;
  tone?: 'brand' | 'warning' | 'danger' | 'neutral';
  sub?: string;
}

function StatCard({ icon: Icon, label, value, tone = 'neutral', sub }: StatCardProps) {
  const bg: Record<string, string> = {
    brand:   'bg-brand-soft text-brand-strong',
    warning: 'bg-warning-soft text-warning',
    danger:  'bg-danger-soft text-danger',
    neutral: 'bg-surface-2 text-muted',
  };
  return (
    <Card className="flex items-center gap-4 p-5">
      <div className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', bg[tone])}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="mt-0.5 text-xl font-semibold tabular">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const debt = useQuery({
    queryKey: ['dealer-debt', user?.dealerId],
    enabled: !!user?.dealerId,
    queryFn: async () => (await api.get<{ currentDebt: number; maxDebtAllowed: number }>(`/dealers/${user!.dealerId}/debt`)).data,
  });
  const orders = useSalesOrders();
  const invoices = useInvoices('');
  const orderRows: SalesOrder[] = orders.data?.items ?? [];
  const invoiceRows = invoices.data?.items ?? [];
  const currentDebt = debt.data?.currentDebt ?? 0;
  const maxDebt = debt.data?.maxDebtAllowed ?? 0;
  const pendingOrders = orderRows.filter((order) => ['PENDING_APPROVAL', 'APPROVED', 'PROCESSING', 'SHIPPED'].includes(order.status)).length;
  const unpaidInvoices = invoiceRows.filter((invoice) => invoice.remainingAmount > 0 && invoice.status !== 'CANCELLED').length;
  const recentOrders = orderRows.slice(0, 3);
  const recentUnpaidInvoices = invoiceRows.filter((invoice) => invoice.remainingAmount > 0 && invoice.status !== 'CANCELLED').slice(0, 3);
  const debtRatio = maxDebt > 0 ? currentDebt / maxDebt : 0;
  const debtTone = debtRatio >= 0.9 ? 'danger' : debtRatio >= 0.7 ? 'warning' : 'brand';
  const error = debt.error ?? orders.error ?? invoices.error;

  return (
    <>
      <PageHeader
        title={`Xin chào, ${user?.dealer?.name ?? user?.fullName ?? 'Đại lý'}`}
        description="Tổng quan hoạt động của đại lý."
      />

      {error && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{errorMessage(error)}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Wallet}
          label="Tiền đang nợ"
          value={debt.data ? formatVnd(currentDebt) : '—'}
          tone={debtTone}
          sub={`Hạn mức: ${debt.data ? formatVnd(maxDebt) : '—'}`}
        />
        <StatCard
          icon={ShoppingCart}
          label="Đơn đang xử lý"
          value={orders.data ? String(pendingOrders) : '—'}
          tone={pendingOrders > 0 ? 'warning' : 'neutral'}
          sub="Chờ duyệt hoặc đang giao"
        />
        <StatCard
          icon={ClipboardList}
          label="Hóa đơn chưa thanh toán"
          value={invoices.data ? String(unpaidInvoices) : '—'}
          tone={unpaidInvoices > 0 ? 'danger' : 'neutral'}
        />
        <StatCard
          icon={Package}
          label="Đơn hàng gần nhất"
          value={recentOrders[0] ? formatDate(recentOrders[0].createdAt) : '—'}
          tone="neutral"
        />
      </div>

      {debtRatio >= 0.7 && (
        <div className={cn(
          'mt-5 flex items-start gap-3 rounded-xl px-4 py-3.5 text-sm',
          debtRatio >= 0.9 ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning',
        )}>
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-medium">
              {debtRatio >= 0.9 ? 'Sắp đạt hạn mức nợ' : 'Công nợ ở mức cao'}
            </p>
            <p className="mt-0.5 text-xs opacity-90">
              Hiện tại {formatVnd(currentDebt)} / {formatVnd(maxDebt)}&nbsp;
              ({Math.round(debtRatio * 100)}%). Vui lòng liên hệ kế toán để thanh toán trước khi đặt thêm đơn hàng.
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[15px] font-semibold">Đơn hàng gần đây</h2>
          </div>
          <div className="divide-y divide-line">
            {recentOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="font-mono text-xs font-medium">{o.orderNumber}</p>
                  <p className="mt-0.5 text-xs text-muted">{formatDate(o.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium tabular">{formatVnd(o.totalAmount)}</span>
                  <OrderStatusBadge status={o.status} />
                </div>
              </div>
            ))}
            {!orders.isLoading && recentOrders.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted">Chưa có đơn hàng.</p>}
          </div>
        </Card>

        <Card>
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[15px] font-semibold">Hóa đơn chưa thanh toán</h2>
          </div>
          <div className="divide-y divide-line">
            {recentUnpaidInvoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between px-5 py-3.5">
                <div>
                  <p className="font-mono text-xs font-medium">{inv.invoiceNumber}</p>
                  <p className="mt-0.5 text-xs text-muted">{formatDate(inv.issueDate)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular text-danger">{formatVnd(inv.remainingAmount)}</span>
                  <Badge tone="danger">Chưa TT</Badge>
                </div>
              </div>
            ))}
            {invoices.data && unpaidInvoices === 0 && (
              <p className="px-5 py-6 text-center text-sm text-muted">Không có hóa đơn chưa thanh toán.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

function OrderStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; tone: 'neutral' | 'brand' | 'warning' | 'success' | 'danger' | 'info' }> = {
    DRAFT:            { label: 'Nháp',         tone: 'neutral' },
    PENDING_APPROVAL: { label: 'Chờ duyệt',    tone: 'warning' },
    APPROVED:         { label: 'Đã duyệt',     tone: 'brand' },
    PROCESSING:       { label: 'Đang xử lý',   tone: 'info' },
    SHIPPED:          { label: 'Đang giao',    tone: 'info' },
    COMPLETED:        { label: 'Hoàn tất',     tone: 'success' },
    CANCELLED:        { label: 'Đã hủy',       tone: 'danger' },
  };
  const s = map[status] ?? { label: status, tone: 'neutral' as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
